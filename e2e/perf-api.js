// Run from a directory with autocannon installed: PW=<demo password> node e2e/perf-api.js <out.json>
// NFR-08 check: non-AI API latency at demo scale (10 concurrent connections, 10 s per endpoint).
const autocannon = require('autocannon');
const base = 'http://localhost:3000/api/v1';
(async () => {
  const login = async (email) => (await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: process.env.PW }) })).json()).data.accessToken;
  const priya = await login('priya.menon@northwind.demo');
  const neha = await login('neha.iyer@northwind.demo');
  const ideas = (await (await fetch(`${base}/ideas?scope=visible&pageSize=20`, { headers: { authorization: `Bearer ${priya}` } })).json()).data;
  const i7 = ideas.find((i) => i.referenceCode === 'IDEA-007').id;
  const targets = [
    ['GET /ideas (list, committee)', '/ideas?scope=visible&pageSize=20', priya],
    ['GET /ideas/:id', `/ideas/${i7}`, priya],
    ['GET /ideas/:id/evaluations/current', `/ideas/${i7}/evaluations/current`, priya],
    ['GET /ideas/:id/similarities', `/ideas/${i7}/similarities`, priya],
    ['GET /dashboard/me (employee)', '/dashboard/me', neha],
    ['GET /analytics/summary', '/analytics/summary', priya],
    ['GET /analytics/impact', '/analytics/impact', priya],
    ['GET /notifications', '/notifications', neha],
  ];
  const out = [];
  for (const [name, path, tok] of targets) {
    const r = await autocannon({ url: base + path, connections: 10, duration: 10, headers: { authorization: `Bearer ${tok}` } });
    out.push({ endpoint: name, requests: r.requests.total, non2xx: r.non2xx, p50: r.latency.p50, p90: r.latency.p90, p97_5: r.latency.p97_5, p99: r.latency.p99, max: r.latency.max, rps: Math.round(r.requests.average) });
    console.log(JSON.stringify(out.at(-1)));
  }
  require('fs').writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
})();
