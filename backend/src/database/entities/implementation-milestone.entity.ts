import { Column, Entity } from "typeorm";

@Entity("implementation_milestones", { schema: "public" })
export class ImplementationMilestoneEntity {
  @Column("uuid", {
    primary: true,
    name: "id",
    default: () => "gen_random_uuid()",
  })
  public id!: string;

  @Column("uuid", { name: "project_id" })
  public projectId!: string;

  @Column("text", { name: "title" })
  public title!: string;

  @Column("text", { name: "description", nullable: true })
  public description!: string | null;

  @Column("date", { name: "due_date", nullable: true })
  public dueDate!: string | null;

  @Column("smallint", { name: "weight", default: () => "1" })
  public weight!: number;

  @Column("smallint", { name: "display_order" })
  public displayOrder!: number;

  @Column("timestamp with time zone", { name: "completed_at", nullable: true })
  public completedAt!: Date | null;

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


  @Column("uuid", { name: "owner_id", nullable: true })
  public ownerId!: string | null;

  @Column("enum", { name: "status", enumName: "milestone_status", nullable: false })
  public status!: string;
}
