/**
 * Downloads the local embedding model once (npm run models:prepare) into EMBEDDING_MODEL_PATH (default ./models).
 * At runtime the backend loads it with remote downloads disabled, so no idea text ever leaves the server
 * for embeddings. Without the model, duplicate detection uses the labelled lexical fallback.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const model = process.env.EMBEDDING_MODEL ?? 'Xenova/all-MiniLM-L6-v2';
const base = resolve(process.env.EMBEDDING_MODEL_PATH ?? './models');

if (existsSync(join(base, model, 'onnx'))) {
  console.log(`Model already present: ${join(base, model)}`);
  process.exit(0);
}

const tf = await import('@huggingface/transformers');
tf.env.cacheDir = base;
tf.env.allowLocalModels = false;
console.log(`Downloading ${model} into ${base} …`);
try {
  const pipe = await tf.pipeline('feature-extraction', model, { dtype: 'fp32' });
  const out = await pipe('connectivity check', { pooling: 'mean', normalize: true });
  console.log(`Ready: ${model} (${out.data.length} dimensions)`);
} catch (e) {
  console.error(`Could not download the model: ${e.message}`);
  console.error('The platform still works; duplicate detection will use the lexical fallback.');
  process.exit(1);
}
