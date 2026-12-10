import { Column, Entity } from "typeorm";

@Entity("idea_approvals", { schema: "public" })
export class IdeaApprovalEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("integer", { name: "idea_version_number" })
  public ideaVersionNumber!: number;

  @Column("enum", {
    name: "decision",
    enum: ["APPROVED", "REJECTED", "PARKED", "NEEDS_REVISION"],
  })
  public decision!: "APPROVED" | "REJECTED" | "PARKED" | "NEEDS_REVISION";

  @Column("text", { name: "rationale" })
  public rationale!: string;

  @Column("text", { name: "conditions", nullable: true })
  public conditions!: string | null;

  @Column("jsonb", { name: "vote_summary", nullable: true })
  public voteSummary!: object | null;

  @Column("date", { name: "revisit_on", nullable: true })
  public revisitOn!: string | null;

  @Column("timestamp with time zone", {
    name: "decided_at",
    default: () => "now()",
  })
  public decidedAt!: Date;


  @Column("uuid", { name: "idea_id", nullable: false })
  public ideaId!: string;

  @Column("uuid", { name: "implementation_owner_id", nullable: true })
  public implementationOwnerId!: string | null;

  @Column("uuid", { name: "decided_by", nullable: false })
  public decidedBy!: string;

  @Column("boolean", { name: "is_demo_data", default: () => "false" })
  public isDemoData!: boolean;
}
