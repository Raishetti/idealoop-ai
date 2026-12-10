import { Column, Entity } from "typeorm";

@Entity("idea_categories", { schema: "public" })
export class IdeaCategoryEntity {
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

  @Column("text", { name: "description" })
  public description!: string;

  @Column("text", { name: "keywords", array: true, default: () => "'{}'[]" })
  public keywords!: string[];

  @Column("jsonb", { name: "department_priors", default: {} })
  public departmentPriors!: object;

  @Column("uuid", {
    name: "default_for_department_ids",
    array: true,
    default: () => "'{}'[]",
  })
  public defaultForDepartmentIds!: string[];

  @Column("enum", {
    name: "selection_mode",
    enum: ["AUTOMATIC", "HYBRID", "MANUAL"],
    default: () => "'AUTOMATIC'",
  })
  public selectionMode!: "AUTOMATIC" | "HYBRID" | "MANUAL";

  @Column("text", {
    name: "mandatory_criteria",
    array: true,
    default: () => "'{}'[]",
  })
  public mandatoryCriteria!: string[];

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

  @Column("smallint", { name: "display_order", default: () => "0" })
  public displayOrder!: number;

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


  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;

  @Column("uuid", { name: "updated_by", nullable: true })
  public updatedBy!: string | null;
}
