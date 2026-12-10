import glossary from '../../../database/seed/lexical-glossary.json';

/**
 * Glossary-normalised TF-IDF (ADR-030). Synonyms map to canonical tokens before weighting, so ideas that
 * describe one problem in different words ("reserve a staging server" vs "lock a test environment") still match.
 */
const PAIRS = (glossary as { groups: { canonical: string; terms: string[] }[] }).groups
  .flatMap((g) => g.terms.map((t) => [t.toLowerCase(), g.canonical] as const))
  .sort((a, b) => b[0].length - a[0].length);
const RX = PAIRS.map(([t, c]) => [new RegExp(`(?<![\\w-])${t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?![\\w-])`, 'g'), ` ${c} `] as const);

const STOP = new Set(
  'a an and are as at be by can for from has have if in into is it its of on or so that the their them they this to was we were will with without when whenever before after our us not no do does'.split(' '),
);

export function normalise(text: string): string[] {
  let t = text.toLowerCase();
  for (const [rx, c] of RX) t = t.replace(rx, c);
  return t
    .split(/[^a-z0-9_%]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Cosine similarity of glossary-normalised TF-IDF vectors (sublinear tf) over a small corpus. */
export function lexicalSimilarities(target: string, corpus: { id: string; text: string }[]): Map<string, number> {
  const docs = [{ id: '__target__', tokens: normalise(target) }, ...corpus.map((d) => ({ id: d.id, tokens: normalise(d.text) }))];
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d.tokens)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = docs.length;
  const vec = (tokens: string[]) => {
    const tf = new Map<string, number>();
    for (const w of tokens) tf.set(w, (tf.get(w) ?? 0) + 1);
    const v = new Map<string, number>();
    for (const [w, c] of tf) v.set(w, (1 + Math.log(c)) * (Math.log((1 + n) / (1 + (df.get(w) ?? 0))) + 1));
    const norm = Math.sqrt([...v.values()].reduce((a, x) => a + x * x, 0)) || 1;
    for (const [w, x] of v) v.set(w, x / norm);
    return v;
  };
  const t = vec(docs[0].tokens);
  const out = new Map<string, number>();
  for (const d of docs.slice(1)) {
    const v = vec(d.tokens);
    let dot = 0;
    for (const [w, x] of t) dot += x * (v.get(w) ?? 0);
    out.set(d.id, Math.round(dot * 1000) / 1000);
  }
  return out;
}

/** Key-term Jaccard overlap, stored as a supporting signal on similarity rows. */
export function jaccard(a: string, b: string): number {
  const A = new Set(normalise(a));
  const B = new Set(normalise(b));
  const inter = [...A].filter((x) => B.has(x)).length;
  return A.size + B.size - inter ? Math.round((inter / (A.size + B.size - inter)) * 1000) / 1000 : 0;
}
