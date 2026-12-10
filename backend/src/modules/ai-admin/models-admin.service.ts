import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { EmbeddingsService } from '../ai/embeddings.service';
import { ModelGatewayService } from '../ai/models/model-gateway.service';
import { AiRegistryService } from '../ai/registry.service';
import { CreateModelDto, CreateProviderDto, CredentialDto, RangeQueryDto, UpdateModelDto, UpdateProviderDto, UsageQueryDto } from './ai-admin.dto';

/** Explicit allow-list: credential columns are never selected for responses (agent-model-management §4.2). */
const PROVIDER_SELECT = `
  SELECT p.id, p.key, p.display_name AS "displayName", p.adapter_type AS "adapterType", p.base_url AS "baseUrl",
         p.credential_source AS "credentialSource", p.credential_env_var AS "credentialEnvVar",
         (p.credential_ciphertext IS NOT NULL) AS "hasStoredCredential", p.credential_updated_at AS "credentialUpdatedAt",
         p.rate_limit_rpm AS "rateLimitRpm", p.is_enabled AS "isEnabled", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         (SELECT count(*)::int FROM ai_models m WHERE m.provider_id = p.id) AS "modelCount"
  FROM ai_providers p`;

type ProviderOut = { adapterType: string; credentialSource: string; credentialEnvVar: string | null; hasStoredCredential: boolean; [k: string]: unknown };

function range(q: RangeQueryDto, days = 30) {
  const to = q.to ? new Date(q.to) : new Date();
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - days * 86_400_000);
  if (from > to) throw Errors.validation('"from" must be before "to".', [{ field: 'from', issue: 'after to' }]);
  return { from, to };
}

@Injectable()
export class ModelsAdminService implements OnModuleInit {
  constructor(
    private readonly ds: DataSource,
    private readonly audit: AuditService,
    private readonly gateway: ModelGatewayService,
    private readonly registry: AiRegistryService,
    private readonly embeddings: EmbeddingsService,
    private readonly config: ConfigService,
  ) {}

  private cachedKey: Buffer | null = null;

  async onModuleInit() {
    await this.ensureModelCredentialColumns();
    await this.initEncryptionKey();
  }

  private async ensureModelCredentialColumns(): Promise<void> {
    await this.ds.query(`
      ALTER TABLE ai_models
        ADD COLUMN IF NOT EXISTS credential_ciphertext bytea,
        ADD COLUMN IF NOT EXISTS credential_iv bytea,
        ADD COLUMN IF NOT EXISTS credential_tag bytea,
        ADD COLUMN IF NOT EXISTS credential_updated_at timestamptz
    `);
  }

