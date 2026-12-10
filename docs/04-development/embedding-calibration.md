# Embedding Calibration (real MiniLM)

Phase 4 — Development · 2026-12-08
Procedure: [sample-data-analysis.md §4.4](../02-information-gathering/sample-data-analysis.md). Script: `scripts/calibration/calibrate.mjs`.

## Model provenance

`Xenova/all-MiniLM-L6-v2` (fp32 ONNX, 384 dimensions), loaded locally with `@huggingface/transformers` (`allowRemoteModels = false`). Hugging Face is blocked in the build workspace, so the files came from an npm package that vendors them with SHA-256 pins to Xenova's commit `751bff3`:

| File | SHA-256 (matches pin) |
|---|---|
| `onnx/model.onnx` | `759c3cd2b7fe7e93933ad23c4c9181b7396442a2ed746ec7c1d46192c469c46e` |
| `tokenizer.json` | `da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0` |

The product does not depend on that npm package: the backend loads the model from `EMBEDDING_MODEL_PATH` (prepared by `npm run models:prepare`, which downloads from Hugging Face where allowed or copies a local folder), and falls back to the lexical path when no model is present.

## Pairwise cosine similarity (title + description)

| Pair | Cosine | Expected |
|---|---|---|
| 002–003 | 0.496 | related |
| 001–002 | 0.452 | related |
| 001–003 | 0.441 | related |
| 001–007 | **0.404** | must not flag |
| 003–007 | 0.381 | unrelated |
| 003–004 | 0.337 | unrelated |
| 004–008 | 0.325 | must not flag |
| 004–007 | 0.324 | must not flag |
| 002–005 | 0.230 | must not flag |
| all others | ≤ 0.325 | unrelated |

## Decision (procedure step 3)

The lowest cluster pair (0.441) is below the provisional 0.45, so the threshold becomes 0.441 − 0.03 ≈ **0.41**. No must-not-flag pair reaches it (highest 0.404). No pair reaches the potential-duplicate threshold 0.85.

**The margin is thin (0.006 above 001–007).** Small sentence-embedding models score same-domain text ("QA", "staging", "automated") highly, so the embedding score alone cannot be relied on. Three safeguards:

1. **Candidate generation is a union**: a pair becomes a candidate if cosine ≥ 0.41 **or** glossary-lexical similarity ≥ 0.20 (ADR-030). The cluster's lexical scores (0.30–0.48) are far from 001–007 (0.09), so the union raises recall without adding that false pair.
2. **The duplicate adjudicator decides**: a candidate is stored only if the adjudicator's verdict is `SAME_IDEA`, `OVERLAPPING` or `COMPLEMENTARY`; `UNRELATED` drops it.
3. **Without the LLM** (fallback), a pair is stored as "possibly related (lower-confidence)" only when both signals agree weakly: cosine ≥ 0.41 and lexical ≥ 0.10, or lexical ≥ 0.20 alone.

## Paraphrase stability (§4.4 step 4)

Each variant against its original: 0.66–0.89 (strong). Cross-cluster paraphrases are weaker (003-paraphrase vs 001: 0.32; vs 002: 0.42), confirming that the lexical union and adjudication are needed for robust recall.

## Settings changed

| Key | Old | New |
|---|---|---|
| `duplicate.related_threshold` | 0.45 (provisional) | **0.41** |
| `duplicate.lexical_related_threshold` | 0.20 | 0.20 (unchanged) |
| `duplicate.lexical_supporting_threshold` (new) | — | 0.10 |
