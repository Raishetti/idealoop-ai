import { Column, Entity } from "typeorm";

@Entity("ai_models", { schema: "public" })
export class AiModelEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "provider_id" })
  public providerId!: string;

  @Column("text", { name: "model_key" })
  public modelKey!: string;

  @Column("text", { name: "display_name" })
  public displayName!: string;

  @Column("text", { name: "tier", nullable: true })
  public tier!: string | null;

  @Column("jsonb", { name: "capabilities" })
  public capabilities!: object;

  @Column("jsonb", { name: "default_params", default: {} })
  public defaultParams!: object;

  @Column("jsonb", { name: "pricing", nullable: true })
  public pricing!: object | null;

  @Column("enum", {
    name: "status",
    enum: ["ENABLED", "DISABLED"],
    default: () => "'ENABLED'",
  })
  public status!: "ENABLED" | "DISABLED";

  @Column("enum", {
    name: "availability",
    enum: ["UP", "DEGRADED", "DOWN", "UNKNOWN"],
    default: () => "'UNKNOWN'",
  })
  public availability!: "UP" | "DEGRADED" | "DOWN" | "UNKNOWN";

  @Column("timestamp with time zone", {
    name: "last_checked_at",
    nullable: true,
  })
  public lastCheckedAt!: Date | null;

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
