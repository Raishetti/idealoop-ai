import { Column, Entity } from "typeorm";

@Entity("departments", { schema: "public" })
export class DepartmentEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "code" })
  public code!: string;

  @Column("text", { name: "name" })
  public name!: string;

  @Column("text", { name: "description", nullable: true })
  public description!: string | null;

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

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


  @Column("uuid", { name: "head_user_id", nullable: true })
  public headUserId!: string | null;
}
