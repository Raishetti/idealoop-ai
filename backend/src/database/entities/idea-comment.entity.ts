import { Column, Entity } from "typeorm";

@Entity("idea_comments", { schema: "public" })
export class IdeaCommentEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("text", { name: "body" })
  public body!: string;

  @Column("enum", {
    name: "visibility",
    enum: ["PUBLIC", "REVIEWERS_ONLY"],
    default: () => "'PUBLIC'",
  })
  public visibility!: "PUBLIC" | "REVIEWERS_ONLY";

  @Column("uuid", { name: "mentions", array: true, default: () => "'{}'[]" })
  public mentions!: string[];

  @Column("boolean", { name: "is_edited", default: () => "false" })
  public isEdited!: boolean;

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;

  @Column("timestamp with time zone", { name: "deleted_at", nullable: true })
  public deletedAt!: Date | null;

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


  @Column("uuid", { name: "parent_id", nullable: true })
  public parentId!: string | null;

  @Column("uuid", { name: "author_id", nullable: true })
  public authorId!: string | null;

  @Column("enum", { name: "comment_type", enumName: "comment_type", nullable: false })
  public commentType!: string;
}
