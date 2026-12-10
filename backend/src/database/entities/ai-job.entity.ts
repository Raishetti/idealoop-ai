import { Column, Entity } from "typeorm";

@Entity("ai_jobs", { schema: "public" })
export class AiJobEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "idea_id" })
  public ideaId!: string;

  @Column("integer", { name: "idea_version_number" })
  public ideaVersionNumber!: number;

  @Column("enum", {
    name: "status",
    enum: ["PENDING", "RUNNING", "SUCCEEDED", "PARTIAL", "FAILED"],
    default: () => "'PENDING'",
  })
  public status!: "PENDING" | "RUNNING" | "SUCCEEDED" | "PARTIAL" | "FAILED";

  @Column("jsonb", { name: "steps", default: [] })
  public steps!: object;

  @Column("smallint", { name: "attempts", default: () => "0" })
  public attempts!: number;

  @Column("text", { name: "error_code", nullable: true })
  public errorCode!: string | null;

  @Column("text", { name: "error_message", nullable: true })
  public errorMessage!: string | null;

  @Column("timestamp with time zone", { name: "started_at", nullable: true })
  public startedAt!: Date | null;

  @Column("timestamp with time zone", { name: "finished_at", nullable: true })
  public finishedAt!: Date | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("enum", { name: "job_type", enumName: "ai_job_type", nullable: false })
  public jobType!: string;

  @Column("uuid", { name: "triggered_by", nullable: true })
  public triggeredBy!: string | null;
}
