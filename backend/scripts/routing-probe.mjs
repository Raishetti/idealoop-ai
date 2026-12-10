// Phase 5 probe: signals-only classification + agent selection of the eight fictional samples through
// the compiled application (plain Node, so the ESM embedding library loads as in production).
// Usage: DATABASE_URL=... EMBEDDING_PROVIDER=local|none EMBEDDING_MODEL_PATH=... node scripts/routing-probe.mjs <samples.json>
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module.js');
const { ClassificationService } = require('../dist/modules/ai/classification.service.js');
const { DataSource } = require('typeorm');

const samples = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
const cls = app.get(ClassificationService);
const ds = app.get(DataSource);
const depts = Object.fromEntries((await ds.query(`SELECT id, code FROM departments`)).map((d) => [d.code, d.id]));
const out = {};
for (const [ref, s] of Object.entries(samples)) {
  const r = await cls.classify(
    { id: '00000000-0000-0000-0000-000000000000', versionNumber: 1, referenceCode: `IDEA-${ref}`, department: s.dept, departmentCode: s.dept, departmentId: depts[s.dept], categoryHints: [], ...s },
    { llmAllowed: false, forceReclassify: true },
  );
  const all = await cls['signals']({ ...s, title: s.title, departmentCode: s.dept, categoryHints: [] }, await cls['registry'].categories());
  out[ref] = { all: Object.fromEntries([...all].filter(([, v]) => v >= 0.15)), status: r.status, method: r.method, categories: r.categories.map((c) => [c.code, c.confidence]) };
}
console.log(JSON.stringify(out));
await app.close();

// Pairwise similarity (duplicate detection inputs) with the real embedding model, when PROBE_PAIRS=1.
if (process.env.PROBE_PAIRS) {
  const ctx = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  const { EmbeddingsService, cosine } = require('../dist/modules/ai/embeddings.service.js');
  const { lexicalSimilarities } = require('../dist/modules/ai/engine/lexical.js');
  const emb = ctx.get(EmbeddingsService);
  const refs = Object.keys(samples);
  const text = (r) => EmbeddingsService.embeddingText(samples[r].title, samples[r].description);
  const vec = {};
  for (const r of refs) vec[r] = await emb.embed(text(r));
  const pairs = [];
  for (let i = 0; i < refs.length; i++) for (let j = i + 1; j < refs.length; j++) {
    const [a, b] = [refs[i], refs[j]];
    const lex = lexicalSimilarities(text(a), [{ id: b, text: text(b) }]).get(b) ?? 0;
    pairs.push({ pair: `${a}-${b}`, cosine: vec[a] ? +cosine(vec[a], vec[b]).toFixed(3) : null, lexical: +lex.toFixed(3) });
  }
  console.log('PAIRS ' + JSON.stringify({ model: emb.reason ?? 'loaded', pairs }));
  await ctx.close();
}
