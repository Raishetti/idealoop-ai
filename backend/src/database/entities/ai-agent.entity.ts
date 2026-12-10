import { Column, Entity } from "typeorm";

@Entity("ai_agents", { schema: "public" })
export class AiAgentEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "slug" })
  public slug!: string;

  @Column("text", { name: "name" })
  public name!: string;

  @Column("text", { name: "description", nullable: true })
  public description!: string | null;

  @Column("enum", { name: "kind", enum: ["EVALUATOR", "SYSTEM"] })
  public kind!: "EVALUATOR" | "SYSTEM";

  @Column("enum", {
    name: "status",
    enum: ["DRAFT", "ACTIVE", "INACTIVE", "ARCHIVED"],
    default: () => "'DRAFT'",
  })
  public status!: "DRAFT" | "ACTIVE" | "INACTIVE" | "ARCHIVED";

  @Column("boolean", { name: "is_baseline", default: () => "false" })
  public isBaseline!: boolean;

  @Column("smallint", { name: "priority", default: () => "50" })
  public priority!: number;

  @Column("timestamp with time zone", { name: "archived_at", nullable: true })
  public archivedAt!: Date | null;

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


  @Column("uuid", { name: "current_version_id", nullable: true })
  public currentVersionId!: string | null;

  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;

  @Column("uuid", { name: "updated_by", nullable: true })
  public updatedBy!: string | null;
}
