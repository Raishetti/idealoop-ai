import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export type NotificationType =
  | 'IDEA_SUBMITTED' | 'AI_EVALUATION_READY' | 'DUPLICATE_FOUND' | 'REVIEW_ASSIGNED' | 'REVIEW_DUE_SOON'
  | 'REVISION_REQUESTED' | 'STATUS_CHANGED' | 'DECISION_MADE' | 'COMMENT_REPLY' | 'MENTION'
  | 'IMPLEMENTATION_ASSIGNED' | 'MILESTONE_DUE' | 'IMPACT_RECORDED' | 'AGENT_SELECTION_REQUIRED' | 'EVALUATION_PARTIAL';

export interface NotificationInput {
  userIds: (string | null | undefined)[];
  type: NotificationType;
  title: string;
  body?: string;
  entityType?: string;
  entityId?: string;
  linkPath?: string;
  excludeUserId?: string;
}

/**
 * Notifications are written inside the caller's transaction, so a rolled-back change never
 * notifies anyone (AC-49.1). Email is simulated: a log line instead of SMTP (Phase 1 assumption).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');

  async notify(em: EntityManager, n: NotificationInput): Promise<void> {
    const ids = [...new Set(n.userIds.filter((u): u is string => !!u && u !== n.excludeUserId))];
    for (const userId of ids) {
      await em.query(
        `INSERT INTO notifications (user_id, type, title, body, entity_type, entity_id, link_path, email_logged)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
        [userId, n.type, n.title, n.body ?? null, n.entityType ?? null, n.entityId ?? null, n.linkPath ?? null],
      );
    }
    if (ids.length) this.logger.debug(`[email simulated] ${n.type} → ${ids.length} recipient(s): ${n.title}`);
  }

  /** Users holding a role, e.g. all committee members. */
  async usersWithRole(em: EntityManager, roleCode: string): Promise<string[]> {
    const rows = await em.query(
      `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       WHERE r.code = $1 AND u.is_active`,
      [roleCode],
    );
    return rows.map((r: { id: string }) => r.id);
  }
}
