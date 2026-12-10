import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("implementation_updates", { schema: "public" })
export class ImplementationUpdateEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "body" })
  public body!: string;

  @Column("enum", {
    name: "health_snapshot",
    nullable: true,
    enum: ["ON_TRACK", "AT_RISK", "OFF_TRACK"],
  })
  public healthSnapshot!: "ON_TRACK" | "AT_RISK" | "OFF_TRACK" | null;

  @Column("numeric", { transformer: numeric,
    name: "progress_snapshot",
    nullable: true,
    precision: 5,
    scale: 2,
  })
  public progressSnapshot!: number | null;

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "project_id", nullable: false })
  public projectId!: string;

  @Column("uuid", { name: "author_id", nullable: false })
  public authorId!: string;

  @Column("enum", { name: "update_type", enumName: "update_type", nullable: false })
  public updateType!: string;
}
