import { Column, Entity } from "typeorm";

@Entity("users", { schema: "public" })
export class UserEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("citext", { name: "email" })
  public email!: string;

  @Column("text", { name: "password_hash" })
  public passwordHash!: string;

  @Column("text", { name: "full_name" })
  public fullName!: string;

  @Column("text", { name: "job_title", nullable: true })
  public jobTitle!: string | null;

  @Column("text", { name: "avatar_url", nullable: true })
  public avatarUrl!: string | null;

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

  @Column("timestamp with time zone", { name: "last_login_at", nullable: true })
  public lastLoginAt!: Date | null;

  @Column("integer", { name: "failed_login_count", default: () => "0" })
  public failedLoginCount!: number;

  @Column("timestamp with time zone", { name: "locked_until", nullable: true })
  public lockedUntil!: Date | null;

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


  @Column("uuid", { name: "department_id", nullable: false })
  public departmentId!: string;
}
