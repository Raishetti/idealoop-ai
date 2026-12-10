import { Column, Entity } from "typeorm";

@Entity("role_permissions", { schema: "public" })
export class RolePermissionEntity {
  @Column("uuid", { primary: true, name: "role_id" })
  public roleId!: string;

  @Column("uuid", { primary: true, name: "permission_id" })
  public permissionId!: string;
}
