/**
 * Evaluation aggregation engine (ai-orchestration-architecture §6, evaluation-criteria §4).
 * Pure and deterministic: the overall score is computed here, never taken from a model (BR-E03).
 */
export interface CriterionDef {
  code: string;
  name: string;
  weight: number;
  higherIsBetter: boolean;
}

export interface AgentAssessment {
  code: string;
  rating: number;
  rationale: string;
  evidence: string[];
  assumptions: string[];
  ungrounded: boolean;
}

export interface AgentResultInput {
  agentSlug: string;
  agentName: string;
  criteriaRoles: Record<string, 'PRIMARY' | 'SUPPORTING'>;
  assessments: AgentAssessment[];
  informationSufficiency: 'SUFFICIENT' | 'PARTIAL' | 'INSUFFICIENT';
  advisoryRecommendation: 'PROCEED' | 'PROCEED_WITH_CHANGES' | 'NEEDS_MORE_INFO' | 'NOT_RECOMMENDED';
  risks: { risk: string; domain: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; likelihood: 'LOW' | 'MEDIUM' | 'HIGH'; mitigation: string }[];
  effortEstimate?: { personWeeksMin: number; personWeeksMax: number; costBand: 'LOW' | 'MEDIUM' | 'HIGH'; assumptions: string[] };
}

export interface PlannedAgent {
  agentSlug: string;
  agentName: string;
  isMandatory: boolean;
  succeeded: boolean;
}

export interface AggregationSettings {
  supportingAuthority: number;
  ungroundedFactor: number;
  conflictSpread: number;
  informationCompleteness: number;
  mandatoryCriteria: string[];
  reducedScope: boolean;
}

export interface CriterionResult {
  code: string;
  name: string;
  weight: number;
  higherIsBetter: boolean;
  isCovered: boolean;
  specialistCovered: boolean;
  rating: number | null;
  score: number | null;
  effectiveScore: number | null;
  points: number | null;
  spread: number | null;
  hasConflict: boolean;
  contributors: { agentSlug: string; agentName: string; rating: number; role: 'PRIMARY' | 'SUPPORTING'; authority: number; ungrounded: boolean }[];
  rationale: string;
  evidence: string[];
  assumptions: string[];
  rule: 'WEIGHTED_MEAN' | 'CONSERVATIVE_MAX';
}

export type ReportStatus = 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT' | 'HEURISTIC';

