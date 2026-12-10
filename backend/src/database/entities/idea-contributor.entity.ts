import { Column, Entity } from "typeorm";

@Entity("idea_contributors", { schema: "public" })
export class IdeaContributorEntity {
  @Column("uuid", { primary: true, name: "idea_id" })
  public ideaId!: string;

  @Column("uuid", { primary: true, name: "user_id" })
  public userId!: string;

  @Column("enum", {
    primary: true,
    name: "contribution_type",
    enum: ["SUBMITTER", "CO_AUTHOR", "MERGED_FROM"],
  })
  public contributionType!: "SUBMITTER" | "CO_AUTHOR" | "MERGED_FROM";

  @Column("timestamp with time zone", {
    name: "added_at",
    default: () => "now()",
  })
  public addedAt!: Date;


  @Column("uuid", { name: "source_idea_id", nullable: true })
  public sourceIdeaId!: string | null;
}
