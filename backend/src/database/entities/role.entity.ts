import { Column, Entity } from "typeorm";

@Entity("roles", { schema: "public" })
export class RoleEntity {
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

  @Column("boolean", { name: "is_system", default: () => "true" })
  public isSystem!: boolean;
}
