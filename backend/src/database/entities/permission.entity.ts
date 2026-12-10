import { Column, Entity } from "typeorm";

@Entity("permissions", { schema: "public" })
export class PermissionEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "code" })
  public code!: string;

  @Column("text", { name: "module" })
  public module!: string;

  @Column("text", { name: "description", nullable: true })
  public description!: string | null;
}
