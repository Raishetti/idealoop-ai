import { Column, Entity } from "typeorm";

@Entity("idea_suggestions", { schema: "public" })
export class IdeaSuggestionEntity {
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

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "body" })
  public body!: string;

  @Column("jsonb", { name: "details", nullable: true })
  public details!: object | null;

  @Column("enum", { name: "priority", enum: ["HIGH", "MEDIUM", "LOW"] })
  public priority!: "HIGH" | "MEDIUM" | "LOW";

  @Column("enum", {
    name: "status",
    enum: ["PROPOSED", "ACCEPTED", "DISMISSED", "APPLIED"],
    default: () => "'PROPOSED'",
  })
  public status!: "PROPOSED" | "ACCEPTED" | "DISMISSED" | "APPLIED";

  @Column("timestamp with time zone", { name: "responded_at", nullable: true })
  public respondedAt!: Date | null;

  @Column("integer", { name: "applied_in_version", nullable: true })
  public appliedInVersion!: number | null;

  @Column("text", {
    name: "source_agent_slugs",
    array: true,
    default: () => "'{}'[]",
  })
  public sourceAgentSlugs!: string[];

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "ai_job_id", nullable: true })
  public aiJobId!: string | null;

  @Column("enum", { name: "category", enumName: "suggestion_category", nullable: false })
  public category!: string;

  @Column("uuid", { name: "responded_by", nullable: true })
  public respondedBy!: string | null;

  @Column("enum", { name: "method", enumName: "ai_method", nullable: false })
  public method!: string;

  @Column("uuid", { name: "agent_version_id", nullable: true })
  public agentVersionId!: string | null;

  @Column("uuid", { name: "model_id", nullable: true })
  public modelId!: string | null;
}
