/** Text helpers shared by the clarity gate, grounding checks and heuristics. */
export interface IdeaText {
  title: string;
  description: string;
  problemStatement?: string | null;
  proposedSolution?: string | null;
  expectedImpact?: string | null;
  targetUsers?: string | null;
}

export const fullText = (i: IdeaText) =>
  [i.title, i.description, i.problemStatement, i.proposedSolution, i.expectedImpact, i.targetUsers].filter(Boolean).join('\n');

const GENERIC_TITLE = /^(app|idea|new idea|app idea|improvement|suggestion|proposal|project|tool|system)s?$/i;
const PROBLEM_PHRASE = /\b(so (that )?(people|we|teams?|users?)|prevent|avoid|reduce|eliminat|stop|instead of|don'?t have to|problem|pain|issue|delay|risk|mismatch|clash|collision|overwrite|block)/i;
const MECHANISM = /\b(build|scan|integrate|install|parse|automat|mask|reserve|book|lock|flag|sync|create|use|deploy|detect|generate|schedule|notify|replace|add|let|lets)\w*\b/i;
const QUANTIFIED = /(\d+(\.\d+)?\s*(%|percent|hours?|hrs?|h\/|days?|weeks?|minutes?|mins?|squads?|teams?|people|users?|inr|₹|\$|k\b|x\b)|~\s*\d+|\d+\s*\/\s*(week|month|day))/i;

/**
 * Rule-based information completeness 0–1 (evaluation-criteria §4). Drives the clarity gate and confidence.
 * Expected on the samples: IDEA-008 ≈ 0.2 (gate fires), IDEA-006 ≈ 0.55, others ≥ 0.6.
 */
export function informationCompleteness(i: IdeaText): { score: number; parts: Record<string, boolean> } {
  const desc = i.description ?? '';
  const words = i.title.trim().split(/\s+/);
  const parts = {
    descriptionLength: desc.length >= 120,
    problem: !!i.problemStatement?.trim() || PROBLEM_PHRASE.test(desc),
    mechanism: !!i.proposedSolution?.trim() || MECHANISM.test(desc),
    quantifiedImpact: QUANTIFIED.test(i.expectedImpact ?? '') || QUANTIFIED.test(desc),
    specificTitle: words.length >= 3 && !GENERIC_TITLE.test(i.title.trim()) && !words.every((w) => GENERIC_TITLE.test(w)),
  };
  const score = (parts.descriptionLength ? 0.25 : 0) + (parts.problem ? 0.2 : 0) + (parts.mechanism ? 0.2 : 0) + (parts.quantifiedImpact ? 0.2 : 0) + (parts.specificTitle ? 0.15 : 0);
  return { score: Math.round(score * 100) / 100, parts };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();

/**
 * A quote counts as grounded when ≥ 90% of its words appear, in order-insensitive form, within
 * the idea text (ai-orchestration §5.3: fuzzy ≥ 90%).
 */
export function isGrounded(quote: string, source: string): boolean {
  const q = norm(quote);
  if (!q) return false;
  const s = norm(source);
  if (s.includes(q)) return true;
  const words = q.split(' ').filter((w) => w.length > 2);
  if (!words.length) return false;
  const present = words.filter((w) => s.includes(w)).length;
  return present / words.length >= 0.9;
}
