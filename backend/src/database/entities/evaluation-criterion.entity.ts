import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("evaluation_criteria", { schema: "public" })
export class EvaluationCriterionEntity {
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

  @Column("jsonb", { name: "rubric" })
  public rubric!: object;

  @Column("numeric", { transformer: numeric, name: "weight", precision: 5, scale: 2 })
  public weight!: number;

  @Column("boolean", { name: "is_active", default: () => "true" })
  public isActive!: boolean;

  @Column("boolean", { name: "higher_is_better", default: () => "true" })
  public higherIsBetter!: boolean;

  @Column("smallint", { name: "display_order" })
  public displayOrder!: number;

  @Column("timestamp with time zone", {
    name: "updated_at",
    default: () => "now()",
  })
  public updatedAt!: Date;


  @Column("uuid", { name: "coverage_agent_id", nullable: true })
  public coverageAgentId!: string | null;

  @Column("uuid", { name: "updated_by", nullable: true })
  public updatedBy!: string | null;
}
