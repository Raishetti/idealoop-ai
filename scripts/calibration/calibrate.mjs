// Real-embedding calibration (sample-data-analysis §4.4). Embedding text = title + ". " + description.
import { pipeline, env } from '@huggingface/transformers';
env.allowRemoteModels = false;
env.localModelPath = new URL('./models/', import.meta.url).pathname;

const IDEAS = {
  '001': ['Automated QA Environment Booking Bot', 'A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs.'],
  '002': ['Shared Staging Server Scheduler in Teams', 'Build a calendar booking tool inside Microsoft Teams so developers and testers can lock test environments before deploying branches and avoid clashing.'],
  '003': ['Smart Staging Lock & Auto-Teardown', 'Integrate CI/CD pipelines with a lightweight lock manager that blocks deployments to staging if active automated tests are running, and spins down idle containers at night.'],
  '004': ['AI-Assisted Database Migration Reviewer', 'Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval.'],
  '005': ['One-Click Client Holiday & Leave Sync', 'Parse outgoing OOO emails and calendar invites to flag mismatches between internal HRMS leave records and client billing sheets before month-end invoicing.'],
  '006': ['Free Coffee Machine on 3rd Floor', "Install an espresso machine near the east wing pantry so people don't have to walk downstairs."],
  '007': ['Automated PII Masking for Lower Environments', 'An automated data-sanitization pipeline that masks customer emails, phone numbers, and PAN/Aadhaar fields whenever production snapshots are cloned to QA.'],
  '008': ['App Idea', 'We should use AI to write unit tests automatically for old code.'],
};
// Paraphrase variants (§4.4 step 4): one rewording per cluster idea, three of unrelated ideas.
const VARIANTS = {
  '001p': ['Chat bot for reserving test servers', 'QA testers book shared staging machines through a chat command for fixed time slots; idle bookings are released automatically so regression suites are not overwritten.'],
  '002p': ['Environment booking calendar for dev and QA', 'A shared calendar where developers and testers reserve test environments before they deploy a branch, so two teams never deploy to the same server at once.'],
  '003p': ['Pipeline-enforced staging locks', 'The CI system refuses to deploy to staging while automated test runs are in progress, and idle staging containers are shut down overnight to save money.'],
  '004p': ['Automatic review of schema changes', 'A pull-request check that reads database migration files and warns about long table locks, missing indexes and changes that cannot be rolled back.'],
  '006p': ['Espresso machine for the third floor', 'Put a coffee machine in the east-wing kitchen so staff do not need to go down a floor for coffee.'],
  '007p': ['Mask personal data in test copies', 'When production data is copied to QA, automatically replace customer emails, phone numbers and national ID numbers with masked values.'],
};
const ext = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'fp32' });
const embed = async (t, d) => Array.from((await ext(`${t}. ${d}`, { pooling: 'mean', normalize: true })).data);
const cos = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const E = {};
for (const [k, [t, d]] of Object.entries({ ...IDEAS, ...VARIANTS })) E[k] = await embed(t, d);
console.log('dims', E['001'].length);
const ids = Object.keys(IDEAS);
const pairs = [];
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) pairs.push([`${ids[i]}-${ids[j]}`, cos(E[ids[i]], E[ids[j]])]);
pairs.sort((a, b) => b[1] - a[1]);
console.log('\nAll pairs (sorted):');
for (const [p, s] of pairs) console.log(p, s.toFixed(3));
const cluster = ['001-002', '001-003', '002-003'];
const mustNot = ['004-007', '004-008', '001-007', '002-005'];
const lowCluster = Math.min(...pairs.filter(([p]) => cluster.includes(p)).map(([, s]) => s));
const highOther = Math.max(...pairs.filter(([p]) => !cluster.includes(p)).map(([, s]) => s));
const highMustNot = Math.max(...pairs.filter(([p]) => mustNot.includes(p)).map(([, s]) => s));
console.log(`\nlowest cluster ${lowCluster.toFixed(3)} | highest non-cluster ${highOther.toFixed(3)} | highest must-not ${highMustNot.toFixed(3)}`);
console.log('\nParaphrase stability (variant vs original, and vs cluster siblings):');
for (const k of Object.keys(VARIANTS)) {
  const o = k.slice(0, 3);
  const row = ids.map((i) => `${i}:${cos(E[k], E[i]).toFixed(2)}`).join(' ');
  console.log(k, row);
}
