import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("audit_logs", { schema: "public" })
export class AuditLogEntity {
  @PrimaryGeneratedColumn({ type: "bigint", name: "id" })
  public id!: string;

  @Column("text", { name: "action" })
  public action!: string;

  @Column("text", { name: "entity_type" })
  public entityType!: string;

  @Column("text", { name: "entity_id" })
  public entityId!: string;

  @Column("jsonb", { name: "before", nullable: true })
  public before!: object | null;

  @Column("jsonb", { name: "after", nullable: true })
  public after!: object | null;

  @Column("text", { name: "request_id", nullable: true })
  public requestId!: string | null;

  @Column("text", { name: "ip", nullable: true })
  public ip!: string | null;

  @Column("text", { name: "user_agent", nullable: true })
  public userAgent!: string | null;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("uuid", { name: "actor_id", nullable: true })
  public actorId!: string | null;
}
