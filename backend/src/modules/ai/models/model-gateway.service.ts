import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createDecipheriv } from 'crypto';
import { DataSource } from 'typeorm';
import { z, ZodType } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { registerFakeDefaults } from './fake-defaults';
import { AnthropicAdapter, FakeAdapter, GeminiAdapter, GenerateRequest, GrokAdapter, ModelAdapter, ModelCallError, OpenAICompatibleAdapter, OpenRouterAdapter } from './adapters';

export type UsagePurpose = 'CLASSIFICATION' | 'AGENT_EVALUATION' | 'SYNTHESIS' | 'DUPLICATE_ADJUDICATION' | 'SUGGESTIONS' | 'AGENT_TEST' | 'HEALTH_CHECK';
export type Outcome = 'SUCCEEDED' | 'INVALID_OUTPUT' | 'TIMEOUT' | 'RATE_LIMITED' | 'PROVIDER_ERROR' | 'MODEL_UNAVAILABLE' | 'CANCELLED';

export interface ModelRow {
  id: string;
  model_key: string;
  display_name: string;
  status: string;
  capabilities: { structuredOutput?: string; supportsTemperature?: boolean; temperatureRange?: [number, number]; maxContextTokens?: number; maxOutputTokens?: number; supportsSystemPrompt?: boolean };
  default_params: Record<string, unknown>;
  pricing: { inputPerMillion: number; outputPerMillion: number; currency: string; asOf?: string } | null;
  provider_id: string;
  has_model_credential: boolean;
  adapter_type: 'ANTHROPIC' | 'OPENAI_COMPATIBLE' | 'GEMINI' | 'GROK' | 'OPENROUTER' | 'FAKE';
  provider_enabled: boolean;
  base_url: string | null;
  credential_source: 'ENV' | 'ENCRYPTED_DB';
  credential_env_var: string | null;
  rate_limit_rpm: number | null;
}

export interface AttemptRecord {
  modelId: string;
  attemptNumber: number;
  outcome: Outcome;
  errorCode?: string;
  errorMessage?: string;
  validationErrors?: string[];
  repairAttempted: boolean;
  rawOutput?: unknown;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  startedAt: Date;
  finishedAt: Date;
}

