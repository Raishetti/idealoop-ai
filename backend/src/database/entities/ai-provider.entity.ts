import { Column, Entity } from "typeorm";

@Entity("ai_providers", { schema: "public" })
export class AiProviderEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "key" })
  public key!: string;

  @Column("text", { name: "display_name" })
  public displayName!: string;

  @Column("enum", {
    name: "adapter_type",
    enum: ["ANTHROPIC", "OPENAI_COMPATIBLE", "GEMINI", "GROK", "OPENROUTER", "FAKE"],
  })
  public adapterType!: "ANTHROPIC" | "OPENAI_COMPATIBLE" | "GEMINI" | "GROK" | "OPENROUTER" | "FAKE";

  @Column("text", { name: "base_url", nullable: true })
  public baseUrl!: string | null;

  @Column("enum", {
    name: "credential_source",
    enum: ["ENV", "ENCRYPTED_DB"],
    default: () => "'ENV'",
  })
  public credentialSource!: "ENV" | "ENCRYPTED_DB";

  @Column("text", { name: "credential_env_var", nullable: true })
  public credentialEnvVar!: string | null;

  @Column("bytea", { name: "credential_ciphertext", nullable: true })
  public credentialCiphertext!: Buffer | null;

  @Column("bytea", { name: "credential_iv", nullable: true })
  public credentialIv!: Buffer | null;

  @Column("bytea", { name: "credential_tag", nullable: true })
  public credentialTag!: Buffer | null;

  @Column("timestamp with time zone", {
    name: "credential_updated_at",
    nullable: true,
  })
  public credentialUpdatedAt!: Date | null;

  @Column("integer", { name: "rate_limit_rpm", nullable: true })
  public rateLimitRpm!: number | null;

  @Column("boolean", { name: "is_enabled", default: () => "true" })
  public isEnabled!: boolean;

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


  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;

  @Column("uuid", { name: "updated_by", nullable: true })
  public updatedBy!: string | null;
}
