import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("idea_similarities", { schema: "public" })
export class IdeaSimilarityEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_a_id" })
  public ideaAId!: string;

  @Column("uuid", { name: "idea_b_id" })
  public ideaBId!: string;

  @Column("numeric", { transformer: numeric, name: "cosine_similarity", precision: 5, scale: 4 })
  public cosineSimilarity!: number;

  @Column("numeric", { transformer: numeric,
    name: "lexical_overlap",
    nullable: true,
    precision: 5,
    scale: 4,
  })
  public lexicalOverlap!: number | null;

  @Column("enum", {
    name: "relationship",
    enum: ["POTENTIAL_DUPLICATE", "RELATED"],
  })
  public relationship!: "POTENTIAL_DUPLICATE" | "RELATED";

  @Column("text", { name: "verdict", nullable: true })
  public verdict!: string | null;

  @Column("text", { name: "overlap_summary" })
  public overlapSummary!: string;

  @Column("jsonb", { name: "shared_concepts" })
  public sharedConcepts!: object;

  @Column("jsonb", { name: "differences" })
  public differences!: object;

  @Column("enum", {
    name: "recommended_action",
    enum: ["MERGE", "LINK", "KEEP_SEPARATE"],
  })
  public recommendedAction!: "MERGE" | "LINK" | "KEEP_SEPARATE";

  @Column("text", { name: "recommendation_rationale" })
  public recommendationRationale!: string;

  @Column("enum", {
    name: "status",
    enum: ["OPEN", "LINKED", "MERGED", "DISMISSED"],
    default: () => "'OPEN'",
  })
  public status!: "OPEN" | "LINKED" | "MERGED" | "DISMISSED";

  @Column("timestamp with time zone", { name: "resolved_at", nullable: true })
  public resolvedAt!: Date | null;

  @Column("text", { name: "resolution_note", nullable: true })
  public resolutionNote!: string | null;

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


  @Column("enum", { name: "method", enumName: "ai_method", nullable: false })
  public method!: string;

  @Column("uuid", { name: "agent_version_id", nullable: true })
  public agentVersionId!: string | null;

  @Column("uuid", { name: "model_id", nullable: true })
  public modelId!: string | null;

  @Column("uuid", { name: "resolved_by", nullable: true })
  public resolvedBy!: string | null;
}
