import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

/** Provider-neutral request: business code never builds provider-specific payloads (MA-06, P6). */
export interface GenerateRequest {
  modelKey: string;
  system: string;
  user: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens: number;
  timeoutMs: number;
  structuredMode: 'TOOL_USE' | 'JSON_SCHEMA' | 'JSON_PROMPT';
}

export interface GenerateResult {
  output: unknown;
  rawText: string;
  inputTokens: number;
  outputTokens: number;
}

export type ModelErrorKind = 'TIMEOUT' | 'RATE_LIMITED' | 'PROVIDER_ERROR' | 'MODEL_UNAVAILABLE' | 'INVALID_OUTPUT';

export class ModelCallError extends Error {
  constructor(
    public readonly kind: ModelErrorKind,
    message: string,
    public readonly retriable: boolean,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

export interface ModelAdapter {
  generate(req: GenerateRequest): Promise<GenerateResult>;
}

function classify(e: unknown): ModelCallError {
  const err = e as { status?: number; name?: string; message?: string; headers?: Record<string, string>; error?: { message?: string; type?: string }; body?: { error?: { message?: string } } };
  // Anthropic SDK puts the real error detail in err.error.message; fall back to err.message
  const detail = err.error?.message ?? err.body?.error?.message ?? err.message ?? 'provider error';
  const msg = detail.slice(0, 300);
  if (err.name === 'AbortError' || /timed? ?out|ETIMEDOUT/i.test(msg)) return new ModelCallError('TIMEOUT', 'Model call timed out', true);
  if (err.status === 429) {
    const ra = Number(err.headers?.['retry-after']);
    const quota = /insufficient_quota|exceeded your current quota|no credits remaining/i.test(msg);
    return new ModelCallError('RATE_LIMITED', `Rate limited by provider: ${msg}`, !quota, Number.isFinite(ra) ? ra * 1000 : undefined);
  }
  if (err.status && err.status >= 500) return new ModelCallError('PROVIDER_ERROR', `Provider error ${err.status}`, true);
  if (err.status === 401 || err.status === 403) return new ModelCallError('MODEL_UNAVAILABLE', 'Provider rejected the credential', false);
  if (err.status === 404) return new ModelCallError('MODEL_UNAVAILABLE', 'Model not found at provider', false);
  if (err.status && err.status >= 400) return new ModelCallError('PROVIDER_ERROR', `Request rejected (${err.status}): ${msg}`, false);
  return new ModelCallError('PROVIDER_ERROR', msg.replace(/sk-[\w-]+/g, '[redacted]'), true);
}

function parseJson(text: string): unknown {
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cleaned = withoutThink.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // fall through to INVALID_OUTPUT
      }
    }
    throw new ModelCallError('INVALID_OUTPUT', 'Output is not valid JSON', true);
  }
}

/** Anthropic: forced tool use gives schema-shaped output. */
export class AnthropicAdapter implements ModelAdapter {
  private readonly client: Anthropic;
  constructor(apiKey: string, baseURL?: string) {
    this.client = new Anthropic({ apiKey, baseURL, maxRetries: 0 });
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    try {
      const res = await this.client.messages.create(
        {
          model: req.modelKey,
          max_tokens: req.maxOutputTokens,
          system: req.system,
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          messages: [{ role: 'user', content: req.user }],
          tools: [{ name: req.schemaName, description: 'Return the result in this structure.', input_schema: req.jsonSchema as Anthropic.Tool.InputSchema }],
          tool_choice: { type: 'tool', name: req.schemaName },
        },
        { timeout: req.timeoutMs },
      );
      const block = res.content.find((b) => b.type === 'tool_use');
      if (!block || block.type !== 'tool_use') throw new ModelCallError('INVALID_OUTPUT', 'No structured output returned', true);
      return { output: block.input, rawText: JSON.stringify(block.input), inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
    } catch (e) {
      throw e instanceof ModelCallError ? e : classify(e);
    }
  }
}

function normalizeOpenAIBaseUrl(baseURL?: string): string | undefined {
  if (!baseURL) return undefined;
  let normalized = baseURL.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(normalized)) {
    normalized = normalized.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
  }
  return normalized || undefined;
}

