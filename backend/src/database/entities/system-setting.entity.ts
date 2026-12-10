import { Column, Entity } from "typeorm";

@Entity("system_settings", { schema: "public" })
export class SystemSettingEntity {
  @Column("text", { primary: true, name: "key" })
  public key!: string;

  @Column("jsonb", { name: "value" })
  public value!: object;

  @Column("text", { name: "description", nullable: true })
  public description!: string | null;

  @Column("timestamp with time zone", {
    name: "updated_at",
    default: () => "now()",
  })
  public updatedAt!: Date;


  @Column("uuid", { name: "updated_by", nullable: true })
  public updatedBy!: string | null;
}