  private async initEncryptionKey(): Promise<void> {
    const [existing] = await this.ds.query<{ value: { v: string } }[]>(
      `SELECT value FROM system_settings WHERE key = 'secrets.encryption_key'`,
    );
    if (existing) {
      const buf = Buffer.from((existing.value as { v: string }).v, 'base64');
      if (buf.length === 32) { this.cachedKey = buf; return; }
    }
    // Migrate from env var if present, otherwise auto-generate
    const envVal = this.config.get<string>('SECRETS_ENCRYPTION_KEY');
    const envBuf = envVal ? Buffer.from(envVal, 'base64') : null;
    const newKey = envBuf?.length === 32 ? envBuf : randomBytes(32);
    await this.ds.query(
      `INSERT INTO system_settings (key, value, description)
       VALUES ('secrets.encryption_key', $1::jsonb, 'AES-256-GCM key for encrypted provider credentials')
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify({ v: newKey.toString('base64') })],
    );
    // Re-read in case of a concurrent insert on another instance
    const [row] = await this.ds.query<{ value: { v: string } }[]>(
      `SELECT value FROM system_settings WHERE key = 'secrets.encryption_key'`,
    );
    this.cachedKey = Buffer.from((row.value as { v: string }).v, 'base64');
  }

  // ───────────── providers ─────────────
  private present(p: ProviderOut) {
    const { hasStoredCredential, ...rest } = p;
    const credentialConfigured =
      p.adapterType === 'FAKE' ? true : p.credentialSource === 'ENV' ? !!(p.credentialEnvVar && process.env[p.credentialEnvVar]) : hasStoredCredential;
    return { ...rest, credentialConfigured, isTestOnly: p.adapterType === 'FAKE' };
  }

  async providers() {
    const rows: ProviderOut[] = await this.ds.query(`${PROVIDER_SELECT} ORDER BY p.display_name`);
    return { items: rows.map((r) => this.present(r)), encryptedStorageAvailable: true };
  }

  private async provider(id: string) {
    const [p] = await this.ds.query(`${PROVIDER_SELECT} WHERE p.id = $1`, [id]);
    if (!p) throw Errors.notFound('Provider');
    return this.present(p);
  }

  private encryptionKey(): Buffer {
    if (!this.cachedKey) throw Errors.rule('ENCRYPTION_UNAVAILABLE', 'Encryption key is not yet initialized — the server is still starting up.');
    return this.cachedKey;
  }

  private static normalizeBaseUrl(url: string | null | undefined, adapterType?: string): string | null | undefined {
    if (!url) return url;
    let normalized = url.trim().replace(/\/+$/, '');
    if (adapterType === 'OPENAI_COMPATIBLE' && /\/chat\/completions$/i.test(normalized)) {
      normalized = normalized.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
    }
    return normalized || null;
  }

  private static checkBaseUrl(url: string | null | undefined) {
    if (!url) return;
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      throw Errors.validation('Base URL is not a valid URL.', [{ field: 'baseUrl', issue: 'invalid URL' }]);
    }
    const local = ['localhost', '127.0.0.1', '::1', 'host.docker.internal'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw Errors.validation('Use https (http is allowed only for localhost).', [{ field: 'baseUrl', issue: 'must be https' }]);
  }

  private checkCredentialSource(source: string | undefined, envVar: string | null | undefined) {
    if (source === 'ENV' && !envVar) throw Errors.validation('Name the environment variable that holds the key.', [{ field: 'credentialEnvVar', issue: 'required for ENV' }]);
  }

  async createProvider(dto: CreateProviderDto, user: AuthUser) {
    const baseUrl = ModelsAdminService.normalizeBaseUrl(dto.baseUrl, dto.adapterType);
    ModelsAdminService.checkBaseUrl(baseUrl);
    this.checkCredentialSource(dto.credentialSource, dto.credentialEnvVar);
    const id = await this.ds.transaction(async (em) => {
      const [dup] = await em.query(`SELECT 1 FROM ai_providers WHERE key = $1`, [dto.key]);
      if (dup) throw Errors.conflict('PROVIDER_KEY_TAKEN', 'Another provider already uses this key.');
      const [p] = await em.query(
        `INSERT INTO ai_providers (key, display_name, adapter_type, base_url, credential_source, credential_env_var, rate_limit_rpm, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
        [dto.key, dto.displayName, dto.adapterType, baseUrl ?? null, dto.credentialSource, dto.credentialSource === 'ENV' ? dto.credentialEnvVar : null, dto.rateLimitRpm ?? null, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_PROVIDER_CREATED', entityType: 'ai_provider', entityId: p.id, after: { key: dto.key, adapterType: dto.adapterType, credentialSource: dto.credentialSource } });
      return p.id as string;
    });
    return this.provider(id);
  }

  async updateProvider(id: string, dto: UpdateProviderDto, user: AuthUser) {
    const current = await this.provider(id);
    if (current.isTestOnly) throw Errors.rule('PROVIDER_LOCKED', 'The test-only provider is managed by the seed and cannot be edited.');
    const baseUrl = ModelsAdminService.normalizeBaseUrl(dto.baseUrl, current.adapterType as string);
    ModelsAdminService.checkBaseUrl(baseUrl);
    const source = dto.credentialSource ?? (current.credentialSource as string);
    const envVar = dto.credentialEnvVar !== undefined ? dto.credentialEnvVar : (current.credentialEnvVar as string | null);
    if (dto.credentialSource !== undefined || dto.credentialEnvVar !== undefined) this.checkCredentialSource(source, envVar);
    if (dto.isEnabled === true && !(current as unknown as { isEnabled: boolean }).isEnabled) {
      const configured = source === 'ENV' ? !!(envVar && process.env[envVar]) : (current as unknown as { credentialConfigured: boolean }).credentialConfigured;
      if (!configured && current.adapterType !== 'OPENAI_COMPATIBLE') throw Errors.rule('CREDENTIAL_MISSING', 'Configure the credential before enabling this provider.');
    }
    await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE ai_providers SET display_name = COALESCE($2, display_name), base_url = CASE WHEN $3::boolean THEN $4 ELSE base_url END,
                credential_source = $5, credential_env_var = $6, rate_limit_rpm = CASE WHEN $7::boolean THEN $8 ELSE rate_limit_rpm END,
                is_enabled = COALESCE($9, is_enabled), updated_by = $10, updated_at = now() WHERE id = $1`,
        [id, dto.displayName ?? null, dto.baseUrl !== undefined, baseUrl ?? null, source, source === 'ENV' ? envVar : null, dto.rateLimitRpm !== undefined, dto.rateLimitRpm ?? null, dto.isEnabled ?? null, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_PROVIDER_UPDATED', entityType: 'ai_provider', entityId: id, before: current, after: dto });
    });
    this.gateway.invalidate(id);
    return this.provider(id);
  }

  private encryptSecret(value: string): { ciphertext: Buffer; iv: Buffer; tag: Buffer } {
    const key = this.encryptionKey();
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([c.update(value, 'utf8'), c.final()]);
    return { ciphertext, iv, tag: c.getAuthTag() };
  }

  async setCredential(id: string, dto: CredentialDto, user: AuthUser) {
    const p = await this.provider(id);
    if (p.isTestOnly) throw Errors.rule('PROVIDER_LOCKED', 'The test-only provider needs no credential.');
    if (p.credentialSource !== 'ENCRYPTED_DB') throw Errors.rule('CREDENTIAL_SOURCE_MISMATCH', 'This provider reads its key from an environment variable. Switch it to stored credentials first.');
    const { ciphertext, iv, tag } = this.encryptSecret(dto.value);
    await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE ai_providers SET credential_ciphertext = $2, credential_iv = $3, credential_tag = $4, credential_updated_at = now(), updated_by = $5, updated_at = now() WHERE id = $1`,
        [id, ciphertext, iv, tag, user.id],
      );
      // The value is never logged; the audit entry only records that it changed.
      await this.audit.log(em, { actorId: user.id, action: 'AI_PROVIDER_CREDENTIAL_SET', entityType: 'ai_provider', entityId: id });
    });
    this.gateway.invalidate(id);
  }

  async setModelCredential(id: string, dto: CredentialDto, user: AuthUser) {
    const [m] = await this.ds.query(`SELECT m.id, m.provider_id, p.adapter_type FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = $1`, [id]);
    if (!m) throw Errors.notFound('Model');
    if (m.adapter_type === 'FAKE') throw Errors.rule('PROVIDER_LOCKED', 'The test-only model needs no credential.');
    const { ciphertext, iv, tag } = this.encryptSecret(dto.value);
    await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE ai_models SET credential_ciphertext = $2, credential_iv = $3, credential_tag = $4, credential_updated_at = now(), updated_by = $5, updated_at = now() WHERE id = $1`,
        [id, ciphertext, iv, tag, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_MODEL_CREDENTIAL_SET', entityType: 'ai_model', entityId: id });
    });
    this.gateway.invalidate(m.provider_id, id);
  }

  async deleteModelCredential(id: string, user: AuthUser) {
    const [m] = await this.ds.query(`SELECT m.id, m.provider_id FROM ai_models m WHERE m.id = $1`, [id]);
    if (!m) throw Errors.notFound('Model');
    await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE ai_models SET credential_ciphertext = NULL, credential_iv = NULL, credential_tag = NULL, credential_updated_at = NULL, updated_by = $2, updated_at = now() WHERE id = $1`,
        [id, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_MODEL_CREDENTIAL_REMOVED', entityType: 'ai_model', entityId: id });
    });
    this.gateway.invalidate(m.provider_id, id);
  }

  async deleteCredential(id: string, user: AuthUser) {
    await this.provider(id);
    await this.ds.transaction(async (em) => {
      await em.query(`UPDATE ai_providers SET credential_ciphertext = NULL, credential_iv = NULL, credential_tag = NULL, credential_updated_at = now(), updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_PROVIDER_CREDENTIAL_REMOVED', entityType: 'ai_provider', entityId: id });
    });
    this.gateway.invalidate(id);
  }

  async healthCheck(id: string, user: AuthUser) {
    await this.provider(id);
    const models: { id: string; display_name: string }[] = await this.ds.query(`SELECT id, display_name FROM ai_models WHERE provider_id = $1 AND status = 'ENABLED' ORDER BY display_name`, [id]);
    const results: { modelId: string; displayName: string; ok: boolean; latencyMs: number | null; reason: string | null }[] = [];
    for (const m of models) {
      const r = await this.gateway.ping(m.id);
      await this.ds.query(`UPDATE ai_models SET availability = $2, last_checked_at = now() WHERE id = $1`, [m.id, r.ok ? 'UP' : 'DOWN']);
      results.push({ modelId: m.id, displayName: m.display_name, ...r });
    }
    await this.ds.transaction((em) => this.audit.log(em, { actorId: user.id, action: 'AI_PROVIDER_HEALTH_CHECKED', entityType: 'ai_provider', entityId: id, after: { results: results.map((r) => ({ model: r.displayName, ok: r.ok })) } }));
    return { checkedAt: new Date().toISOString(), results };
  }

  // ───────────── models ─────────────
  async models(user: AuthUser) {
    const full = hasPermission(user, 'admin:ai_models');
    const rows = await this.ds.query(
      `SELECT m.id, m.model_key AS "modelKey", m.display_name AS "displayName", m.tier, m.status, m.availability, m.last_checked_at AS "lastCheckedAt",
              (m.credential_ciphertext IS NOT NULL) AS "hasModelCredential", m.credential_updated_at AS "credentialUpdatedAt",
              m.capabilities, m.default_params AS "defaultParams", m.pricing,
              json_build_object('id', p.id, 'key', p.key, 'displayName', p.display_name, 'adapterType', p.adapter_type, 'isEnabled', p.is_enabled) AS provider,
              (SELECT count(DISTINCT a.id)::int FROM ai_agents a JOIN ai_agent_versions v ON v.id = a.current_version_id
                WHERE a.status <> 'ARCHIVED' AND (v.primary_model_id = m.id OR m.id = ANY(v.fallback_model_ids))) AS "assignedAgents",
              u.calls, u."inputTokens", u."outputTokens", u."estimatedCost", u."failureRate"
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS calls, COALESCE(sum(input_tokens),0)::int AS "inputTokens", COALESCE(sum(output_tokens),0)::int AS "outputTokens",
                sum(estimated_cost)::float AS "estimatedCost",
                CASE WHEN count(*) = 0 THEN NULL ELSE round(avg(CASE WHEN outcome = 'SUCCEEDED' THEN 0 ELSE 1 END)::numeric, 3)::float END AS "failureRate"
         FROM ai_model_usage_logs l WHERE l.model_id = m.id AND l.created_at > now() - interval '7 days' AND l.purpose <> 'HEALTH_CHECK') u ON true
       ORDER BY p.display_name, m.display_name`,
    );
    return rows.map((r: Record<string, unknown>) => ({
      ...r,
      breaker: this.gateway.breakerState(r.id as string),
      ...(full ? {} : { pricing: undefined, estimatedCost: undefined }),
    }));
  }

  async model(id: string) {
    const [m] = await this.ds.query(
      `SELECT m.id, m.model_key AS "modelKey", m.display_name AS "displayName", m.tier, m.status, m.availability, m.last_checked_at AS "lastCheckedAt",
              (m.credential_ciphertext IS NOT NULL) AS "hasModelCredential", m.credential_updated_at AS "credentialUpdatedAt",
              m.capabilities, m.default_params AS "defaultParams", m.pricing, m.created_at AS "createdAt", m.updated_at AS "updatedAt",
              json_build_object('id', p.id, 'key', p.key, 'displayName', p.display_name, 'adapterType', p.adapter_type, 'isEnabled', p.is_enabled) AS provider,
              COALESCE((SELECT json_agg(json_build_object('agentId', a.id, 'slug', a.slug, 'name', a.name, 'versionNumber', v.version_number, 'versionStatus', v.status,
                                                          'role', CASE WHEN v.primary_model_id = m.id THEN 'PRIMARY' ELSE 'FALLBACK' END) ORDER BY a.name, v.version_number)
                        FROM ai_agent_versions v JOIN ai_agents a ON a.id = v.agent_id
                        WHERE a.status <> 'ARCHIVED' AND v.status <> 'SUPERSEDED' AND (v.primary_model_id = m.id OR m.id = ANY(v.fallback_model_ids))), '[]') AS "assignedVersions",
              (SELECT json_build_object('calls', count(*)::int, 'failures', count(*) FILTER (WHERE outcome <> 'SUCCEEDED')::int,
                                        'avgLatencyMs', round(avg(latency_ms))::int, 'p95LatencyMs', round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int)
                 FROM ai_model_usage_logs WHERE model_id = m.id AND created_at > now() - interval '7 days' AND purpose <> 'HEALTH_CHECK') AS reliability
       FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = $1`,
      [id],
    );
    if (!m) throw Errors.notFound('Model');
    return { ...m, breaker: this.gateway.breakerState(id) };
  }

  private static checkParams(caps: CreateModelDto['capabilities'], params?: { temperature?: number; maxOutputTokens?: number }) {
    const problems: string[] = [];
    if (caps.temperatureRange && caps.temperatureRange[0] > caps.temperatureRange[1]) problems.push('temperatureRange must be [low, high]');
    if (params?.temperature !== undefined) {
      if (!caps.supportsTemperature) problems.push('model does not support temperature');
      const [lo, hi] = caps.temperatureRange ?? [0, 1];
      if (params.temperature < lo || params.temperature > hi) problems.push(`temperature must be within ${lo}–${hi}`);
    }
    if (params?.maxOutputTokens !== undefined && params.maxOutputTokens > caps.maxOutputTokens) problems.push(`maxOutputTokens must be ≤ ${caps.maxOutputTokens}`);
    if (problems.length) throw Errors.validation('Default parameters do not fit the model capabilities.', problems.map((p) => ({ field: 'defaultParams', issue: p })));
  }

  async createModel(dto: CreateModelDto, user: AuthUser) {
    const p = await this.provider(dto.providerId);
    if (p.isTestOnly) throw Errors.rule('PROVIDER_LOCKED', 'Models cannot be added to the test-only provider.');
    ModelsAdminService.checkParams(dto.capabilities, dto.defaultParams);
    const id = await this.ds.transaction(async (em) => {
      const [dup] = await em.query(`SELECT 1 FROM ai_models WHERE provider_id = $1 AND model_key = $2`, [dto.providerId, dto.modelKey]);
      if (dup) throw Errors.conflict('MODEL_EXISTS', 'This provider already has a model with this key.');
      const [m] = await em.query(
        `INSERT INTO ai_models (provider_id, model_key, display_name, tier, capabilities, default_params, pricing, created_by, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
        [dto.providerId, dto.modelKey, dto.displayName, dto.tier ?? null, JSON.stringify(dto.capabilities), JSON.stringify(dto.defaultParams ?? {}), dto.pricing ? JSON.stringify(dto.pricing) : null, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_MODEL_CREATED', entityType: 'ai_model', entityId: m.id, after: dto });
      return m.id as string;
    });
    return this.model(id);
  }

  async updateModel(id: string, dto: UpdateModelDto, user: AuthUser) {
    const [before] = await this.ds.query(`SELECT m.*, p.adapter_type FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id WHERE m.id = $1`, [id]);
    if (!before) throw Errors.notFound('Model');
    if (before.adapter_type === 'FAKE') throw Errors.rule('PROVIDER_LOCKED', 'The test-only model is managed by the seed.');
    const caps = dto.capabilities ?? before.capabilities;
    ModelsAdminService.checkParams(caps, dto.defaultParams ?? before.default_params);
    await this.ds.transaction(async (em) => {
      if (dto.modelKey && dto.modelKey !== before.model_key) {
        const [dup] = await em.query(`SELECT 1 FROM ai_models WHERE provider_id = $1 AND model_key = $2 AND id <> $3`, [before.provider_id, dto.modelKey, id]);
        if (dup) throw Errors.conflict('MODEL_EXISTS', 'This provider already has a model with this key.');
      }
      await em.query(
        `UPDATE ai_models SET model_key = COALESCE($10, model_key), display_name = COALESCE($2, display_name), tier = COALESCE($3, tier), capabilities = $4, default_params = COALESCE($5, default_params),
                pricing = CASE WHEN $6::boolean THEN $7::jsonb ELSE pricing END, status = COALESCE($8, status), updated_by = $9, updated_at = now() WHERE id = $1`,
        [id, dto.displayName ?? null, dto.tier ?? null, JSON.stringify(caps), dto.defaultParams ? JSON.stringify(dto.defaultParams) : null, dto.pricing !== undefined,
          dto.pricing ? JSON.stringify(dto.pricing) : null, dto.status ?? null, user.id, dto.modelKey ?? null],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_MODEL_UPDATED', entityType: 'ai_model', entityId: id, before: { modelKey: before.model_key, displayName: before.display_name, capabilities: before.capabilities, status: before.status, pricing: before.pricing }, after: dto });
    });
    // Report agent versions this change breaks (agent-model-management §5); the selection engine skips them until fixed.
    const versions: { slug: string; name: string; version_number: number; responsibilities: string; system_instructions: string; context_sources: string[]; model_params: { temperature?: number; maxOutputTokens?: number }; role: string }[] = await this.ds.query(
      `SELECT a.slug, a.name, v.version_number, v.responsibilities, v.system_instructions, v.context_sources, v.model_params,
              CASE WHEN v.primary_model_id = $1 THEN 'PRIMARY' ELSE 'FALLBACK' END AS role
       FROM ai_agent_versions v JOIN ai_agents a ON a.id = v.agent_id
       WHERE a.status <> 'ARCHIVED' AND v.status <> 'SUPERSEDED' AND (v.primary_model_id = $1 OR $1 = ANY(v.fallback_model_ids))`,
      [id],
    );
    const updated = { capabilities: caps, status: dto.status ?? before.status };
    const incompatibleVersions = versions
      .map((v) => {
        const promptTokens = Math.ceil((v.system_instructions.length + v.responsibilities.length) / 4) + 4400;
        const problems = AiRegistryService.compatibility(updated, { needsTemperature: v.model_params.temperature, maxOutputTokens: v.model_params.maxOutputTokens ?? 1500, minContext: Math.ceil(promptTokens * 1.2) });
        if (updated.status !== 'ENABLED') problems.push('model disabled');
        return { agentSlug: v.slug, agentName: v.name, versionNumber: v.version_number, role: v.role, problems };
      })
      .filter((v) => v.problems.length);
    return { model: await this.model(id), incompatibleVersions };
  }

  async modelUsage(id: string, q: UsageQueryDto) {
    await this.model(id);
    return this.usage({ ...q, groupBy: q.groupBy && ['day', 'agent', 'purpose'].includes(q.groupBy) ? q.groupBy : 'day' }, id);
  }

  // ───────────── monitoring ─────────────
  async usage(q: UsageQueryDto, modelId?: string) {
    const { from, to } = range(q);
    const groupBy = q.groupBy ?? 'model';
    const key: Record<string, { select: string; join: string; group: string }> = {
      model: { select: `m.id AS key, m.display_name AS label`, join: `JOIN ai_models m ON m.id = l.model_id`, group: 'm.id, m.display_name' },
      provider: { select: `p.id AS key, p.display_name AS label`, join: `JOIN ai_providers p ON p.id = l.provider_id`, group: 'p.id, p.display_name' },
      purpose: { select: `l.purpose::text AS key, l.purpose::text AS label`, join: '', group: 'l.purpose' },
      day: { select: `to_char(date_trunc('day', l.created_at), 'YYYY-MM-DD') AS key, to_char(date_trunc('day', l.created_at), 'YYYY-MM-DD') AS label`, join: '', group: `date_trunc('day', l.created_at)` },
      agent: {
        select: `COALESCE(a.slug, '(system call)') AS key, COALESCE(a.name, 'Classification, synthesis and other system calls') AS label`,
        join: `LEFT JOIN ai_agent_executions e ON e.id = l.agent_execution_id LEFT JOIN ai_agent_versions v ON v.id = e.agent_version_id LEFT JOIN ai_agents a ON a.id = v.agent_id`,
        group: 'a.slug, a.name',
      },
    };
    const g = key[groupBy];
    const params: unknown[] = [from, to];
    let modelFilter = '';
    if (modelId) {
      params.push(modelId);
      modelFilter = `AND l.model_id = $3`;
    }
    const rows = await this.ds.query(
      `SELECT ${g.select}, count(*)::int AS calls, count(*) FILTER (WHERE l.outcome <> 'SUCCEEDED')::int AS failures,
              COALESCE(sum(l.input_tokens),0)::int AS "inputTokens", COALESCE(sum(l.output_tokens),0)::int AS "outputTokens",
              sum(l.estimated_cost)::float AS "estimatedCost", round(avg(l.latency_ms))::int AS "avgLatencyMs"
       FROM ai_model_usage_logs l ${g.join}
       WHERE l.created_at BETWEEN $1 AND $2 ${modelFilter}
       GROUP BY ${g.group} ORDER BY ${groupBy === 'day' ? 'key' : 'calls DESC'}`,
      params,
    );
    const currencies: { currency: string }[] = await this.ds.query(`SELECT DISTINCT pricing->>'currency' AS currency FROM ai_models WHERE pricing IS NOT NULL`);
    return {
      from: from.toISOString(), to: to.toISOString(), groupBy, rows,
      currency: currencies.length === 1 ? currencies[0].currency : null,
      costNote: 'Estimated from the price recorded on each model at call time. Calls to models without pricing have no cost.',
    };
  }

  async dashboard(q: RangeQueryDto) {
    const { from, to } = range(q);
    const [agents] = await this.ds.query(
      `SELECT count(*) FILTER (WHERE status <> 'ARCHIVED')::int AS total, count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
              count(*) FILTER (WHERE status = 'INACTIVE')::int AS inactive, count(*) FILTER (WHERE status = 'DRAFT')::int AS draft,
              count(*) FILTER (WHERE status = 'ARCHIVED')::int AS archived
       FROM ai_agents WHERE kind = 'EVALUATOR'`,
    );
    const [cats] = await this.ds.query(
      `SELECT count(*)::int AS active,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM ai_agent_categories m JOIN ai_agents a ON a.id = m.agent_id WHERE m.category_id = c.id AND a.status = 'ACTIVE' AND m.role <> 'OPTIONAL'))::int AS covered
       FROM idea_categories c WHERE c.is_active`,
    );
    const [ex] = await this.ds.query(
      `SELECT count(*)::int AS executions, count(*) FILTER (WHERE outcome <> 'SUCCEEDED')::int AS failures,
              round(avg(latency_ms))::int AS "avgLatencyMs", round(percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms))::int AS "p95LatencyMs"
       FROM ai_agent_executions WHERE purpose = 'EVALUATION' AND started_at BETWEEN $1 AND $2`,
      [from, to],
    );
    const [fb] = await this.ds.query(
      `SELECT count(*) FILTER (WHERE ra.status = 'SUCCEEDED')::int AS succeeded, count(*) FILTER (WHERE ra.used_fallback)::int AS "usedFallback"
       FROM ai_evaluation_run_agents ra JOIN ai_evaluation_runs r ON r.id = ra.run_id WHERE r.created_at BETWEEN $1 AND $2`,
      [from, to],
    );
    const [reports] = await this.ds.query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE report_status = 'COMPLETE')::int AS complete, count(*) FILTER (WHERE report_status = 'PARTIAL')::int AS partial,
              count(*) FILTER (WHERE report_status = 'INSUFFICIENT')::int AS insufficient, count(*) FILTER (WHERE report_status = 'HEURISTIC')::int AS heuristic
       FROM idea_evaluations WHERE created_at BETWEEN $1 AND $2`,
      [from, to],
    );
    const topAgents = await this.ds.query(
      `SELECT a.slug, a.name, count(*)::int AS executions, count(*) FILTER (WHERE e.outcome <> 'SUCCEEDED')::int AS failures
       FROM ai_agent_executions e JOIN ai_agent_versions v ON v.id = e.agent_version_id JOIN ai_agents a ON a.id = v.agent_id
       WHERE e.purpose = 'EVALUATION' AND e.started_at BETWEEN $1 AND $2 GROUP BY a.slug, a.name
       HAVING count(*) FILTER (WHERE e.outcome <> 'SUCCEEDED') > 0 ORDER BY failures DESC, executions DESC LIMIT 5`,
      [from, to],
    );
    const topModels = await this.ds.query(
      `SELECT m.id, m.display_name AS "displayName", count(*)::int AS calls, count(*) FILTER (WHERE l.outcome <> 'SUCCEEDED')::int AS failures
       FROM ai_model_usage_logs l JOIN ai_models m ON m.id = l.model_id WHERE l.created_at BETWEEN $1 AND $2 AND l.purpose <> 'HEALTH_CHECK'
       GROUP BY m.id, m.display_name HAVING count(*) FILTER (WHERE l.outcome <> 'SUCCEEDED') > 0 ORDER BY failures DESC LIMIT 5`,
      [from, to],
    );
    return {
      from: from.toISOString(), to: to.toISOString(),
      agents, categories: { active: cats.active, covered: cats.covered },
      executions: { ...ex, failureRate: ex.executions ? +(ex.failures / ex.executions).toFixed(3) : null },
      fallback: { ...fb, rate: fb.succeeded ? +(fb.usedFallback / fb.succeeded).toFixed(3) : null },
      reports, topFailingAgents: topAgents, topFailingModels: topModels,
      note: 'Counts come from recorded executions only; test runs are excluded.',
    };
  }

  async health() {
    const providers: ProviderOut[] = await this.ds.query(`${PROVIDER_SELECT} ORDER BY p.display_name`);
    const models: { id: string; provider_id: string; display_name: string; status: string; availability: string; last_checked_at: Date | null }[] = await this.ds.query(
      `SELECT id, provider_id, display_name, status, availability, last_checked_at FROM ai_models ORDER BY display_name`,
    );
    const recent: { model_id: string; calls: number; failures: number }[] = await this.ds.query(
      `SELECT model_id, count(*)::int AS calls, count(*) FILTER (WHERE outcome <> 'SUCCEEDED')::int AS failures
       FROM ai_model_usage_logs WHERE created_at > now() - interval '15 minutes' AND purpose <> 'HEALTH_CHECK' GROUP BY model_id`,
    );
    const [day] = await this.ds.query(
      `SELECT count(*) FILTER (WHERE outcome = 'SUCCEEDED')::int AS succeeded, count(*) FILTER (WHERE outcome <> 'SUCCEEDED')::int AS failed
       FROM ai_model_usage_logs WHERE created_at > now() - interval '24 hours' AND purpose <> 'HEALTH_CHECK'`,
    );
    const fallbackResults = await this.ds.query(
      `SELECT i.reference_code AS "ideaReference", e.report_status AS "reportStatus", e.method, e.created_at AS "createdAt"
       FROM idea_evaluations e JOIN ideas i ON i.id = e.idea_id
       WHERE e.created_at > now() - interval '7 days' AND (e.report_status IN ('HEURISTIC','PARTIAL') OR e.method = 'HEURISTIC_FALLBACK')
       ORDER BY e.created_at DESC LIMIT 20`,
    );
    const [fallbackAgents] = await this.ds.query(`SELECT count(*)::int AS n FROM ai_evaluation_run_agents WHERE used_fallback AND finished_at > now() - interval '24 hours'`);
    const derive = (id: string) => {
      const r = recent.find((x) => x.model_id === id);
      if (!r || r.calls < 2) return null;
      const rate = r.failures / r.calls;
      return rate >= 0.5 ? 'DOWN' : rate >= 0.2 ? 'DEGRADED' : 'UP';
    };
    const llmUp = await this.registry.anyEvaluatorRunnable();
    return {
      llm: llmUp ? 'up' : 'down',
      embeddings: { available: await this.embeddings.available(), model: this.embeddings.modelName, note: (await this.embeddings.available()) ? null : this.embeddings.reason },
      last24h: day,
      agentResultsFromFallbackModels24h: fallbackAgents.n,
      providers: providers.map((p) => ({
        ...this.present(p),
        models: models.filter((m) => m.provider_id === p.id).map((m) => ({
          id: m.id, displayName: m.display_name, status: m.status, availability: m.availability, derivedAvailability: derive(m.id),
          lastCheckedAt: m.last_checked_at, breaker: this.gateway.breakerState(m.id),
        })),
      })),
      recentFallbackReports: fallbackResults,
    };
  }
}