export interface CallOptions<T> {
  purpose: UsagePurpose;
  chain: string[];
  system: string;
  user: string;
  schemaName: string;
  schema: ZodType<T>;
  /** Extra checks after schema validation; return problems to trigger repair / fallback. */
  semanticCheck?: (out: T) => string[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  ideaId?: string | null;
  /** Called after each attempt (e.g. to write ai_agent_executions); may return an execution id for the usage log. */
  onAttempt?: (a: AttemptRecord) => Promise<string | undefined>;
  deadline?: number;
}

export interface CallResult<T> {
  output: T;
  modelId: string;
  usedFallback: boolean;
  attempts: AttemptRecord[];
}

export class AllModelsFailedError extends Error {
  constructor(public readonly attempts: AttemptRecord[]) {
    super(attempts.length ? `All models failed (last: ${attempts[attempts.length - 1].outcome})` : 'No available model');
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The only place that talks to model providers. Resolves models and credentials from the registry
 * (database is the source of truth), applies per-provider rate limits and per-model circuit breakers,
 * retries retriable failures with backoff, makes one repair attempt on invalid output, falls back along
 * the configured chain, and logs every provider call with tokens and estimated cost (MA-10, MA-16).
 */
@Injectable()
export class ModelGatewayService implements OnModuleInit {
  private readonly logger = new Logger('ModelGateway');
  private readonly adapters = new Map<string, ModelAdapter>();
  private readonly breakers = new Map<string, { failures: number; openUntil: number }>();
  private readonly buckets = new Map<string, { tokens: number; updated: number }>();

  constructor(
    private readonly ds: DataSource,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV') === 'test' || process.env.ALLOW_FAKE_PROVIDER === 'true') registerFakeDefaults();
  }

  async loadModels(ids: string[]): Promise<Map<string, ModelRow>> {
    if (!ids.length) return new Map();
    const rows: ModelRow[] = await this.ds.query(
      `SELECT m.id, m.model_key, m.display_name, m.status, m.capabilities, m.default_params, m.pricing, m.provider_id,
              (m.credential_ciphertext IS NOT NULL) AS has_model_credential,
              p.adapter_type, p.is_enabled AS provider_enabled, p.base_url, p.credential_source, p.credential_env_var, p.rate_limit_rpm
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = ANY($1)`,
      [ids],
    );
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Server-side only: credentials never leave this method (P13, MC-07). */
  private resolveCredential(m: ModelRow): string | null {
    if (m.adapter_type === 'FAKE') return 'fake';
    if (m.credential_source === 'ENV') return (m.credential_env_var && process.env[m.credential_env_var]) || null;
    return null; // ENCRYPTED_DB handled lazily below
  }

  private async encryptionKeyBuffer(): Promise<Buffer | null> {
    const key = this.config.get<string>('SECRETS_ENCRYPTION_KEY');
    if (key) {
      const buf = Buffer.from(key, 'base64');
      if (buf.length === 32) return buf;
    }
    const [setting] = await this.ds.query<{ value: { v?: string } }[]>(
      `SELECT value FROM system_settings WHERE key = 'secrets.encryption_key'`,
    );
    if (!setting?.value?.v) return null;
    const buf = Buffer.from(setting.value.v, 'base64');
    return buf.length === 32 ? buf : null;
  }

  private async resolveEncryptedFrom(table: 'ai_models' | 'ai_providers', id: string): Promise<string | null> {
    const keyBuf = await this.encryptionKeyBuffer();
    if (!keyBuf) return null;
    const [row] = await this.ds.query(`SELECT credential_ciphertext, credential_iv, credential_tag FROM ${table} WHERE id = $1`, [id]);
    if (!row?.credential_ciphertext) return null;
    const d = createDecipheriv('aes-256-gcm', keyBuf, row.credential_iv);
    d.setAuthTag(row.credential_tag);
    return Buffer.concat([d.update(row.credential_ciphertext), d.final()]).toString('utf8');
  }

  private async resolveEffectiveCredential(m: ModelRow): Promise<string | null> {
    if (m.adapter_type === 'FAKE') return 'fake';
    if (m.has_model_credential) {
      const modelCred = await this.resolveEncryptedFrom('ai_models', m.id);
      if (modelCred) return modelCred;
    }
    if (m.credential_source === 'ENCRYPTED_DB') return this.resolveEncryptedFrom('ai_providers', m.provider_id);
    return this.resolveCredential(m);
  }

  async isAvailable(m: ModelRow): Promise<{ ok: boolean; reason?: string }> {
    if (m.status !== 'ENABLED') return { ok: false, reason: 'model disabled' };
    if (!m.provider_enabled) return { ok: false, reason: 'provider disabled' };
    // The fake provider produces scripted output; it must never pose as AI in a demo or production (Global rule 8).
    if (m.adapter_type === 'FAKE' && this.config.get('NODE_ENV') !== 'test' && process.env.ALLOW_FAKE_PROVIDER !== 'true') return { ok: false, reason: 'test-only provider' };
    const cred = await this.resolveEffectiveCredential(m);
    if (!cred && m.adapter_type !== 'OPENAI_COMPATIBLE') return { ok: false, reason: 'credential missing' };
    const br = this.breakers.get(m.id);
    if (br && br.openUntil > Date.now()) return { ok: false, reason: 'circuit open' };
    return { ok: true };
  }

  private async adapterFor(m: ModelRow): Promise<ModelAdapter> {
    const cacheKey = m.has_model_credential ? `${m.provider_id}:${m.id}` : m.provider_id;
    const cached = this.adapters.get(cacheKey);
    if (cached) return cached;
    const cred = (await this.resolveEffectiveCredential(m)) ?? '';
    const adapter =
      m.adapter_type === 'ANTHROPIC'
        ? new AnthropicAdapter(cred, m.base_url ?? undefined)
        : m.adapter_type === 'OPENAI_COMPATIBLE'
          ? new OpenAICompatibleAdapter(cred, m.base_url ?? undefined)
          : m.adapter_type === 'GEMINI'
            ? new GeminiAdapter(cred, m.base_url ?? undefined)
            : m.adapter_type === 'GROK'
              ? new GrokAdapter(cred, m.base_url ?? undefined)
              : m.adapter_type === 'OPENROUTER'
                ? new OpenRouterAdapter(cred, m.base_url ?? undefined)
                : new FakeAdapter();
    this.adapters.set(cacheKey, adapter);
    return adapter;
  }

  /** Breaker state per model for the health view. */
  breakerState(modelId: string): 'CLOSED' | 'OPEN' {
    const b = this.breakers.get(modelId);
    return b && b.openUntil > Date.now() ? 'OPEN' : 'CLOSED';
  }

  /** One minimal structured call to check that a model answers (admin health check). Logged as HEALTH_CHECK. */
  async ping(modelId: string): Promise<{ ok: boolean; latencyMs: number | null; reason: string | null }> {
    try {
      const r = await this.call({
        purpose: 'HEALTH_CHECK', chain: [modelId], system: 'You are a connectivity check.', user: 'Return ok = true.',
        schemaName: 'health_check', schema: z.object({ ok: z.boolean() }), maxRetries: 0, maxOutputTokens: 1024, timeoutMs: 15_000,
      });
      return { ok: true, latencyMs: r.attempts[r.attempts.length - 1].latencyMs, reason: null };
    } catch (e) {
      const last = e instanceof AllModelsFailedError ? e.attempts[e.attempts.length - 1] : undefined;
      return { ok: false, latencyMs: last?.latencyMs ?? null, reason: last ? `${last.outcome}${last.errorMessage ? ': ' + last.errorMessage : ''}` : (e as Error).message };
    }
  }

  /** Test and admin support: close all circuit breakers (e.g. after a provider outage is fixed). */
  resetCircuitBreakers() {
    this.breakers.clear();
  }

  /** Clears cached adapters after provider or model credential changes (credential rotation, base URL). */
  invalidate(providerId?: string, modelId?: string) {
    if (!providerId) {
      this.adapters.clear();
      return;
    }
    if (modelId) {
      this.adapters.delete(`${providerId}:${modelId}`);
      return;
    }
    for (const key of this.adapters.keys()) {
      if (key === providerId || key.startsWith(`${providerId}:`)) this.adapters.delete(key);
    }
  }

  private async takeToken(m: ModelRow) {
    const rpm = m.rate_limit_rpm;
    if (!rpm) return;
    for (;;) {
      const b = this.buckets.get(m.provider_id) ?? { tokens: rpm, updated: Date.now() };
      const now = Date.now();
      b.tokens = Math.min(rpm, b.tokens + ((now - b.updated) / 60_000) * rpm);
      b.updated = now;
      if (b.tokens >= 1) {
        b.tokens -= 1;
        this.buckets.set(m.provider_id, b);
        return;
      }
      this.buckets.set(m.provider_id, b);
      await sleep(Math.ceil(((1 - b.tokens) / rpm) * 60_000));
    }
  }

  private recordBreaker(modelId: string, ok: boolean) {
    const b = this.breakers.get(modelId) ?? { failures: 0, openUntil: 0 };
    if (ok) b.failures = 0;
    else if (++b.failures >= 5) {
      b.openUntil = Date.now() + 60_000;
      b.failures = 0;
      this.logger.warn(`Circuit opened for model ${modelId} for 60 s`);
    }
    this.breakers.set(modelId, b);
  }

  private async logUsage(m: ModelRow, purpose: UsagePurpose, a: AttemptRecord, ideaId: string | null | undefined, executionId?: string) {
    const cost = m.pricing ? (a.inputTokens * m.pricing.inputPerMillion + a.outputTokens * m.pricing.outputPerMillion) / 1e6 : null;
    await this.ds.query(
      `INSERT INTO ai_model_usage_logs (model_id, provider_id, purpose, idea_id, agent_execution_id, input_tokens, output_tokens, estimated_cost, price_snapshot, latency_ms, outcome, error_code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [m.id, m.provider_id, purpose, ideaId ?? null, executionId ?? null, a.inputTokens, a.outputTokens, cost, m.pricing ? JSON.stringify(m.pricing) : null, a.latencyMs, a.outcome, a.errorCode ?? null],
    );
  }

  async call<T>(opts: CallOptions<T>): Promise<CallResult<T>> {
    const models = await this.loadModels(opts.chain);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { $schema: _$schema, ...jsonSchema } = (zodToJsonSchema as any)(opts.schema, { target: 'jsonSchema7', $refStrategy: 'none' }) as Record<string, unknown>;
    const attempts: AttemptRecord[] = [];
    let attemptNumber = 0;
    for (const [i, modelId] of opts.chain.entries()) {
      const m = models.get(modelId);
      if (!m) continue;
      const avail = await this.isAvailable(m);
      if (!avail.ok) {
        const now = new Date();
        const rec: AttemptRecord = { modelId, attemptNumber: ++attemptNumber, outcome: 'MODEL_UNAVAILABLE', errorCode: 'MODEL_UNAVAILABLE', errorMessage: avail.reason, repairAttempted: false, latencyMs: 0, inputTokens: 0, outputTokens: 0, startedAt: now, finishedAt: now };
        attempts.push(rec);
        await opts.onAttempt?.(rec);
        continue;
      }
      const adapter = await this.adapterFor(m);
      const maxRetries = opts.maxRetries ?? 2;
      for (let retry = 0; retry <= maxRetries; retry++) {
        if (opts.deadline && Date.now() > opts.deadline) throw new AllModelsFailedError(attempts);
        await this.takeToken(m);
        const req: GenerateRequest = {
          modelKey: m.model_key,
          system: opts.system,
          user: opts.user,
          schemaName: opts.schemaName.replace(/[^a-zA-Z0-9_-]/g, '_'),
          jsonSchema,
          temperature: m.capabilities.supportsTemperature === false ? undefined : opts.temperature,
          maxOutputTokens: Math.min(opts.maxOutputTokens ?? 1500, m.capabilities.maxOutputTokens ?? 8192),
          timeoutMs: opts.timeoutMs ?? 30_000,
          structuredMode: (m.capabilities.structuredOutput as GenerateRequest['structuredMode']) ?? 'TOOL_USE',
        };
        const startedAt = new Date();
        let rec: AttemptRecord;
        let repairAttempted = false;
        try {
          let res = await adapter.generate(req);
          let tokensIn = res.inputTokens;
          let tokensOut = res.outputTokens;
          let problems = this.validate(opts, res.output);
          if (problems.length) {
            // One repair attempt on the same model (ai-architecture §7).
            repairAttempted = true;
            res = await adapter.generate({
              ...req,
              user: `${req.user}\n\nYour previous answer failed validation:\n- ${problems.slice(0, 8).join('\n- ')}\nReturn a corrected answer in the required structure.`,
            });
            tokensIn += res.inputTokens;
            tokensOut += res.outputTokens;
            problems = this.validate(opts, res.output);
          }
          const finishedAt = new Date();
          if (problems.length) {
            rec = { modelId, attemptNumber: ++attemptNumber, outcome: 'INVALID_OUTPUT', errorCode: 'INVALID_OUTPUT', validationErrors: problems.slice(0, 20), repairAttempted, rawOutput: res.output, latencyMs: finishedAt.getTime() - startedAt.getTime(), inputTokens: tokensIn, outputTokens: tokensOut, startedAt, finishedAt };
            attempts.push(rec);
            const execId = await opts.onAttempt?.(rec);
            await this.logUsage(m, opts.purpose, rec, opts.ideaId, execId);
            this.recordBreaker(modelId, false);
            break; // invalid after repair → next model
          }
          rec = { modelId, attemptNumber: ++attemptNumber, outcome: 'SUCCEEDED', repairAttempted, rawOutput: res.output, latencyMs: finishedAt.getTime() - startedAt.getTime(), inputTokens: tokensIn, outputTokens: tokensOut, startedAt, finishedAt };
          attempts.push(rec);
          const execId = await opts.onAttempt?.(rec);
          await this.logUsage(m, opts.purpose, rec, opts.ideaId, execId);
          this.recordBreaker(modelId, true);
          return { output: opts.schema.parse(res.output), modelId, usedFallback: i > 0, attempts };
        } catch (e) {
          console.log(`error`, e);
          
          const err = e instanceof ModelCallError ? e : new ModelCallError('PROVIDER_ERROR', (e as Error).message, true);
          const finishedAt = new Date();
          rec = { modelId, attemptNumber: ++attemptNumber, outcome: err.kind === 'INVALID_OUTPUT' ? 'INVALID_OUTPUT' : err.kind, errorCode: err.kind, errorMessage: err.message.slice(0, 300), repairAttempted, latencyMs: finishedAt.getTime() - startedAt.getTime(), inputTokens: 0, outputTokens: 0, startedAt, finishedAt };
          attempts.push(rec);
          const execId = await opts.onAttempt?.(rec);
          await this.logUsage(m, opts.purpose, rec, opts.ideaId, execId);
          this.recordBreaker(modelId, false);
          if (!err.retriable || retry === maxRetries) break;
          const backoff = err.retryAfterMs && err.retryAfterMs <= 10_000 ? err.retryAfterMs : [1000, 3000, 5000][retry] + Math.random() * 300;
          if (err.retryAfterMs && err.retryAfterMs > 10_000) break; // move to the next model
          await sleep(this.config.get('NODE_ENV') === 'test' ? 5 : backoff);
        }
      }
    }
    throw new AllModelsFailedError(attempts);
  }

  private validate<T>(opts: CallOptions<T>, out: unknown): string[] {
    const parsed = opts.schema.safeParse(out);
    if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    return opts.semanticCheck?.(parsed.data) ?? [];
  }
}
