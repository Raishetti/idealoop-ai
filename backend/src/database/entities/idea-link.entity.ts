import { Column, Entity } from "typeorm";

@Entity("idea_links", { schema: "public" })
export class IdeaLinkEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "source_idea_id" })
  public sourceIdeaId!: string;

  @Column("uuid", { name: "target_idea_id" })
  public targetIdeaId!: string;

  @Column("enum", {
    name: "link_type",
    enum: ["RELATED", "DEPENDS_ON", "DUPLICATE_OF", "MERGED_INTO"],
  })
  public linkType!: "RELATED" | "DEPENDS_ON" | "DUPLICATE_OF" | "MERGED_INTO";

  @Column("text", { name: "note", nullable: true })
  public note!: string | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "similarity_id", nullable: true })
  public similarityId!: string | null;

  @Column("uuid", { name: "created_by", nullable: false })
  public createdBy!: string;
}
