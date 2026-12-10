/**
 * Agent selection engine (ai-orchestration-architecture §4.2). Pure: given categories, the agent
 * catalogue and criteria coverage agents it returns a de-duplicated, capped plan with reasons.
 */
export type Role = 'MANDATORY' | 'DEFAULT' | 'OPTIONAL';

export interface SelectionReason {
  type: 'CATEGORY' | 'BASELINE' | 'COVERAGE' | 'MANUAL';
  categoryCode?: string;
  role?: Role;
  criterionCode?: string;
  addedBy?: string;
}

export interface SelAgent {
  slug: string;
  name: string;
  priority: number;
  isBaseline: boolean;
  criteria: Record<string, 'PRIMARY' | 'SUPPORTING'>;
  eligible: boolean;
  ineligibleReason?: string;
}

export interface SelCategory {
  code: string;
  confidence: number;
  agents: { slug: string; role: Role }[];
}

export interface SelectionInput {
  categories: SelCategory[];
  agents: Map<string, SelAgent>;
  criteria: { code: string; coverageAgent: string | null }[];
  maxAgents: number;
}

export interface PlanEntry {
  slug: string;
  reasons: SelectionReason[];
  isMandatory: boolean;
  isProtected: boolean;
  score: number;
}

export interface SelectionOutput {
  plan: PlanEntry[];
  excluded: { slug: string; reason: string }[];
  suggestedExtras: string[];
  limitExceeded: boolean;
  uncoveredCriteria: string[];
}

export function selectAgents(input: SelectionInput): SelectionOutput {
  const cand = new Map<string, PlanEntry>();
  const excluded: SelectionOutput['excluded'] = [];
  const extras = new Set<string>();
  const add = (slug: string, reason: SelectionReason, protect: boolean, score = 0) => {
    const a = input.agents.get(slug);
    if (!a) return false;
    if (!a.eligible) {
      if (!excluded.find((e) => e.slug === slug)) excluded.push({ slug, reason: a.ineligibleReason ?? 'not eligible' });
      return false;
    }
    const e = cand.get(slug) ?? { slug, reasons: [], isMandatory: false, isProtected: false, score: 0 };
    e.reasons.push(reason);
    e.isProtected ||= protect;
    e.isMandatory ||= reason.role === 'MANDATORY' || reason.type === 'COVERAGE';
    e.score = Math.max(e.score, score);
    cand.set(slug, e);
    return true;
  };

  for (const c of [...input.categories].sort((a, b) => b.confidence - a.confidence)) {
    for (const m of c.agents) {
      if (m.role === 'OPTIONAL') {
        extras.add(m.slug);
        continue;
      }
      const a = input.agents.get(m.slug);
      add(m.slug, { type: 'CATEGORY', categoryCode: c.code, role: m.role }, m.role === 'MANDATORY', c.confidence * (a?.priority ?? 50));
    }
  }
  for (const a of input.agents.values()) if (a.isBaseline) add(a.slug, { type: 'BASELINE' }, true);

  // Coverage fill: every criterion needs a PRIMARY coverer among candidates (§4.3).
  const uncovered: string[] = [];
  for (const k of input.criteria) {
    const covered = [...cand.keys()].some((s) => input.agents.get(s)?.criteria[k.code] === 'PRIMARY');
    if (covered) continue;
    if (!k.coverageAgent || !add(k.coverageAgent, { type: 'COVERAGE', criterionCode: k.code }, true)) uncovered.push(k.code);
  }

  const protectedEntries = [...cand.values()].filter((e) => e.isProtected);
  const rest = [...cand.values()].filter((e) => !e.isProtected).sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  const slots = Math.max(0, input.maxAgents - protectedEntries.length);
  for (const e of rest.slice(slots)) excluded.push({ slug: e.slug, reason: 'capacity limit' });
  const plan = [...protectedEntries, ...rest.slice(0, slots)];
  return {
    plan,
    excluded,
    suggestedExtras: [...extras].filter((s) => !cand.has(s)),
    limitExceeded: protectedEntries.length > input.maxAgents,
    uncoveredCriteria: uncovered,
  };
}
