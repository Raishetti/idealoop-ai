import { Column, Entity } from "typeorm";

@Entity("refresh_tokens", { schema: "public" })
export class RefreshTokenEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "token_hash" })
  public tokenHash!: string;

  @Column("uuid", { name: "family_id" })
  public familyId!: string;

  @Column("timestamp with time zone", { name: "expires_at" })
  public expiresAt!: Date;

  @Column("timestamp with time zone", { name: "revoked_at", nullable: true })
  public revokedAt!: Date | null;

  @Column("text", { name: "user_agent", nullable: true })
  public userAgent!: string | null;

  @Column("text", { name: "ip", nullable: true })
  public ip!: string | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "user_id", nullable: false })
  public userId!: string;

  @Column("uuid", { name: "replaced_by_id", nullable: true })
  public replacedById!: string | null;
}
