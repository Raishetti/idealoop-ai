import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { NotificationsService } from '../../core/notifications.service';
import { SettingsService } from '../../core/settings.service';

/**
 * Reviewer auto-assignment (BR-V02…V05). Eligible: active REVIEWER role holders who are not the
 * submitter or a contributor. Ranking: same department first, then fewest open assignments, then id
 * (deterministic). On resubmission the previous reviewers are kept for continuity when still eligible.
 */
@Injectable()
export class ReviewAssignmentService {
  constructor(
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async assignForReview(em: EntityManager, ideaId: string, opts: { excludeUserIds?: string[]; assignedBy?: string | null } = {}) {
    const [idea] = await em.query(`SELECT id, reference_code, title, submitter_id, department_id, current_version FROM ideas WHERE id = $1`, [ideaId]);
    const required = await this.settings.get('review.required_reviewers');
    const sla = await this.settings.get('review.sla_days');
    const existing = await em.query(
      `SELECT reviewer_id FROM idea_reviews WHERE idea_id = $1 AND idea_version_number = $2 AND stage = 'REVIEW' AND status NOT IN ('DECLINED','EXPIRED')`,
      [ideaId, idea.current_version],
    );
    let needed = required - existing.length;
    if (needed <= 0) return [];
    const exclude = [...(opts.excludeUserIds ?? []), ...existing.map((e: { reviewer_id: string }) => e.reviewer_id)];
    const candidates: { id: string }[] = await em.query(
      `WITH eligible AS (
         SELECT u.id, u.department_id,
                (SELECT count(*) FROM idea_reviews r WHERE r.reviewer_id = u.id AND r.status IN ('ASSIGNED','IN_PROGRESS')) AS open_count,
                EXISTS (SELECT 1 FROM idea_reviews r WHERE r.reviewer_id = u.id AND r.idea_id = $1 AND r.status = 'SUBMITTED') AS reviewed_before
         FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles ro ON ro.id = ur.role_id AND ro.code = 'REVIEWER'
         WHERE u.is_active AND u.id <> $2 AND NOT (u.id = ANY($4::uuid[]))
           AND NOT EXISTS (SELECT 1 FROM idea_contributors c WHERE c.idea_id = $1 AND c.user_id = u.id)
           AND NOT EXISTS (SELECT 1 FROM idea_reviews r WHERE r.idea_id = $1 AND r.reviewer_id = u.id AND r.status = 'DECLINED'))
       SELECT id FROM eligible ORDER BY reviewed_before DESC, (department_id = $3) DESC, open_count ASC, id ASC`,
      [ideaId, idea.submitter_id, idea.department_id, exclude],
    );
    const assigned: string[] = [];
    for (const c of candidates) {
      if (needed-- <= 0) break;
      await em.query(
        `INSERT INTO idea_reviews (idea_id, idea_version_number, reviewer_id, stage, assigned_by, due_at)
         VALUES ($1,$2,$3,'REVIEW',$4, now() + ($5 || ' days')::interval)`,
        [ideaId, idea.current_version, c.id, opts.assignedBy ?? null, String(sla)],
      );
      assigned.push(c.id);
    }
    await this.notifications.notify(em, {
      userIds: assigned,
      type: 'REVIEW_ASSIGNED',
      title: `Review assigned: ${idea.reference_code} ${idea.title}`,
      body: `Due in ${sla} days.`,
      entityType: 'idea',
      entityId: ideaId,
      linkPath: `/ideas/${ideaId}?tab=reviews`,
    });
    return assigned;
  }
}
