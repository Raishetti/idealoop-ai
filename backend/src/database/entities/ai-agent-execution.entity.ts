import { Column, Entity } from "typeorm";

@Entity("ai_agent_executions", { schema: "public" })
export class AiAgentExecutionEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("enum", { name: "purpose", enum: ["EVALUATION", "TEST"] })
  public purpose!: "EVALUATION" | "TEST";

  @Column("uuid", { name: "run_agent_id", nullable: true })
  public runAgentId!: string | null;

  @Column("uuid", { name: "agent_version_id" })
  public agentVersionId!: string;

  @Column("uuid", { name: "model_id", nullable: true })
  public modelId!: string | null;

  @Column("smallint", { name: "attempt_number" })
  public attemptNumber!: number;

  @Column("jsonb", { name: "validation_errors", nullable: true })
  public validationErrors!: object | null;

  @Column("boolean", { name: "repair_attempted", default: () => "false" })
  public repairAttempted!: boolean;

  @Column("text", { name: "error_code", nullable: true })
  public errorCode!: string | null;

  @Column("text", { name: "error_message", nullable: true })
  public errorMessage!: string | null;

  @Column("jsonb", { name: "raw_output", nullable: true })
  public rawOutput!: object | null;

  @Column("jsonb", { name: "test_input", nullable: true })
  public testInput!: object | null;

  @Column("integer", { name: "latency_ms", nullable: true })
  public latencyMs!: number | null;

  @Column("timestamp with time zone", {
    name: "started_at",
    default: () => "now()",
  })
  public startedAt!: Date;

  @Column("timestamp with time zone", { name: "finished_at", nullable: true })
  public finishedAt!: Date | null;


  @Column("uuid", { name: "triggered_by", nullable: true })
  public triggeredBy!: string | null;

  @Column("enum", { name: "outcome", enumName: "execution_outcome", nullable: true })
  public outcome!: string | null;
}
