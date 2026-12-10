import { Column, Entity } from "typeorm";

@Entity("ai_agent_evaluation_criteria", { schema: "public" })
export class AiAgentEvaluationCriterionEntity {
  @Column("uuid", { primary: true, name: "agent_version_id" })
  public agentVersionId!: string;

  @Column("text", { primary: true, name: "criterion_code" })
  public criterionCode!: string;

  @Column("enum", { name: "role", enum: ["PRIMARY", "SUPPORTING"] })
  public role!: "PRIMARY" | "SUPPORTING";
}
