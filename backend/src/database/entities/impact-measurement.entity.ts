import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("impact_measurements", { schema: "public" })
export class ImpactMeasurementEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "metric_id" })
  public metricId!: string;

  @Column("date", { name: "measured_on" })
  public measuredOn!: string;

  @Column("numeric", { transformer: numeric, name: "actual_value" })
  public actualValue!: number;

  @Column("text", { name: "notes", nullable: true })
  public notes!: string | null;

  @Column("text", { name: "evidence_url", nullable: true })
  public evidenceUrl!: string | null;

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "recorded_by", nullable: false })
  public recordedBy!: string;
}
