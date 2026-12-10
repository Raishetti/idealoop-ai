import { AgentResultInput } from './aggregation';
import { IdeaText, fullText, informationCompleteness } from './text';

/**
 * Deterministic fallback when no AI specialist succeeded (BR-X05 HEURISTIC, NFR-03). It only reads cues in
 * the idea text, says so in every rationale, and its report is always labelled "Heuristic estimate" with
 * LOW confidence. It is not presented as AI judgement.
 */
const SYSTEMS = /\b(slack|teams|ci\/cd|pipeline|hrms|billing|invoice|email|calendar|pull requests?|database|sql|snapshots?|containers?|cloud|api|crm|erp)\b/gi;
const SENSITIVE = /\b(pii|personal|customer|aadhaar|pan|email|phone|salary|payroll|health|production|billing|invoice)\b/i;
const AI = /\b(ai|machine learning|ml|llm|model)\b/i;
const PHYSICAL = /\b(install|purchase|buy|machine|furniture|office|floor|pantry)\b/i;
const VALUE = /\b(compliance|audit|invoice|dispute|production|hotfix|cost|revenue|outage|security)\b/i;
const THEMES: [string, RegExp][] = [
  ['Engineering productivity', /\b(test|deploy|review|pull request|staging|environment|developer|qa|regression|code)\b/i],
  ['Cloud cost optimisation', /\b(cloud|cost|idle|spin down|teardown|containers?)\b/i],
  ['Data privacy & compliance', /\b(privacy|pii|masking|compliance|audit|aadhaar|pan)\b/i],
  ['Client delivery excellence', /\b(client|invoice|billing|delivery)\b/i],
  ['Employee experience', /\b(employee|mood|people|wellbeing|coffee|office)\b/i],
];

export function heuristicEvaluation(idea: IdeaText): { result: AgentResultInput; completeness: number; themes: string[]; questions: string[] } {
  const text = fullText(idea);
  const info = informationCompleteness(idea);
  const systems = new Set((text.match(SYSTEMS) ?? []).map((s) => s.toLowerCase())).size;
  const physical = PHYSICAL.test(text) && systems === 0;
  const themes = THEMES.filter(([, rx]) => rx.test(text)).map(([n]) => n);
  const vagueImpact = (idea.expectedImpact ?? '').trim().split(/\s+/).length < 4;
  const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
  const note = 'Rule-based estimate from text cues, not an AI assessment.';

  const impact = clamp(info.parts.quantifiedImpact ? 4 + (VALUE.test(text) ? 0.5 : 0) : vagueImpact ? 2 : 3);
  const feasibility = clamp(info.score < 0.4 ? 3 : physical ? 5 : systems >= 3 ? 3 : 4);
  const complexity = clamp(physical ? 1 : 1 + systems * 0.75 + (AI.test(text) ? 1 : 0));
  const cost = clamp(physical ? 4 : 5 - systems * 0.75 - (AI.test(text) ? 0.5 : 0));
  const alignment = clamp(themes.length >= 2 ? 4 : themes.length === 1 ? 3 : 2);
  const risk = clamp(physical ? 1 : SENSITIVE.test(text) ? 3 + (systems >= 3 ? 1 : 0) : 2);

  const a = (code: string, rating: number, why: string) => ({ code, rating, rationale: `${why} ${note}`, evidence: [], assumptions: [], ungrounded: false });
  const result: AgentResultInput = {
    agentSlug: 'heuristic',
    agentName: 'Rule-based estimate',
    criteriaRoles: { BUSINESS_IMPACT: 'PRIMARY', FEASIBILITY: 'PRIMARY', COST_EFFORT: 'PRIMARY', STRATEGIC_ALIGNMENT: 'PRIMARY', TECHNICAL_COMPLEXITY: 'PRIMARY', RISK_LEVEL: 'PRIMARY' },
    assessments: [
      a('BUSINESS_IMPACT', impact, info.parts.quantifiedImpact ? 'The expected impact is quantified.' : vagueImpact ? 'The expected impact is vague and unquantified.' : 'The impact is described but not quantified.'),
      a('FEASIBILITY', feasibility, info.score < 0.4 ? 'The mechanism is not described clearly enough to judge.' : `The idea describes a concrete mechanism touching ${systems} system(s).`),
      a('COST_EFFORT', cost, physical ? 'A purchase or installation rather than a software build.' : `Effort grows with the ${systems} system(s) involved.`),
      a('STRATEGIC_ALIGNMENT', alignment, themes.length ? `Relates to: ${themes.join(', ')}.` : 'No clear link to an active strategic theme.'),
      a('TECHNICAL_COMPLEXITY', complexity, physical ? 'No software build involved.' : `${systems} integration point(s)${AI.test(text) ? ' plus AI components' : ''}.`),
      a('RISK_LEVEL', risk, SENSITIVE.test(text) ? 'Touches sensitive data or production systems.' : physical ? 'Low, easily reversible change.' : 'No sensitive data or production systems mentioned.'),
    ],
    informationSufficiency: info.score < 0.4 ? 'INSUFFICIENT' : info.score < 0.7 ? 'PARTIAL' : 'SUFFICIENT',
    advisoryRecommendation: info.score < 0.4 ? 'NEEDS_MORE_INFO' : 'PROCEED_WITH_CHANGES',
    risks: SENSITIVE.test(text) ? [{ risk: 'Handles sensitive data or production systems', domain: 'data', severity: 'MEDIUM', likelihood: 'MEDIUM', mitigation: 'Review data handling and access before building.' }] : [],
  };
  const questions: string[] = [];
  if (!info.parts.problem) questions.push('What problem does this solve, and for whom?');
  if (!info.parts.mechanism) questions.push('How would it work? Describe the main steps or components.');
  if (!info.parts.quantifiedImpact) questions.push('How would you measure the benefit (hours, money, errors)?');
  if (!info.parts.specificTitle) questions.push('Can you give the idea a more specific title?');
  return { result, completeness: info.score, themes, questions };
}
