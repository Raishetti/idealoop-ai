import { Column, Entity } from "typeorm";

@Entity("idea_reviews", { schema: "public" })
export class IdeaReviewEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("integer", { name: "idea_version_number" })
  public ideaVersionNumber!: number;

  @Column("uuid", { name: "reviewer_id" })
  public reviewerId!: string;

  @Column("enum", {
    name: "stage",
    enum: ["REVIEW", "COMMITTEE"],
  })
  public stage!: "REVIEW" | "COMMITTEE";

  @Column("timestamp with time zone", {
    name: "assigned_at",
    default: () => "now()",
  })
  public assignedAt!: Date;

  @Column("timestamp with time zone", { name: "due_at" })
  public dueAt!: Date;

  @Column("jsonb", { name: "criterion_ratings", nullable: true })
  public criterionRatings!: object | null;

  @Column("text", { name: "feedback", nullable: true })
  public feedback!: string | null;

  @Column("jsonb", { name: "revision_requests", default: [] })
  public revisionRequests!: object;

  @Column("text", { name: "committee_note", nullable: true })
  public committeeNote!: string | null;

  @Column("text", { name: "decline_reason", nullable: true })
  public declineReason!: string | null;

  @Column("timestamp with time zone", { name: "submitted_at", nullable: true })
  public submittedAt!: Date | null;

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


  @Column("enum", { name: "status", enumName: "review_status", nullable: false })
  public status!: string;

  @Column("uuid", { name: "assigned_by", nullable: true })
  public assignedBy!: string | null;

  @Column("enum", { name: "recommendation", enumName: "recommendation", nullable: true })
  public recommendation!: string | null;

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;
}
