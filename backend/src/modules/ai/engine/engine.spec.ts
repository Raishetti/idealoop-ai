import { readFileSync } from 'fs';
import { join } from 'path';
import { AgentResultInput, CriterionDef, aggregate } from './aggregation';
import { SelAgent, selectAgents } from './selection';
import { informationCompleteness, isGrounded } from './text';

const CRITERIA: CriterionDef[] = [
  { code: 'BUSINESS_IMPACT', name: 'Business impact', weight: 30, higherIsBetter: true },
  { code: 'FEASIBILITY', name: 'Feasibility', weight: 20, higherIsBetter: true },
  { code: 'COST_EFFORT', name: 'Cost / effort', weight: 15, higherIsBetter: true },
  { code: 'STRATEGIC_ALIGNMENT', name: 'Strategic alignment', weight: 15, higherIsBetter: true },
  { code: 'TECHNICAL_COMPLEXITY', name: 'Technical complexity', weight: 10, higherIsBetter: false },
  { code: 'RISK_LEVEL', name: 'Risk level', weight: 10, higherIsBetter: false },
];
const SETTINGS = { supportingAuthority: 0.5, ungroundedFactor: 0.6, conflictSpread: 2, informationCompleteness: 0.8, mandatoryCriteria: [], reducedScope: false };

function agent(slug: string, roles: Record<string, 'PRIMARY' | 'SUPPORTING'>, ratings: Record<string, number>, ungrounded: string[] = []): AgentResultInput {
  return {
    agentSlug: slug, agentName: slug, criteriaRoles: roles,
    assessments: Object.entries(ratings).map(([code, rating]) => ({ code, rating, rationale: `${slug} on ${code}`, evidence: ['quote'], assumptions: [], ungrounded: ungrounded.includes(code) })),
    informationSufficiency: 'SUFFICIENT', advisoryRecommendation: 'PROCEED_WITH_CHANGES', risks: [],
  };
}

