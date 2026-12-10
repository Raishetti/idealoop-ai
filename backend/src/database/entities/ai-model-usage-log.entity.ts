import { Column, Entity } from "typeorm";
import { numeric } from "./transformers";

@Entity("ai_model_usage_logs", { schema: "public" })
export class AiModelUsageLogEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "model_id" })
  public modelId!: string;

  @Column("integer", { name: "input_tokens", default: () => "0" })
  public inputTokens!: number;

  @Column("integer", { name: "output_tokens", default: () => "0" })
  public outputTokens!: number;

  @Column("numeric", { transformer: numeric,
    name: "estimated_cost",
    nullable: true,
    precision: 12,
    scale: 6,
  })
  public estimatedCost!: number | null;

  @Column("jsonb", { name: "price_snapshot", nullable: true })
  public priceSnapshot!: object | null;

  @Column("integer", { name: "latency_ms" })
  public latencyMs!: number;

  @Column("text", { name: "error_code", nullable: true })
  public errorCode!: string | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "provider_id", nullable: false })
  public providerId!: string;

  @Column("enum", { name: "purpose", enumName: "usage_purpose", nullable: false })
  public purpose!: string;

  @Column("uuid", { name: "idea_id", nullable: true })
  public ideaId!: string | null;

  @Column("uuid", { name: "agent_execution_id", nullable: true })
  public agentExecutionId!: string | null;

  @Column("enum", { name: "outcome", enumName: "execution_outcome", nullable: false })
  public outcome!: string;
}
