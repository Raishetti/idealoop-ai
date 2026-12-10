import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("implementation_projects", { schema: "public" })
export class ImplementationProjectEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("uuid", { name: "owner_id" })
  public ownerId!: string;

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "objective", nullable: true })
  public objective!: string | null;

  @Column("enum", {
    name: "status",
    enum: ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"],
    default: () => "'PLANNED'",
  })
  public status!: "PLANNED" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";

  @Column("enum", {
    name: "health",
    enum: ["ON_TRACK", "AT_RISK", "OFF_TRACK"],
    default: () => "'ON_TRACK'",
  })
  public health!: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";

  @Column("date", { name: "start_date", nullable: true })
  public startDate!: string | null;

  @Column("date", { name: "target_end_date", nullable: true })
  public targetEndDate!: string | null;

  @Column("date", { name: "actual_end_date", nullable: true })
  public actualEndDate!: string | null;

  @Column("numeric", { transformer: numeric,
    name: "budget_planned",
    nullable: true,
    precision: 14,
    scale: 2,
  })
  public budgetPlanned!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "budget_actual",
    nullable: true,
    precision: 14,
    scale: 2,
  })
  public budgetActual!: number | null;

  @Column("numeric", { transformer: numeric,
    name: "progress_pct",
    precision: 5,
    scale: 2,
    default: () => "0",
  })
  public progressPct!: number;

  @Column("text", { name: "cancel_reason", nullable: true })
  public cancelReason!: string | null;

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


  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;
}
