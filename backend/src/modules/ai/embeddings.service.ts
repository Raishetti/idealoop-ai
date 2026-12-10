import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { existsSync } from 'fs';
import { join, resolve } from 'path';

/**
 * Embeddings are environment-configured (agent-model-management §4.1): local all-MiniLM-L6-v2 via
 * transformers.js, loaded from EMBEDDING_MODEL_PATH with remote downloads disabled. When the model is not
 * present the platform keeps working on the glossary-lexical path (AI-08, AI-11).
 */
@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger('Embeddings');
  private extractor: ((t: string, o: object) => Promise<{ data: Float32Array }>) | null = null;
  private loading: Promise<void> | null = null;
  private unavailableReason: string | null = null;

  constructor(private readonly config: ConfigService) {}

  get modelName(): string {
    return this.config.get('EMBEDDING_MODEL') ?? 'Xenova/all-MiniLM-L6-v2';
  }

  static embeddingText(title: string, description: string) {
    return `${title}. ${description}`;
  }

  static hash(text: string) {
    return createHash('sha256').update(text).digest('hex');
  }

  private async load() {
    if (this.config.get('EMBEDDING_PROVIDER') === 'none') {
      this.unavailableReason = 'embeddings disabled (EMBEDDING_PROVIDER=none)';
      return;
    }
    const base = resolve(this.config.get('EMBEDDING_MODEL_PATH') ?? './models');
    if (!existsSync(join(base, this.modelName, 'onnx'))) {
      this.unavailableReason = `model files not found under ${base} (run npm run models:prepare)`;
      this.logger.warn(`Embeddings unavailable: ${this.unavailableReason}. Using the lexical fallback.`);
      return;
    }
    try {
      // transformers.js is ESM-only; load it with a real dynamic import from CommonJS.
      const tf = await (new Function('m', 'return import(m)') as (m: string) => Promise<typeof import('@huggingface/transformers')>)('@huggingface/transformers');
      tf.env.allowRemoteModels = false;
      tf.env.localModelPath = base + '/';
      const pipe = await tf.pipeline('feature-extraction', this.modelName, { dtype: 'fp32' });
      this.extractor = pipe as unknown as typeof this.extractor;
      this.logger.log(`Embedding model ready: ${this.modelName}`);
    } catch (e) {
      this.unavailableReason = `failed to load model: ${(e as Error).message}`;
      this.logger.warn(`Embeddings unavailable: ${this.unavailableReason}`);
    }
  }

  async available(): Promise<boolean> {
    if (!this.loading) this.loading = this.load();
    await this.loading;
    return !!this.extractor;
  }

  get reason() {
    return this.unavailableReason;
  }

  async embed(text: string): Promise<number[] | null> {
    if (!(await this.available())) return null;
    const out = await this.extractor!(text, { pooling: 'mean', normalize: true });
    return Array.from(out.data);
  }
}

export const cosine = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
