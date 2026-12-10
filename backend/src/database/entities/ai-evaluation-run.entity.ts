import { Column, Entity } from "typeorm";

@Entity("ai_evaluation_runs", { schema: "public" })
export class AiEvaluationRunEntity {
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

  @Column("enum", { name: "mode", enum: ["AUTOMATIC", "HYBRID", "MANUAL"] })
  public mode!: "AUTOMATIC" | "HYBRID" | "MANUAL";

  @Column("text", { name: "mode_upgraded_reason", nullable: true })
  public modeUpgradedReason!: string | null;

  @Column("enum", {
    name: "classification_status",
    enum: ["CONFIDENT", "UNCERTAIN", "MANUAL"],
  })
  public classificationStatus!: "CONFIDENT" | "UNCERTAIN" | "MANUAL";

  @Column("jsonb", { name: "excluded_agents", default: [] })
  public excludedAgents!: object;

  @Column("boolean", {
    name: "coverage_gaps_acknowledged",
    default: () => "false",
  })
  public coverageGapsAcknowledged!: boolean;

  @Column("text", { name: "override_reason", nullable: true })
  public overrideReason!: string | null;

  @Column("jsonb", { name: "estimate", nullable: true })
  public estimate!: object | null;

  @Column("timestamp with time zone", { name: "autostart_at", nullable: true })
  public autostartAt!: Date | null;

  @Column("timestamp with time zone", { name: "started_at", nullable: true })
  public startedAt!: Date | null;

  @Column("timestamp with time zone", { name: "finished_at", nullable: true })
  public finishedAt!: Date | null;

  @Column("text", { name: "error_code", nullable: true })
  public errorCode!: string | null;

  @Column("text", { name: "error_message", nullable: true })
  public errorMessage!: string | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;

  @Column("timestamp with time zone", {
    name: "updated_at",
    default: () => "now()",
  })
  public updatedAt!: Date;


  @Column("uuid", { name: "ai_job_id", nullable: true })
  public aiJobId!: string | null;

  @Column("enum", { name: "trigger", enumName: "run_trigger", nullable: false })
  public trigger!: string;

  @Column("enum", { name: "status", enumName: "evaluation_run_status", nullable: false })
  public status!: string;

  @Column("enum", { name: "rerun_reason_code", enumName: "rerun_reason_code", nullable: true })
  public rerunReasonCode!: string | null;

  @Column("uuid", { name: "requested_by", nullable: true })
  public requestedBy!: string | null;

  @Column("uuid", { name: "started_by", nullable: true })
  public startedBy!: string | null;
}