export interface AggregationOutput {
  criteria: CriterionResult[];
  overallScore: number | null;
  scoreLow: number | null;
  scoreHigh: number | null;
  agentCompletion: number;
  criterionCoverage: number;
  reportStatus: ReportStatus;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  conflicts: { type: string; criterionCode?: string; riskDomain?: string; agents: string[]; detail: string }[];
  missing: { agentSlug?: string; criterionCode?: string; reason: string }[];
  advisorySummary: Record<string, number>;
  effortEstimate: { personWeeksMin: number; personWeeksMax: number; costBand: string; sourceAgents: string[] } | null;
  risks: { risk: string; domain: string; severity: string; likelihood: string; mitigation: string; sourceAgents: string[] }[];
  groundingRatio: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const ratingToScore = (rating: number) => (rating - 1) * 25;
const effective = (score: number, higherIsBetter: boolean) => (higherIsBetter ? score : 100 - score);
const SEV = { LOW: 1, MEDIUM: 2, HIGH: 3 } as const;

export function aggregate(criteria: CriterionDef[], planned: PlannedAgent[], results: AgentResultInput[], s: AggregationSettings): AggregationOutput {
  const out: CriterionResult[] = [];
  const conflicts: AggregationOutput['conflicts'] = [];
  for (const c of criteria) {
    const contributors = results.flatMap((r) => {
      const role = r.criteriaRoles[c.code];
      const a = r.assessments.find((x) => x.code === c.code);
      if (!role || !a) return [];
      const authority = role === 'PRIMARY' ? 1 : s.supportingAuthority;
      return [{ agentSlug: r.agentSlug, agentName: r.agentName, rating: a.rating, role, authority, ungrounded: a.ungrounded, a }];
    });
    if (!contributors.length) {
      out.push({ code: c.code, name: c.name, weight: c.weight, higherIsBetter: c.higherIsBetter, isCovered: false, specialistCovered: false, rating: null, score: null, effectiveScore: null, points: null, spread: null, hasConflict: false, contributors: [], rationale: 'No specialist assessed this criterion.', evidence: [], assumptions: [], rule: 'WEIGHTED_MEAN' });
      continue;
    }
    const primaries = contributors.filter((x) => x.role === 'PRIMARY');
    let rating: number;
    let rule: CriterionResult['rule'] = 'WEIGHTED_MEAN';
    if (c.code === 'RISK_LEVEL' && primaries.length) {
      rating = Math.max(...primaries.map((x) => x.rating)); // conservative rule (§6.2)
      rule = 'CONSERVATIVE_MAX';
    } else {
      const wsum = contributors.reduce((acc, x) => acc + x.authority * (x.ungrounded ? s.ungroundedFactor : 1), 0);
      rating = r1(contributors.reduce((acc, x) => acc + x.authority * (x.ungrounded ? s.ungroundedFactor : 1) * x.rating, 0) / wsum);
    }
    const ratings = contributors.map((x) => x.rating);
    const spread = Math.max(...ratings) - Math.min(...ratings);
    const hasConflict = spread >= s.conflictSpread;
    if (hasConflict) {
      const lo = contributors.reduce((a, b) => (b.rating < a.rating ? b : a));
      const hi = contributors.reduce((a, b) => (b.rating > a.rating ? b : a));
      conflicts.push({ type: 'RATING_DISAGREEMENT', criterionCode: c.code, agents: [lo.agentSlug, hi.agentSlug], detail: `${lo.agentName} rated ${lo.rating}; ${hi.agentName} rated ${hi.rating}.` });
    }
    const score = ratingToScore(rating);
    const eff = effective(score, c.higherIsBetter);
    const lead = [...contributors].sort((a, b) => b.authority - a.authority || b.rating - a.rating);
    out.push({
      code: c.code, name: c.name, weight: c.weight, higherIsBetter: c.higherIsBetter, isCovered: true, specialistCovered: primaries.length > 0,
      rating, score, effectiveScore: eff, points: r2((c.weight * eff) / 100), spread, hasConflict,
      contributors: contributors.map(({ a: _a, ...x }) => x),
      rationale: lead.slice(0, 2).map((x) => `${x.agentName}: ${x.a.rationale}`).join(' ').slice(0, 800),
      evidence: [...new Set(contributors.flatMap((x) => (x.ungrounded ? [] : x.a.evidence)))].slice(0, 4),
      assumptions: [...new Set(contributors.flatMap((x) => x.a.assumptions))].slice(0, 4),
      rule,
    });
  }

  // Overall: uncovered criteria are excluded, not zeroed (§6.3).
  const covered = out.filter((c) => c.isCovered);
  const totalWeight = criteria.reduce((a, c) => a + c.weight, 0);
  const coveredWeight = covered.reduce((a, c) => a + c.weight, 0);
  const criterionCoverage = totalWeight ? r2(coveredWeight / totalWeight) : 0;
  const overall = coveredWeight ? r1(covered.reduce((a, c) => a + c.weight * (c.effectiveScore as number), 0) / coveredWeight) : null;

  // Range: each criterion at its min / max contributing rating; uncovered at 1 and 5 (§6.5).
  let lo = 0;
  let hi = 0;
  for (const c of out) {
    let ratings: number[];
    if (!c.isCovered) ratings = [1, 5];
    else if (c.rule === 'CONSERVATIVE_MAX') ratings = c.contributors.filter((x) => x.role === 'PRIMARY').map((x) => x.rating);
    else ratings = c.contributors.map((x) => x.rating);
    const a = effective(ratingToScore(Math.min(...ratings)), c.higherIsBetter);
    const b = effective(ratingToScore(Math.max(...ratings)), c.higherIsBetter);
    lo += c.weight * Math.min(a, b);
    hi += c.weight * Math.max(a, b);
  }
  let scoreLow = totalWeight ? r1(lo / totalWeight) : null;
  let scoreHigh = totalWeight ? r1(hi / totalWeight) : null;
  if (overall !== null && scoreLow !== null && scoreHigh !== null) {
    scoreLow = Math.min(scoreLow, overall);
    scoreHigh = Math.max(scoreHigh, overall);
  }

  // Completeness and status (§6.5, BR-X05).
  const succeeded = planned.filter((p) => p.succeeded);
  const agentCompletion = planned.length ? r2(succeeded.length / planned.length) : 0;
  const missing: AggregationOutput['missing'] = [
    ...planned.filter((p) => !p.succeeded).map((p) => ({ agentSlug: p.agentSlug, reason: 'agent failed' })),
    ...out.filter((c) => !c.isCovered).map((c) => ({ criterionCode: c.code, reason: 'no successful agent covers this criterion' })),
  ];
  const mandatoryUncovered = s.mandatoryCriteria.some((code) => !out.find((c) => c.code === code)?.specialistCovered);
  let reportStatus: ReportStatus;
  if (!results.length) reportStatus = 'HEURISTIC';
  else if (criterionCoverage < 0.5) reportStatus = 'INSUFFICIENT';
  else if (succeeded.length < planned.length || mandatoryUncovered || s.reducedScope) reportStatus = 'PARTIAL';
  else reportStatus = 'COMPLETE';

  // Advisory distribution and disagreement (§6.4).
  const advisorySummary: Record<string, number> = {};
  for (const r of results) advisorySummary[r.advisoryRecommendation] = (advisorySummary[r.advisoryRecommendation] ?? 0) + 1;
  if (advisorySummary.PROCEED && advisorySummary.NOT_RECOMMENDED) {
    conflicts.push({ type: 'ADVISORY_DISAGREEMENT', agents: results.filter((r) => ['PROCEED', 'NOT_RECOMMENDED'].includes(r.advisoryRecommendation)).map((r) => r.agentSlug), detail: 'Some specialists recommend proceeding while others do not.' });
  }

  // Risk register: merge by normalised text, keep highest severity; detect domain disagreement.
  const riskMap = new Map<string, AggregationOutput['risks'][number]>();
  for (const r of results) {
    for (const k of r.risks) {
      const key = k.risk.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').slice(0, 6).join(' ');
      const prev = riskMap.get(key);
      if (!prev) riskMap.set(key, { ...k, sourceAgents: [r.agentSlug] });
      else {
        prev.sourceAgents.push(r.agentSlug);
        if (SEV[k.severity] > SEV[prev.severity as keyof typeof SEV]) Object.assign(prev, { severity: k.severity, likelihood: k.likelihood, mitigation: k.mitigation });
      }
    }
  }
  const byDomain = new Map<string, { high: string[]; low: string[] }>();
  for (const r of results) for (const k of r.risks) {
    const d = byDomain.get(k.domain.toLowerCase()) ?? { high: [], low: [] };
    if (k.severity === 'HIGH') d.high.push(r.agentSlug);
    if (k.severity === 'LOW') d.low.push(r.agentSlug);
    byDomain.set(k.domain.toLowerCase(), d);
  }
  for (const [domain, d] of byDomain) {
    const others = d.low.filter((a) => !d.high.includes(a));
    if (d.high.length && others.length) conflicts.push({ type: 'RISK_DISAGREEMENT', riskDomain: domain, agents: [...new Set([...d.high, ...others])], detail: `Specialists disagree on ${domain} risk severity (HIGH vs LOW).` });
  }
  const risks = [...riskMap.values()].sort((a, b) => SEV[b.severity as keyof typeof SEV] - SEV[a.severity as keyof typeof SEV]).slice(0, 10);

  // Effort envelope (§6.5): range across agents, most frequent cost band.
  const efforts = results.filter((r) => r.effortEstimate);
  let effortEstimate: AggregationOutput['effortEstimate'] = null;
  if (efforts.length) {
    const bands = efforts.map((r) => r.effortEstimate!.costBand);
    const band = ['LOW', 'MEDIUM', 'HIGH'].reduce((best, b) => (bands.filter((x) => x === b).length > bands.filter((x) => x === best).length ? b : best), bands[0]);
    effortEstimate = {
      personWeeksMin: Math.min(...efforts.map((r) => r.effortEstimate!.personWeeksMin)),
      personWeeksMax: Math.max(...efforts.map((r) => r.effortEstimate!.personWeeksMax)),
      costBand: band,
      sourceAgents: efforts.map((r) => r.agentSlug),
    };
  }

  // Confidence (code-derived, §6.5).
  const allAssessments = results.flatMap((r) => r.assessments);
  const groundingRatio = allAssessments.length ? r2(allAssessments.filter((a) => !a.ungrounded).length / allAssessments.length) : 0;
  const insufficientMajority = results.length > 0 && results.filter((r) => r.informationSufficiency === 'INSUFFICIENT').length > results.length / 2;
  const sufficientMajority = results.length > 0 && results.filter((r) => r.informationSufficiency === 'SUFFICIENT').length > results.length / 2;
  const weightedConflict = out.some((c) => c.hasConflict && c.weight > 0);
  let confidence: AggregationOutput['confidence'] = 'MEDIUM';
  if (reportStatus === 'INSUFFICIENT' || reportStatus === 'HEURISTIC' || s.informationCompleteness < 0.4 || insufficientMajority) confidence = 'LOW';
  else if (reportStatus === 'COMPLETE' && s.informationCompleteness >= 0.7 && groundingRatio >= 0.75 && !weightedConflict && sufficientMajority) confidence = 'HIGH';

  return {
    criteria: out,
    overallScore: reportStatus === 'INSUFFICIENT' ? null : overall,
    scoreLow: reportStatus === 'INSUFFICIENT' ? null : scoreLow,
    scoreHigh: reportStatus === 'INSUFFICIENT' ? null : scoreHigh,
    agentCompletion,
    criterionCoverage,
    reportStatus,
    confidence,
    conflicts,
    missing,
    advisorySummary,
    effortEstimate,
    risks,
    groundingRatio,
  };
}