describe('aggregation engine (evaluation-criteria §5 worked example)', () => {
  const results = [
    agent('dba', { FEASIBILITY: 'PRIMARY', RISK_LEVEL: 'PRIMARY', TECHNICAL_COMPLEXITY: 'SUPPORTING' }, { FEASIBILITY: 4, RISK_LEVEL: 2, TECHNICAL_COMPLEXITY: 3 }),
    agent('security', { RISK_LEVEL: 'PRIMARY', FEASIBILITY: 'SUPPORTING' }, { RISK_LEVEL: 3, FEASIBILITY: 4 }),
    agent('developer', { FEASIBILITY: 'PRIMARY', TECHNICAL_COMPLEXITY: 'PRIMARY', COST_EFFORT: 'SUPPORTING' }, { FEASIBILITY: 4, TECHNICAL_COMPLEXITY: 3, COST_EFFORT: 4 }),
    agent('qa', { RISK_LEVEL: 'PRIMARY', FEASIBILITY: 'SUPPORTING', TECHNICAL_COMPLEXITY: 'SUPPORTING' }, { RISK_LEVEL: 2, FEASIBILITY: 3, TECHNICAL_COMPLEXITY: 2 }, ['FEASIBILITY']),
    agent('architect', { FEASIBILITY: 'PRIMARY', TECHNICAL_COMPLEXITY: 'PRIMARY', STRATEGIC_ALIGNMENT: 'SUPPORTING' }, { FEASIBILITY: 5, TECHNICAL_COMPLEXITY: 3, STRATEGIC_ALIGNMENT: 4 }),
    agent('business', { BUSINESS_IMPACT: 'PRIMARY', STRATEGIC_ALIGNMENT: 'PRIMARY', COST_EFFORT: 'PRIMARY' }, { BUSINESS_IMPACT: 4, STRATEGIC_ALIGNMENT: 4, COST_EFFORT: 4 }),
  ];
  const planned = results.map((r) => ({ agentSlug: r.agentSlug, agentName: r.agentName, isMandatory: true, succeeded: true }));
  const out = aggregate(CRITERIA, planned, results, SETTINGS);
  const by = (code: string) => out.criteria.find((c) => c.code === code)!;

  it('consolidates each criterion once with authority and grounding weights', () => {
    expect(by('FEASIBILITY').rating).toBe(4.2); // 15.9 / 3.8
    expect(by('TECHNICAL_COMPLEXITY').rating).toBe(2.8);
    expect(by('COST_EFFORT').rating).toBe(4);
  });

  it('uses the conservative max for risk', () => {
    expect(by('RISK_LEVEL').rating).toBe(3);
    expect(by('RISK_LEVEL').rule).toBe('CONSERVATIVE_MAX');
  });

  it('computes the overall score and range in code (71.5, 65–80)', () => {
    expect(out.overallScore).toBe(71.5);
    expect(out.scoreLow).toBe(65);
    expect(out.scoreHigh).toBe(80);
  });

  it('flags the feasibility conflict and lowers confidence to MEDIUM', () => {
    expect(out.conflicts.map((c) => c.criterionCode)).toEqual(['FEASIBILITY']);
    expect(out.confidence).toBe('MEDIUM');
    expect(out.reportStatus).toBe('COMPLETE');
  });

  it('marks a run with a failed agent as PARTIAL, excludes uncovered criteria and never zeroes them', () => {
    const noBusiness = results.filter((r) => r.agentSlug !== 'business');
    const p = planned.map((x) => ({ ...x, succeeded: x.agentSlug !== 'business' }));
    const partial = aggregate(CRITERIA, p, noBusiness, SETTINGS);
    expect(partial.reportStatus).toBe('PARTIAL');
    expect(partial.missing).toEqual(expect.arrayContaining([{ agentSlug: 'business', reason: 'agent failed' }, expect.objectContaining({ criterionCode: 'BUSINESS_IMPACT' })]));
    expect(partial.criterionCoverage).toBe(0.7);
    expect(partial.overallScore).not.toBeNull();
    expect(partial.scoreHigh! - partial.scoreLow!).toBeGreaterThan(out.scoreHigh! - out.scoreLow!);
  });

  it('hides the score when coverage is below half (INSUFFICIENT) (AC-13.3)', () => {
    const only = [agent('risk', { RISK_LEVEL: 'PRIMARY' }, { RISK_LEVEL: 2 })];
    const r = aggregate(CRITERIA, [{ agentSlug: 'risk', agentName: 'risk', isMandatory: true, succeeded: true }], only, SETTINGS);
    expect(r.reportStatus).toBe('INSUFFICIENT');
    expect(r.overallScore).toBeNull();
    expect(r.confidence).toBe('LOW');
  });

  it('reports HEURISTIC when no evaluator succeeded', () => {
    const r = aggregate(CRITERIA, planned.map((p) => ({ ...p, succeeded: false })), [], SETTINGS);
    expect(r.reportStatus).toBe('HEURISTIC');
  });
});

