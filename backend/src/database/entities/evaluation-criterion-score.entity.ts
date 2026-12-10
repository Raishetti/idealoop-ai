import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("evaluation_criterion_scores", { schema: "public" })
export class EvaluationCriterionScoreEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "evaluation_id" })
  public evaluationId!: string;

  @Column("text", { name: "criterion_code" })
  public criterionCode!: string;

  @Column("boolean", { name: "is_covered" })
  public isCovered!: boolean;

  @Column("numeric", { transformer: numeric, name: "rating", nullable: true, precision: 2, scale: 1 })
  public rating!: number | null;

  @Column("numeric", { transformer: numeric, name: "score", nullable: true, precision: 5, scale: 2 })
  public score!: number | null;

  @Column("numeric", { transformer: numeric, name: "weight", precision: 5, scale: 2 })
  public weight!: number;

  @Column("text", { name: "rationale" })
  public rationale!: string;

  @Column("jsonb", { name: "evidence", default: [] })
  public evidence!: object;

  @Column("jsonb", { name: "assumptions", default: [] })
  public assumptions!: object;

  @Column("smallint", { name: "contributor_count" })
  public contributorCount!: number;

  @Column("numeric", { transformer: numeric, name: "spread", nullable: true, precision: 2, scale: 1 })
  public spread!: number | null;

  @Column("boolean", { name: "has_conflict", default: () => "false" })
  public hasConflict!: boolean;

  @Column("boolean", { name: "specialist_covered" })
  public specialistCovered!: boolean;
}
