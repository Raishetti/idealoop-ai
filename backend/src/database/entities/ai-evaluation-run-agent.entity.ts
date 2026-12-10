import { Column, Entity } from "typeorm";

@Entity("ai_evaluation_run_agents", { schema: "public" })
export class AiEvaluationRunAgentEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "run_id" })
  public runId!: string;

  @Column("uuid", { name: "agent_id" })
  public agentId!: string;

  @Column("uuid", { name: "agent_version_id" })
  public agentVersionId!: string;

  @Column("jsonb", { name: "selection_reasons" })
  public selectionReasons!: object;

  @Column("boolean", { name: "is_mandatory" })
  public isMandatory!: boolean;

  @Column("uuid", { name: "planned_model_chain", array: true })
  public plannedModelChain!: string[];

  @Column("smallint", { name: "execution_order" })
  public executionOrder!: number;

  @Column("enum", {
    name: "status",
    enum: ["PENDING", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"],
    default: () => "'PENDING'",
  })
  public status!: "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";

  @Column("boolean", { name: "used_fallback", default: () => "false" })
  public usedFallback!: boolean;

  @Column("smallint", { name: "attempt_count", default: () => "0" })
  public attemptCount!: number;

  @Column("timestamp with time zone", { name: "started_at", nullable: true })
  public startedAt!: Date | null;

  @Column("timestamp with time zone", { name: "finished_at", nullable: true })
  public finishedAt!: Date | null;

  @Column("text", { name: "last_error_code", nullable: true })
  public lastErrorCode!: string | null;


  @Column("uuid", { name: "final_model_id", nullable: true })
  public finalModelId!: string | null;
}
