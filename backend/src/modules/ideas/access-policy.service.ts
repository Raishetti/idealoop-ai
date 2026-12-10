import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { SettingsService } from '../../core/settings.service';
import { Where } from '../../core/sql';

/**
 * Single decision point for idea visibility (api-design §1.2, ADR-027).
 * Lists filter in SQL; single reads call `assertVisible`. Invisible ideas are reported as 404.
 */
@Injectable()
export class IdeaAccessPolicy {
  constructor(
    private readonly ds: DataSource,
    private readonly settings: SettingsService,
  ) {}

  /** Adds the visibility predicate for alias `i` to a Where builder. */
  async applyFilter(w: Where, user: AuthUser, alias = 'i'): Promise<void> {
    const own = `(${alias}.submitter_id = ? OR EXISTS (SELECT 1 FROM idea_contributors c WHERE c.idea_id = ${alias}.id AND c.user_id = ?))`;
    if (hasPermission(user, 'ideas:read_all')) {
      w.add(`(${alias}.status <> 'DRAFT' OR ${alias}.submitter_id = ?)`, user.id);
      return;
    }
    const mode = await this.settings.get('ideas.employee_visibility');
    const extra: string[] = [];
    const vals: unknown[] = [user.id, user.id];
    if (mode === 'ALL') extra.push(`${alias}.status <> 'DRAFT'`);
    if (mode === 'DEPARTMENT') {
      extra.push(`(${alias}.status <> 'DRAFT' AND ${alias}.department_id = ?)`);
      vals.push(user.departmentId);
    }
    // Reviewer: assigned (now or before), or surfaced as similar to an assigned idea.
    extra.push(`EXISTS (SELECT 1 FROM idea_reviews r WHERE r.idea_id = ${alias}.id AND r.reviewer_id = ?)`);
    vals.push(user.id);
    extra.push(`EXISTS (SELECT 1 FROM idea_similarities s JOIN idea_reviews r ON r.idea_id = CASE WHEN s.idea_a_id = ${alias}.id THEN s.idea_b_id ELSE s.idea_a_id END
                 WHERE (s.idea_a_id = ${alias}.id OR s.idea_b_id = ${alias}.id) AND r.reviewer_id = ? AND ${alias}.status <> 'DRAFT')`);
    vals.push(user.id);
    // Implementation owner: ideas of their projects.
    extra.push(`EXISTS (SELECT 1 FROM implementation_projects p WHERE p.idea_id = ${alias}.id AND p.owner_id = ?)`);
    vals.push(user.id);
    w.add(`(${own} OR ${extra.join(' OR ')})`, ...vals);
  }

  /** Builds the authorisation context of another user (e.g. to check whether a mentioned user can see an idea). */
  async userContext(userId: string, em: EntityManager = this.ds.manager): Promise<AuthUser | null> {
    const [u] = await em.query(
      `SELECT u.id, u.email::text AS email, u.full_name AS "fullName", u.department_id AS "departmentId",
              COALESCE(array_agg(DISTINCT r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS roles,
              COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
       FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE u.id = $1 AND u.is_active GROUP BY u.id`,
      [userId],
    );
    return u ?? null;
  }

  async canSee(user: AuthUser, ideaId: string, em: EntityManager = this.ds.manager): Promise<boolean> {
    const w = new Where();
    w.add('i.id = ?', ideaId);
    await this.applyFilter(w, user);
    const rows = await em.query(`SELECT 1 FROM ideas i ${w.sql}`, w.params);
    return rows.length > 0;
  }

  async assertVisible(user: AuthUser, ideaId: string, em?: EntityManager): Promise<void> {
    if (!(await this.canSee(user, ideaId, em))) throw Errors.notFound('Idea');
  }

  /** Reviewer-scoped AI powers (`+assigned`): committee/admin are not limited. */
  async isAssignedReviewer(userId: string, ideaId: string, em: EntityManager = this.ds.manager): Promise<boolean> {
    const rows = await em.query(
      `SELECT 1 FROM idea_reviews WHERE idea_id = $1 AND reviewer_id = $2 AND status NOT IN ('DECLINED','EXPIRED') LIMIT 1`,
      [ideaId, userId],
    );
    return rows.length > 0;
  }

  async assertAiPower(user: AuthUser, ideaId: string, perm: 'ai:evaluate' | 'ai:classify', em?: EntityManager) {
    if (!hasPermission(user, perm)) throw Errors.forbidden();
    const unrestricted = hasPermission(user, 'ideas:read_all');
    if (!unrestricted && !(await this.isAssignedReviewer(user.id, ideaId, em))) {
      throw Errors.forbidden('Only reviewers assigned to this idea, the committee and administrators can do this.');
    }
  }
}
