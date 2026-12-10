import { Column, Entity } from "typeorm";

@Entity("ai_agent_categories", { schema: "public" })
export class AiAgentCategoryEntity {
  @Column("uuid", { primary: true, name: "category_id" })
  public categoryId!: string;

  @Column("uuid", { primary: true, name: "agent_id" })
  public agentId!: string;

  @Column("enum", { name: "role", enum: ["MANDATORY", "DEFAULT", "OPTIONAL"] })
  public role!: "MANDATORY" | "DEFAULT" | "OPTIONAL";

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "created_by", nullable: true })
  public createdBy!: string | null;
}
