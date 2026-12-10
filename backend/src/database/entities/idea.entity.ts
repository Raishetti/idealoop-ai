import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("ideas", { schema: "public" })
export class IdeaEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "reference_code" })
  public referenceCode!: string;

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "description", default: () => "''" })
  public description!: string;

  @Column("text", { name: "problem_statement", nullable: true })
  public problemStatement!: string | null;

  @Column("text", { name: "proposed_solution", nullable: true })
  public proposedSolution!: string | null;

  @Column("text", { name: "expected_impact", nullable: true })
  public expectedImpact!: string | null;

  @Column("text", { name: "target_users", nullable: true })
  public targetUsers!: string | null;

  @Column("text", { name: "estimated_effort", nullable: true })
  public estimatedEffort!: string | null;

  @Column("uuid", { name: "department_id" })
  public departmentId!: string;

  @Column("uuid", { name: "submitter_id" })
  public submitterId!: string;

  @Column("enum", {
    name: "source",
    enum: ["USER", "SAMPLE_DATASET"],
    default: () => "'USER'",
  })
  public source!: "USER" | "SAMPLE_DATASET";

  @Column("integer", { name: "current_version", default: () => "0" })
  public currentVersion!: number;

  @Column("integer", { name: "revision_count", default: () => "0" })
  public revisionCount!: number;

  @Column("numeric", { transformer: numeric,
    name: "latest_overall_score",
    nullable: true,
    precision: 5,
    scale: 2,
  })
  public latestOverallScore!: number | null;

  @Column("boolean", { name: "needs_clarification", default: () => "false" })
  public needsClarification!: boolean;

  @Column("uuid", {
    name: "suggested_category_ids",
    array: true,
    default: () => "'{}'[]",
  })
  public suggestedCategoryIds!: string[];

  @Column("integer", { name: "row_version", default: () => "0" })
  public rowVersion!: number;

  @Column("timestamp with time zone", { name: "submitted_at", nullable: true })
  public submittedAt!: Date | null;

  @Column("timestamp with time zone", { name: "decided_at", nullable: true })
  public decidedAt!: Date | null;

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


  @Column("enum", { name: "status", enumName: "idea_status", nullable: false })
  public status!: string;

  @Column("uuid", { name: "merged_into_id", nullable: true })
  public mergedIntoId!: string | null;
}
