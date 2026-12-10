import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("idea_category_assignments", { schema: "public" })
export class IdeaCategoryAssignmentEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("uuid", { name: "category_id" })
  public categoryId!: string;

  @Column("integer", { name: "idea_version_number" })
  public ideaVersionNumber!: number;

  @Column("enum", { name: "source", enum: ["AI", "MANUAL"] })
  public source!: "AI" | "MANUAL";

  @Column("boolean", { name: "is_primary", default: () => "false" })
  public isPrimary!: boolean;

  @Column("numeric", { transformer: numeric,
    name: "confidence",
    nullable: true,
    precision: 4,
    scale: 3,
  })
  public confidence!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "signal_score",
    nullable: true,
    precision: 4,
    scale: 3,
  })
  public signalScore!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "llm_confidence",
    nullable: true,
    precision: 4,
    scale: 3,
  })
  public llmConfidence!: number | null;

  @Column("text", { name: "rationale" })
  public rationale!: string;

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

  @Column("timestamp with time zone", {
    name: "deactivated_at",
    nullable: true,
  })
  public deactivatedAt!: Date | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("enum", { name: "method", enumName: "ai_method", nullable: true })
  public method!: string | null;

  @Column("uuid", { name: "evaluation_run_id", nullable: true })
  public evaluationRunId!: string | null;

  @Column("uuid", { name: "agent_version_id", nullable: true })
  public agentVersionId!: string | null;

  @Column("uuid", { name: "model_id", nullable: true })
  public modelId!: string | null;

  @Column("uuid", { name: "assigned_by", nullable: true })
  public assignedBy!: string | null;

  @Column("uuid", { name: "deactivated_by", nullable: true })
  public deactivatedBy!: string | null;
}