/** OpenAI-compatible (OpenAI, Azure OpenAI, Ollama, LM Studio…): JSON schema or JSON mode. */
export class OpenAICompatibleAdapter implements ModelAdapter {
  private readonly client: OpenAI;
  constructor(apiKey: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey: apiKey || 'not-needed', baseURL: normalizeOpenAIBaseUrl(baseURL), maxRetries: 0 });
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const jsonPrompt = req.structuredMode !== 'JSON_SCHEMA';
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: jsonPrompt ? `${req.system}\n\nReturn only valid JSON matching this schema:\n${JSON.stringify(req.jsonSchema)}` : req.system },
      { role: 'user', content: req.user },
    ];
    const basePayload = {
      model: req.modelKey,
      max_tokens: req.maxOutputTokens,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      messages,
    };
    const responseFormat: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming['response_format'] = jsonPrompt
      ? { type: 'json_object' }
      : { type: 'json_schema', json_schema: { name: req.schemaName, schema: req.jsonSchema, strict: false } };
    try {
      const res = await this.client.chat.completions.create({ ...basePayload, response_format: responseFormat }, { timeout: req.timeoutMs });
      const text = res.choices[0]?.message?.content ?? '';
      if (!text.trim()) throw new ModelCallError('INVALID_OUTPUT', `Model returned empty content (finish_reason: ${res.choices[0]?.finish_reason ?? 'unknown'})`, true);
      return { output: parseJson(text), rawText: text, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 };
    } catch (e) {
      if (e instanceof ModelCallError) throw e;
      const err = classify(e);
      // Some OpenAI-compatible gateways (e.g. Groq, NVIDIA NIM) reject strict response_format with 400 when a model emits fences/reasoning or unsupported schema; retry once without response_format.
      if (err.kind === 'PROVIDER_ERROR' && /validate json|json_validate_failed|response_format|json_object|json_schema|structured.?output|not supported/i.test(err.message)) {
        try {
          const res = await this.client.chat.completions.create(basePayload, { timeout: req.timeoutMs });
          const text = res.choices[0]?.message?.content ?? '';
          if (!text.trim()) throw new ModelCallError('INVALID_OUTPUT', `Model returned empty content (finish_reason: ${res.choices[0]?.finish_reason ?? 'unknown'})`, true);
          return { output: parseJson(text), rawText: text, inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 };
        } catch (retryErr) {
          throw retryErr instanceof ModelCallError ? retryErr : classify(retryErr);
        }
      }
      throw err;
    }
  }
}

/** xAI Grok: OpenAI-compatible chat completions API defaulting to https://api.x.ai/v1. */
export class GrokAdapter extends OpenAICompatibleAdapter {
  constructor(apiKey: string, baseURL: string = 'https://api.x.ai/v1') {
    super(apiKey, baseURL);
  }
}

/** OpenRouter: OpenAI-compatible aggregator API defaulting to https://openrouter.ai/api/v1. */
export class OpenRouterAdapter extends OpenAICompatibleAdapter {
  constructor(apiKey: string, baseURL: string = 'https://openrouter.ai/api/v1') {
    super(apiKey, baseURL);
  }
}

function stripGeminiUnsupported(schema: Record<string, unknown>): Record<string, unknown> {
  // Gemini responseSchema rejects additionalProperties, $schema, and $defs
  const { additionalProperties: _a, $schema: _s, $defs: _d, definitions: _def, ...rest } = schema;
  if (rest.properties && typeof rest.properties === 'object') {
    rest.properties = Object.fromEntries(
      Object.entries(rest.properties as Record<string, unknown>).map(([k, v]) => [k, stripGeminiUnsupported(v as Record<string, unknown>)]),
    );
  }
  if (rest.items && typeof rest.items === 'object') rest.items = stripGeminiUnsupported(rest.items as Record<string, unknown>);
  return rest;
}

