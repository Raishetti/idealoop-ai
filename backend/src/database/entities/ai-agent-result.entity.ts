import { Column, Entity } from "typeorm";

@Entity("ai_agent_results", { schema: "public" })
export class AiAgentResultEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "run_agent_id", nullable: true })
  public runAgentId!: string | null;

  @Column("uuid", { name: "execution_id" })
  public executionId!: string;

  @Column("jsonb", { name: "criterion_assessments" })
  public criterionAssessments!: object;

  @Column("text", { name: "information_sufficiency" })
  public informationSufficiency!: string;

  @Column("text", { name: "summary" })
  public summary!: string;

  @Column("jsonb", { name: "strengths" })
  public strengths!: object;

  @Column("jsonb", { name: "concerns" })
  public concerns!: object;

  @Column("jsonb", { name: "risks" })
  public risks!: object;

  @Column("jsonb", { name: "recommendations" })
  public recommendations!: object;

  @Column("jsonb", { name: "clarification_questions" })
  public clarificationQuestions!: object;

  @Column("jsonb", { name: "effort_estimate", nullable: true })
  public effortEstimate!: object | null;

  @Column("jsonb", { name: "custom_findings", nullable: true })
  public customFindings!: object | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("enum", { name: "advisory_recommendation", enumName: "advisory_recommendation", nullable: false })
  public advisoryRecommendation!: string;
}
