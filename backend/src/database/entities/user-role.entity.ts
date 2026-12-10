import { Column, Entity } from "typeorm";

@Entity("user_roles", { schema: "public" })
export class UserRoleEntity {
  @Column("uuid", { primary: true, name: "user_id" })
  public userId!: string;

  @Column("uuid", { primary: true, name: "role_id" })
  public roleId!: string;

  @Column("timestamp with time zone", {
    name: "assigned_at",
    default: () => "now()",
  })
  public assignedAt!: Date;


  @Column("uuid", { name: "assigned_by", nullable: true })
  public assignedBy!: string | null;
}
