import { Column, Entity } from "typeorm";

@Entity("notifications", { schema: "public" })
export class NotificationEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "user_id" })
  public userId!: string;

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "body", nullable: true })
  public body!: string | null;

  @Column("text", { name: "entity_type", nullable: true })
  public entityType!: string | null;

  @Column("uuid", { name: "entity_id", nullable: true })
  public entityId!: string | null;

  @Column("text", { name: "link_path", nullable: true })
  public linkPath!: string | null;

  @Column("timestamp with time zone", { name: "read_at", nullable: true })
  public readAt!: Date | null;

  @Column("boolean", { name: "email_logged", default: () => "false" })
  public emailLogged!: boolean;

  @Column("timestamp with time zone", {
    name: "created_at",
    default: () => "now()",
  })
  public createdAt!: Date;


  @Column("enum", { name: "type", enumName: "notification_type", nullable: false })
  public type!: string;
}