function hasUntypedObject(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const obj = node as Record<string, unknown>;
  if (obj.type === 'object' && (!obj.properties || Object.keys(obj.properties as object).length === 0)) return true;
  if (obj.properties && typeof obj.properties === 'object' && Object.values(obj.properties).some(hasUntypedObject)) return true;
  if (obj.items && hasUntypedObject(obj.items)) return true;
  return false;
}

/** Google Gemini: native generateContent API with JSON schema or JSON prompt structured output. */
export class GeminiAdapter implements ModelAdapter {
  constructor(private readonly apiKey: string, private readonly baseUrl: string = 'https://generativelanguage.googleapis.com/v1beta') {}

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(req.modelKey)}:generateContent`;
    const cleanedSchema = stripGeminiUnsupported(req.jsonSchema);
    const useResponseSchema = req.structuredMode === 'JSON_SCHEMA' && !hasUntypedObject(cleanedSchema);
    const systemText = useResponseSchema
      ? req.system
      : `${req.system}\n\nReturn only valid JSON matching this schema:\n${JSON.stringify(req.jsonSchema)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemText }] },
          contents: [{ role: 'user', parts: [{ text: req.user }] }],
          generationConfig: {
            maxOutputTokens: req.maxOutputTokens,
            ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
            responseMimeType: 'application/json',
            ...(useResponseSchema ? { responseSchema: cleanedSchema } : {}),
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        const rawBody = await res.text().catch(() => '');
        let errData: { error?: { message?: string; status?: string } } = {};
        try { errData = JSON.parse(rawBody); } catch {}
        const msg = (errData.error?.message || rawBody.slice(0, 200) || `HTTP ${res.status}`).slice(0, 300);
        throw classify({ status: res.status, message: msg });
      }
      const data = await res.json() as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
      const candidate = data.candidates?.[0];
      const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (!text) {
        const reason = candidate?.finishReason ?? 'no content in response';
        throw new ModelCallError('INVALID_OUTPUT', `Gemini returned no text (finishReason: ${reason})`, reason !== 'SAFETY');
      }
      return { output: parseJson(text), rawText: text, inputTokens: data.usageMetadata?.promptTokenCount ?? 0, outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0 };
    } catch (e) {
      clearTimeout(timer);
      throw e instanceof ModelCallError ? e : classify(e);
    }
  }
}

/**
 * Deterministic adapter for tests (and an explicitly enabled offline demo). Behaviour is scripted per
 * schema with `FakeAdapter.script`; without a script it returns a minimal valid response built by the
 * registered default builder. Never selected for production agents unless DEMO_MODE is on.
 */
export type FakeScript = (req: GenerateRequest, call: number) => unknown | Promise<unknown>;
export class FakeAdapter implements ModelAdapter {
  private static scripts = new Map<string, FakeScript>();
  private static defaults = new Map<string, FakeScript>();
  private static calls = new Map<string, number>();

  static script(schemaName: string, fn: FakeScript) {
    FakeAdapter.scripts.set(schemaName, fn);
  }
  static setDefault(schemaName: string, fn: FakeScript) {
    FakeAdapter.defaults.set(schemaName, fn);
  }
  static reset() {
    FakeAdapter.scripts.clear();
    FakeAdapter.calls.clear();
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const n = (FakeAdapter.calls.get(req.schemaName) ?? 0) + 1;
    FakeAdapter.calls.set(req.schemaName, n);
    const fn = FakeAdapter.scripts.get(req.schemaName) ?? FakeAdapter.defaults.get(req.schemaName);
    if (!fn) throw new ModelCallError('MODEL_UNAVAILABLE', `No fake behaviour for ${req.schemaName}`, false);
    const out = await fn(req, n);
    if (out instanceof ModelCallError) throw out;
    return { output: out, rawText: JSON.stringify(out), inputTokens: Math.ceil((req.system.length + req.user.length) / 4), outputTokens: Math.ceil(JSON.stringify(out).length / 4) };
  }
}