describe('agent selection engine (sample-data-analysis §5)', () => {
  const cfg = JSON.parse(readFileSync(join(__dirname, '../../../database/seed/ai-config.json'), 'utf8'));
  const agents = new Map<string, SelAgent>(
    cfg.agents.filter((a: { kind: string }) => a.kind === 'EVALUATOR').map((a: { slug: string; name: string; priority: number; baseline: boolean; criteria: Record<string, 'PRIMARY' | 'SUPPORTING'> }) => [
      a.slug, { slug: a.slug, name: a.name, priority: a.priority, isBaseline: a.baseline, criteria: a.criteria, eligible: true },
    ]),
  );
  const cats = new Map<string, { slug: string; role: 'MANDATORY' | 'DEFAULT' | 'OPTIONAL' }[]>(
    cfg.categories.map((c: { code: string; agents: Record<string, 'MANDATORY' | 'DEFAULT' | 'OPTIONAL'> }) => [c.code, Object.entries(c.agents).map(([slug, role]) => ({ slug, role }))]),
  );
  const criteria = cfg.criteria.map((c: { code: string; coverageAgent: string }) => ({ code: c.code, coverageAgent: c.coverageAgent }));
  const run = (classes: [string, number][], max = 6) =>
    selectAgents({ categories: classes.map(([code, confidence]) => ({ code, confidence, agents: cats.get(code)! })), agents, criteria, maxAgents: max });
  const slugs = (o: ReturnType<typeof run>) => o.plan.map((p) => p.slug).sort();

  // Full parity with the golden table (sample-data-analysis §5) for the documented classifications.
  const GOLDEN: [string, [string, number][], string[], string[]][] = [
    ['001', [['INFRASTRUCTURE', 0.78], ['DEVELOPMENT', 0.66]], ['devops-agent', 'finops-agent', 'developer-agent', 'qa-agent', 'business-impact-agent', 'security-agent'], ['solution-architect-agent', 'cloud-architect-agent']],
    ['002', [['DEVELOPMENT', 0.74], ['INFRASTRUCTURE', 0.62]], ['developer-agent', 'qa-agent', 'devops-agent', 'finops-agent', 'business-impact-agent', 'security-agent'], ['solution-architect-agent', 'cloud-architect-agent']],
    ['003', [['INFRASTRUCTURE', 0.88]], ['devops-agent', 'finops-agent', 'business-impact-agent', 'security-agent', 'cloud-architect-agent'], []],
    ['004', [['DATABASE', 0.86], ['DEVELOPMENT', 0.71]], ['dba-agent', 'security-agent', 'developer-agent', 'qa-agent', 'business-impact-agent', 'solution-architect-agent'], ['performance-agent']],
    ['005', [['FINANCE', 0.76], ['HR', 0.68]], ['financial-analyst-agent', 'compliance-agent', 'hr-operations-agent', 'business-impact-agent', 'solution-architect-agent', 'risk-agent'], []],
    ['006', [['ADMINISTRATION', 0.9]], ['operations-agent', 'cost-optimization-agent', 'business-impact-agent', 'employee-experience-agent'], []],
    ['007', [['DATABASE', 0.82], ['SECURITY_COMPLIANCE', 0.8], ['DEVELOPMENT', 0.57]], ['dba-agent', 'security-agent', 'compliance-agent', 'developer-agent', 'qa-agent', 'business-impact-agent'], ['risk-agent', 'solution-architect-agent', 'performance-agent']],
    ['008', [['DEVELOPMENT', 0.6]], ['developer-agent', 'qa-agent', 'business-impact-agent', 'security-agent', 'solution-architect-agent'], []],
  ];
  it.each(GOLDEN)('IDEA-%s matches the golden agent set and trimmed agents (AC-R.3)', (_ref, classes, runs, trimmed) => {
    const o = run(classes);
    expect(slugs(o)).toEqual([...runs].sort());
    expect(o.excluded.map((e) => e.slug).sort()).toEqual([...trimmed].sort());
    expect(o.limitExceeded).toBe(false);
    expect(o.uncoveredCriteria).toEqual([]);
  });

  it('IDEA-004 (Database + Development): request example set included, Security once, Performance trimmed', () => {
    const o = run([['DATABASE', 0.86], ['DEVELOPMENT', 0.71]]);
    expect(slugs(o)).toEqual(['business-impact-agent', 'dba-agent', 'developer-agent', 'qa-agent', 'security-agent', 'solution-architect-agent']);
    expect(o.plan.filter((p) => p.slug === 'security-agent')).toHaveLength(1);
    expect(o.plan.find((p) => p.slug === 'security-agent')!.reasons.map((r) => r.categoryCode)).toEqual(['DATABASE', 'DEVELOPMENT']);
    expect(o.excluded).toEqual([{ slug: 'performance-agent', reason: 'capacity limit' }]);
  });

  it('IDEA-007 (three categories): Security de-duplicated across mappings, exactly at the cap', () => {
    const o = run([['DATABASE', 0.82], ['SECURITY_COMPLIANCE', 0.8], ['DEVELOPMENT', 0.57]]);
    expect(o.plan).toHaveLength(6);
    expect(o.limitExceeded).toBe(false);
    expect(o.plan.find((p) => p.slug === 'security-agent')!.reasons.map((r) => r.categoryCode).sort()).toEqual(['DATABASE', 'DEVELOPMENT', 'SECURITY_COMPLIANCE']);
  });

  it('IDEA-006 (Administration): no technical agents (AC-R.4)', () => {
    const o = run([['ADMINISTRATION', 0.9]]);
    expect(slugs(o)).toEqual(['business-impact-agent', 'cost-optimization-agent', 'employee-experience-agent', 'operations-agent']);
  });

  it('IDEA-005 (Finance + HR): coverage fill adds the Solution Architect for technical complexity', () => {
    const o = run([['FINANCE', 0.76], ['HR', 0.68]]);
    const arch = o.plan.find((p) => p.slug === 'solution-architect-agent');
    expect(arch?.reasons).toEqual([{ type: 'COVERAGE', criterionCode: 'TECHNICAL_COMPLEXITY' }]);
    expect(o.plan.map((p) => p.slug)).toContain('compliance-agent');
  });

  it('IDEA-003 keeps FinOps even when Development also matches', () => {
    expect(slugs(run([['INFRASTRUCTURE', 0.88], ['DEVELOPMENT', 0.58]]))).toContain('finops-agent');
  });

  it('runs every protected agent and flags the limit when they exceed it', () => {
    const o = run([['DEVELOPMENT', 0.7], ['INFRASTRUCTURE', 0.65], ['DATABASE', 0.6]]);
    expect(o.limitExceeded).toBe(true);
    expect(o.plan.length).toBe(7);
  });

  it('excludes ineligible agents with a reason and falls back to coverage', () => {
    const copy = new Map(agents);
    copy.set('dba-agent', { ...copy.get('dba-agent')!, eligible: false, ineligibleReason: 'no available model' });
    const o = selectAgents({ categories: [{ code: 'DATABASE', confidence: 0.9, agents: cats.get('DATABASE')! }], agents: copy, criteria, maxAgents: 6 });
    expect(o.excluded).toContainEqual({ slug: 'dba-agent', reason: 'no available model' });
    expect(o.plan.map((p) => p.slug)).toContain('solution-architect-agent');
  });
});

