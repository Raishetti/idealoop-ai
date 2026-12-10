import { z } from 'zod';

/**
 * Output schemas registered in code (ADR-022). Model output is validated with these before anything
 * is stored. Identity/metadata fields (agent, version, model, timestamps) are never taken from the model.
 */
export const RiskItem = z.object({
  risk: z.string().min(3).max(200),
  domain: z.string().max(40),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  likelihood: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  mitigation: z.string().max(300),
});

export const AgentEvaluationBody = z.object({
  criterionAssessments: z
    .array(
      z.object({
        code: z.string(),
        rating: z.number().int().min(1).max(5),
        rationale: z.string().min(20).max(500),
        evidence: z.array(z.string().max(300)).max(3),
        assumptions: z.array(z.string().max(200)).max(3),
      }),
    )
    .min(1),
  informationSufficiency: z.enum(['SUFFICIENT', 'PARTIAL', 'INSUFFICIENT']),
  summary: z.string().min(10).max(500),
  strengths: z.array(z.string().max(200)).max(5),
  concerns: z.array(z.string().max(200)).max(5),
  risks: z.array(RiskItem).max(6),
  recommendations: z
    .array(z.object({ title: z.string().max(120), detail: z.string().max(500), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']) }))
    .max(5),
  effortEstimate: z
    .object({
      personWeeksMin: z.number().min(0).max(520),
      personWeeksMax: z.number().min(0).max(520),
      costBand: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      assumptions: z.array(z.string().max(200)).max(4),
    })
    .optional(),
  advisoryRecommendation: z.enum(['PROCEED', 'PROCEED_WITH_CHANGES', 'NEEDS_MORE_INFO', 'NOT_RECOMMENDED']),
  clarificationQuestions: z.array(z.string().max(200)).max(3),
  alignedThemes: z.array(z.string().max(80)).max(5).optional(),
  customFindings: z.record(z.unknown()).optional(),
});
export type AgentEvaluation = z.infer<typeof AgentEvaluationBody>;

export const CategoryClassification = z.object({
  categories: z
    .array(
      z.object({
        code: z.string(),
        confidence: z.number().min(0).max(1),
        rationale: z.string().min(5).max(500),
        evidenceQuotes: z.array(z.string().max(300)).max(3),
      }),
    )
    .max(3),
});
export type CategoryClassificationOut = z.infer<typeof CategoryClassification>;

export const EvaluationSynthesis = z.object({
  overallAssessment: z.string().min(20).max(600),
  strengths: z.array(z.object({ text: z.string().max(200), sourceAgents: z.array(z.string()).max(8) })).max(6),
  weaknesses: z.array(z.object({ text: z.string().max(200), sourceAgents: z.array(z.string()).max(8) })).max(6),
  recommendations: z
    .array(z.object({ title: z.string().max(120), detail: z.string().max(500), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), sourceAgents: z.array(z.string()).max(8) }))
    .max(6),
  conflictExplanations: z.array(z.object({ criterionCode: z.string().optional(), explanation: z.string().max(400) })).max(6),
});
export type EvaluationSynthesisOut = z.infer<typeof EvaluationSynthesis>;

const ASPECTS = ['Problem', 'Target users', 'Mechanism', 'Platform/channel', 'Primary benefit'] as const;
export const DuplicateAdjudication = z.object({
  pairs: z
    .array(
      z.object({
        candidateRef: z.string(),
        verdict: z.enum(['SAME_IDEA', 'OVERLAPPING', 'COMPLEMENTARY', 'UNRELATED']),
        overlapSummary: z.string().max(400),
        sharedConcepts: z.array(z.string().max(80)).max(6),
        differences: z.array(z.object({ aspect: z.enum(ASPECTS), thisIdea: z.string().max(200), otherIdea: z.string().max(200) })).max(5),
        recommendedAction: z.enum(['MERGE', 'LINK', 'KEEP_SEPARATE']),
        rationale: z.string().max(400),
      }),
    )
    .max(5),
});
export type DuplicateAdjudicationOut = z.infer<typeof DuplicateAdjudication>;

export const SuggestionOutput = z.object({
  improvedProblemStatement: z.string().max(600),
  mvpScope: z.object({
    inScope: z.array(z.string().max(200)).min(1).max(5),
    outOfScope: z.array(z.string().max(200)).max(5),
    suggestedTimeboxWeeks: z.number().int().min(1).max(26),
    firstPilotGroup: z.string().max(200),
  }),
  edgeCases: z.array(z.object({ case: z.string().max(200), handling: z.string().max(300), sourceAgents: z.array(z.string()).max(6).optional() })).max(5),
  risks: z.array(z.object({ risk: z.string().max(200), severity: z.enum(['LOW', 'MEDIUM', 'HIGH']), mitigation: z.string().max(300), sourceAgents: z.array(z.string()).max(6).optional() })).max(5),
  successMetrics: z
    .array(
      z.object({
        name: z.string().max(120),
        unit: z.string().max(40),
        baselineHint: z.string().max(200),
        target: z.string().max(120),
        measurementMethod: z.string().max(200),
      }),
    )
    .min(1)
    .max(4),
  refinements: z
    .array(z.object({ title: z.string().max(120), detail: z.string().max(500), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), sourceAgents: z.array(z.string()).max(6).optional() }))
    .max(5),
  clarificationQuestions: z.array(z.string().max(200)).max(5),
});
export type SuggestionOutputT = z.infer<typeof SuggestionOutput>;

export const OUTPUT_SCHEMAS = {
  'agent-evaluation.v1': AgentEvaluationBody,
  'category-classification.v1': CategoryClassification,
  'evaluation-synthesis.v1': EvaluationSynthesis,
  'duplicate-adjudication.v1': DuplicateAdjudication,
  'improvement-suggestions.v1': SuggestionOutput,
} as const;
export type OutputSchemaKey = keyof typeof OUTPUT_SCHEMAS;
