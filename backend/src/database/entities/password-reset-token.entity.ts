import { Column, Entity } from "typeorm";

@Entity("password_reset_tokens", { schema: "public" })
export class PasswordResetTokenEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "token_hash" })
  public tokenHash!: string;

  @Column("timestamp with time zone", { name: "expires_at" })
  public expiresAt!: Date;

  @Column("timestamp with time zone", { name: "used_at", nullable: true })
  public usedAt!: Date | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "user_id", nullable: false })
  public userId!: string;
}
