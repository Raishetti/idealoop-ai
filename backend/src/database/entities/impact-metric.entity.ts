import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("impact_metrics", { schema: "public" })
export class ImpactMetricEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "name" })
  public name!: string;

  @Column("text", { name: "unit" })
  public unit!: string;

  @Column("enum", { name: "direction", enum: ["INCREASE", "DECREASE"] })
  public direction!: "INCREASE" | "DECREASE";

  @Column("enum", { name: "aggregation", enum: ["SUM", "LATEST"] })
  public aggregation!: "SUM" | "LATEST";

  @Column("numeric", { transformer: numeric, name: "baseline_value", nullable: true })
  public baselineValue!: number | null;

  @Column("numeric", { transformer: numeric, name: "planned_value" })
  public plannedValue!: number;

  @Column("date", { name: "target_date", nullable: true })
  public targetDate!: string | null;

  @Column("text", { name: "measurement_method" })
  public measurementMethod!: string;

  @Column("enum", {
    name: "source",
    enum: ["MANUAL", "AI_SUGGESTED_ACCEPTED"],
    default: () => "'MANUAL'",
  })
  public source!: "MANUAL" | "AI_SUGGESTED_ACCEPTED";

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;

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


  @Column("uuid", { name: "project_id", nullable: false })
  public projectId!: string;

  @Column("enum", { name: "metric_type", enumName: "metric_type", nullable: false })
  public metricType!: string;

  @Column("uuid", { name: "source_suggestion_id", nullable: true })
  public sourceSuggestionId!: string | null;

  @Column("uuid", { name: "created_by", nullable: false })
  public createdBy!: string;
}