describe('information completeness and grounding', () => {
  it('flags IDEA-008 and not IDEA-006 (clarity gate)', () => {
    const i8 = informationCompleteness({ title: 'App Idea', description: 'We should use AI to write unit tests automatically for old code.', expectedImpact: 'Faster coding.' });
    const i6 = informationCompleteness({ title: 'Free Coffee Machine on 3rd Floor', description: "Install an espresso machine near the east wing pantry so people don't have to walk downstairs.", expectedImpact: 'Better employee mood.' });
    const i1 = informationCompleteness({ title: 'Automated QA Environment Booking Bot', description: 'A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs.', expectedImpact: 'Saves ~5 hours/week of blocked testing across 4 squads.' });
    expect(i8.score).toBeLessThan(0.4);
    expect(i6.score).toBeGreaterThanOrEqual(0.4);
    expect(i1.score).toBeGreaterThanOrEqual(0.6);
  });

  it('accepts verbatim and near-verbatim quotes and rejects invented ones', () => {
    const src = 'Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval.';
    expect(isGrounded('flag missing indexes, table-locking ALTER statements', src)).toBe(true);
    expect(isGrounded('Flag missing indexes and table locking ALTER statements', src)).toBe(true);
    expect(isGrounded('Reduces cloud costs by 30% across all teams', src)).toBe(false);
  });
});
