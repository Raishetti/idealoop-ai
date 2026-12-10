import { Column, Entity } from "typeorm";

@Entity("strategic_themes", { schema: "public" })
export class StrategicThemeEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("text", { name: "name" })
  public name!: string;

  @Column("text", { name: "description" })
  public description!: string;

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

  @Column("smallint", { name: "display_order", default: () => "0" })
  public displayOrder!: number;
}
