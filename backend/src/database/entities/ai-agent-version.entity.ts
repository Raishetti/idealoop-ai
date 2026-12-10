import { Column, Entity } from "typeorm";

@Entity("ai_agent_versions", { schema: "public" })
export class AiAgentVersionEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "agent_id" })
  public agentId!: string;

  @Column("integer", { name: "version_number" })
  public versionNumber!: number;

  @Column("enum", {
    name: "status",
    enum: ["DRAFT", "PUBLISHED", "SUPERSEDED"],
    default: () => "'DRAFT'",
  })
  public status!: "DRAFT" | "PUBLISHED" | "SUPERSEDED";

  @Column("text", { name: "responsibilities" })
  public responsibilities!: string;

  @Column("text", { name: "system_instructions" })
  public systemInstructions!: string;

  @Column("text", { name: "context_sources", array: true })
  public contextSources!: string[];

  @Column("text", { name: "output_schema_key" })
  public outputSchemaKey!: string;

  @Column("jsonb", { name: "custom_findings_fields", default: [] })
  public customFindingsFields!: object;

  @Column("uuid", {
    name: "fallback_model_ids",
    array: true,
    default: () => "'{}'[]",
  })
  public fallbackModelIds!: string[];

  @Column("jsonb", { name: "model_params", default: {} })
  public modelParams!: object;

  @Column("integer", { name: "timeout_ms" })
  public timeoutMs!: number;

  @Column("smallint", { name: "max_retries" })
  public maxRetries!: number;

  @Column("text", { name: "change_note", nullable: true })
  public changeNote!: string | null;

  @Column("text", { name: "config_hash" })
  public configHash!: string;

  @Column("timestamp with time zone", { name: "published_at", nullable: true })
  public publishedAt!: Date | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "primary_model_id", nullable: false })
  public primaryModelId!: string;

  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;

  @Column("uuid", { name: "published_by", nullable: true })
  public publishedBy!: string | null;
}
