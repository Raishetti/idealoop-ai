import { Column, Entity } from "typeorm";

@Entity("idea_embeddings", { schema: "public" })
export class IdeaEmbeddingEntity {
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

  @Column("text", { name: "provider" })
  public provider!: string;

  @Column("text", { name: "model" })
  public model!: string;

  @Column("smallint", { name: "dimensions" })
  public dimensions!: number;

  @Column("text", { name: "content_hash" })
  public contentHash!: string;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;
}
