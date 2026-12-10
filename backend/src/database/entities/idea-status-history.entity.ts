import { Column, Entity } from "typeorm";

@Entity("idea_status_history", { schema: "public" })
export class IdeaStatusHistoryEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("text", { name: "reason", nullable: true })
  public reason!: string | null;

  @Column("jsonb", { name: "metadata", default: {} })
  public metadata!: object;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("enum", { name: "from_status", enumName: "idea_status", nullable: true })
  public fromStatus!: string | null;

  @Column("enum", { name: "to_status", enumName: "idea_status", nullable: false })
  public toStatus!: string;

  @Column("uuid", { name: "changed_by", nullable: true })
  public changedBy!: string | null;
}
