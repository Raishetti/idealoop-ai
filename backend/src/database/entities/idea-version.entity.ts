import { Column, Entity } from "typeorm";

@Entity("idea_versions", { schema: "public" })
export class IdeaVersionEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("integer", { name: "version_number" })
  public versionNumber!: number;

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "description" })
  public description!: string;

  @Column("text", { name: "problem_statement", nullable: true })
  public problemStatement!: string | null;

  @Column("text", { name: "proposed_solution", nullable: true })
  public proposedSolution!: string | null;

  @Column("text", { name: "expected_impact", nullable: true })
  public expectedImpact!: string | null;

  @Column("text", { name: "target_users", nullable: true })
  public targetUsers!: string | null;

  @Column("text", { name: "change_summary", nullable: true })
  public changeSummary!: string | null;

  @Column("uuid", {
    name: "applied_suggestion_ids",
    array: true,
    default: () => "'{}'[]",
  })
  public appliedSuggestionIds!: string[];

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "created_by", nullable: false })
  public createdBy!: string;
}
