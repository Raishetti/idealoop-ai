import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("idea_evaluations", { schema: "public" })
export class IdeaEvaluationEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("integer", { name: "idea_version_number" })
  public ideaVersionNumber!: number;

  @Column("uuid", { name: "evaluation_run_id", nullable: true })
  public evaluationRunId!: string | null;

  @Column("smallint", {
    name: "aggregation_sequence",
    default: () => "1",
  })
  public aggregationSequence!: number;

  @Column("enum", {
    name: "report_status",
    enum: ["COMPLETE", "PARTIAL", "INSUFFICIENT", "HEURISTIC"],
  })
  public reportStatus!: "COMPLETE" | "PARTIAL" | "INSUFFICIENT" | "HEURISTIC";

  @Column("numeric", { transformer: numeric,
    name: "overall_score",
    nullable: true,
    precision: 5,
    scale: 2,
  })
  public overallScore!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "score_low",
    nullable: true,
    precision: 5,
    scale: 2,
  })
  public scoreLow!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "score_high",
    nullable: true,
    precision: 5,
    scale: 2,
  })
  public scoreHigh!: number | null;

  @Column("numeric", { transformer: numeric, name: "agent_completion", precision: 4, scale: 3 })
  public agentCompletion!: number;

  @Column("numeric", { transformer: numeric, name: "criterion_coverage", precision: 4, scale: 3 })
  public criterionCoverage!: number;

  @Column("jsonb", { name: "missing", default: [] })
  public missing!: object;

  @Column("jsonb", { name: "conflicts", default: [] })
  public conflicts!: object;

  @Column("jsonb", { name: "calculation" })
  public calculation!: object;

  @Column("jsonb", { name: "effort_estimate", nullable: true })
  public effortEstimate!: object | null;

  @Column("jsonb", { name: "advisory_summary", default: {} })
  public advisorySummary!: object;

  @Column("boolean", { name: "reduced_scope", default: () => "false" })
  public reducedScope!: boolean;

  @Column("jsonb", { name: "recommendations", default: [] })
  public recommendations!: object;

  @Column("enum", { name: "confidence", enum: ["LOW", "MEDIUM", "HIGH"] })
  public confidence!: "LOW" | "MEDIUM" | "HIGH";

  @Column("enum", {
    name: "clarity_status",
    enum: ["CLEAR", "NEEDS_CLARIFICATION"],
  })
  public clarityStatus!: "CLEAR" | "NEEDS_CLARIFICATION";

  @Column("numeric", { transformer: numeric,
    name: "information_completeness",
    nullable: true,
    precision: 4,
    scale: 3,
  })
  public informationCompleteness!: number | null;

  @Column("jsonb", { name: "clarification_questions", default: [] })
  public clarificationQuestions!: object;

  @Column("text", { name: "summary" })
  public summary!: string;

  @Column("jsonb", { name: "strengths" })
  public strengths!: object;

  @Column("jsonb", { name: "weaknesses" })
  public weaknesses!: object;

  @Column("jsonb", { name: "risks" })
  public risks!: object;

  @Column("uuid", {
    name: "aligned_theme_ids",
    array: true,
    default: () => "'{}'[]",
  })
  public alignedThemeIds!: string[];

  @Column("jsonb", { name: "weights_snapshot" })
  public weightsSnapshot!: object;

  @Column("boolean", { name: "is_current", default: () => "true" })
  public isCurrent!: boolean;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "ai_job_id", nullable: true })
  public aiJobId!: string | null;

  @Column("enum", { name: "method", enumName: "ai_method", nullable: false })
  public method!: string;

  @Column("uuid", { name: "synthesis_agent_version_id", nullable: true })
  public synthesisAgentVersionId!: string | null;

  @Column("uuid", { name: "synthesis_model_id", nullable: true })
  public synthesisModelId!: string | null;
}
