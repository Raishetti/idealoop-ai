import { heuristicEvaluation } from '../engine/heuristic';
import { FakeAdapter, GenerateRequest } from './adapters';

/**
 * Deterministic default behaviours for the FAKE provider, used by automated tests only. They derive
 * plausible, schema-valid output from the idea text so the whole multi-agent pipeline can be exercised
 * without a network. Tests override individual behaviours with FakeAdapter.script().
 */
const ideaField = (req: GenerateRequest, label: string) => req.user.match(new RegExp(`^${label}: (.*)$`, 'm'))?.[1] ?? '';

export function registerFakeDefaults() {
  FakeAdapter.setDefault('health_check', () => ({ ok: true }));
  FakeAdapter.setDefault('agent_evaluation', (req) => {
    const codes = [...req.user.matchAll(/^- ([A-Z_]+) \(/gm)].map((m) => m[1]);
    const title = ideaField(req, 'Title');
    const description = ideaField(req, 'Description');
    const h = heuristicEvaluation({ title, description, expectedImpact: ideaField(req, 'Expected impact') });
    const quote = description.split(/[,.]/)[0].trim().slice(0, 120);
    const insufficient = h.completeness < 0.4;
    return {
      criterionAssessments: codes.map((code) => ({
        code,
        rating: h.result.assessments.find((a) => a.code === code)?.rating ?? 3,
        rationale: `Assessment of ${code.toLowerCase().replace('_', ' ')} based on the described mechanism and impact.`,
        evidence: quote ? [quote] : [],
        assumptions: [],
      })),
      informationSufficiency: insufficient ? 'INSUFFICIENT' : 'SUFFICIENT',
      summary: `Specialist view of "${title}".`,
      strengths: ['Addresses a concrete problem'],
      concerns: insufficient ? ['The idea lacks detail'] : ['Baseline for the claimed benefit is not stated'],
      risks: [{ risk: 'Adoption may be slower than expected', domain: 'operational', severity: 'LOW', likelihood: 'MEDIUM', mitigation: 'Pilot with one team first' }],
      recommendations: [{ title: 'Measure the baseline first', detail: 'Record the current value of the main outcome before the pilot.', priority: 'MEDIUM' }],
      advisoryRecommendation: insufficient ? 'NEEDS_MORE_INFO' : 'PROCEED_WITH_CHANGES',
      clarificationQuestions: insufficient ? h.questions.slice(0, 2) : [],
      ...(codes.includes('COST_EFFORT') ? { effortEstimate: { personWeeksMin: 2, personWeeksMax: 6, costBand: 'LOW', assumptions: ['One small team'] } } : {}),
    };
  });
  FakeAdapter.setDefault('category_classification', (req) => {
    const text = req.user.toLowerCase();
    const rules: [string, RegExp][] = [
      ['DATABASE', /sql|database|migration|snapshot|index/],
      ['SECURITY_COMPLIANCE', /pii|privacy|masking|aadhaar|compliance/],
      ['INFRASTRUCTURE', /staging|ci\/cd|container|cloud|deploy/],
      ['DEVELOPMENT', /code|unit test|pull request|bot|developer|app/],
      ['FINANCE', /invoice|billing|finance/],
      ['HR', /leave|hrms|holiday/],
      ['ADMINISTRATION', /coffee|pantry|office|floor/],
    ];
    const hits = rules.filter(([, rx]) => rx.test(text.split('<idea>')[1] ?? ''));
    return { categories: hits.slice(0, 3).map(([code], i) => ({ code, confidence: Math.max(0.6, 0.9 - i * 0.1), rationale: `Mentions ${code.toLowerCase()} topics.`, evidenceQuotes: [] })) };
  });
  FakeAdapter.setDefault('evaluation_synthesis', () => ({
    overallAssessment: 'The specialists see a useful idea with a clear mechanism; the main gaps are measurement and rollout detail.',
    strengths: [{ text: 'Addresses a concrete problem', sourceAgents: [] }],
    weaknesses: [{ text: 'Baseline for the benefit is missing', sourceAgents: [] }],
    recommendations: [{ title: 'Measure the baseline first', detail: 'Record the current value before the pilot.', priority: 'MEDIUM', sourceAgents: [] }],
    conflictExplanations: [],
  }));
  FakeAdapter.setDefault('duplicate_adjudication', (req) => ({
    pairs: [...req.user.matchAll(/Ref (IDEA-\d+)/g)].map((m) => ({
      candidateRef: m[1], verdict: 'OVERLAPPING', overlapSummary: 'Both address the same underlying problem with different mechanisms.',
      sharedConcepts: ['shared environments'], differences: [{ aspect: 'Mechanism', thisIdea: 'This approach', otherIdea: 'Another approach' }],
      recommendedAction: 'LINK', rationale: 'Related approaches; keep both and coordinate.',
    })),
  }));
  FakeAdapter.setDefault('improvement_suggestions', () => ({
    improvedProblemStatement: 'State who is affected, how often, and what it costs today.',
    mvpScope: { inScope: ['One team pilot'], outOfScope: ['Organisation-wide rollout'], suggestedTimeboxWeeks: 4, firstPilotGroup: 'One volunteer team' },
    edgeCases: [{ case: 'Conflicting requests at the same time', handling: 'First come, first served with a visible queue' }],
    risks: [{ risk: 'Low adoption', severity: 'MEDIUM', mitigation: 'Involve users in the pilot design' }],
    successMetrics: [{ name: 'Hours saved per week', unit: 'hours/week', baselineHint: 'Measure for two weeks before the pilot', target: '−50% vs baseline', measurementMethod: 'Team time log' }],
    refinements: [{ title: 'Add a measurement plan', detail: 'Define the baseline and target.', priority: 'HIGH' }],
    clarificationQuestions: [],
  }));
}
