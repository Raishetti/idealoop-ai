import { Column, Entity } from "typeorm";

@Entity("idea_tags", { schema: "public" })
export class IdeaTagEntity {
  @Column("uuid", { primary: true, name: "idea_id" })
  public ideaId!: string;

  @Column("text", { primary: true, name: "tag" })
  public tag!: string;
}
