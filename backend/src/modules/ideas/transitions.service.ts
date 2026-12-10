import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { rowsOf } from '../../core/sql';
import { Actor, IdeaStatus, findTransition } from './workflow';

export interface TransitionInput {
  ideaId: string;
  to: IdeaStatus;
  actor: Actor;
  userId: string | null;
  reason?: string;
  metadata?: Record<string, unknown>;
  /** Extra column assignments in the same UPDATE (constant SQL; values go in setParams as $4, $5, …). */
  set?: string;
  setParams?: unknown[];
}

/**
 * Performs one status change atomically: guarded UPDATE (`WHERE status = expected`),
 * history row and audit row in the caller's transaction (database-design §6 rule 1).
 */
@Injectable()
export class IdeaTransitionService {
  constructor(private readonly audit: AuditService) {}

  async apply(em: EntityManager, t: TransitionInput): Promise<{ from: IdeaStatus; to: IdeaStatus }> {
    const [idea] = await em.query(`SELECT status FROM ideas WHERE id = $1 FOR UPDATE`, [t.ideaId]);
    if (!idea) throw Errors.notFound('Idea');
    const from = idea.status as IdeaStatus;
    const rule = findTransition(from, t.to, t.actor);
    if (!rule) {
      throw Errors.conflict('IDEA_INVALID_TRANSITION', `Cannot move idea from ${from} to ${t.to}.`);
    }
    if (rule.reasonRequired && !t.reason?.trim()) throw Errors.validation('A reason is required for this change.');
    const res = await em.query(
      `UPDATE ideas SET status = $2, row_version = row_version + 1, updated_at = now() ${t.set ? ', ' + t.set : ''}
       WHERE id = $1 AND status = $3 RETURNING id`,
      [t.ideaId, t.to, from, ...(t.setParams ?? [])],
    );
    if (!rowsOf(res).length) throw Errors.conflict('CONCURRENT_MODIFICATION', 'The idea changed meanwhile. Reload and try again.');
    await em.query(
      `INSERT INTO idea_status_history (idea_id, from_status, to_status, changed_by, reason, metadata) VALUES ($1,$2,$3,$4,$5,$6)`,
      [t.ideaId, from, t.to, t.userId, t.reason ?? null, JSON.stringify({ transition: rule.id, ...(t.metadata ?? {}) })],
    );
    await this.audit.log(em, {
      actorId: t.userId,
      action: 'idea.status_changed',
      entityType: 'idea',
      entityId: t.ideaId,
      before: { status: from },
      after: { status: t.to, transition: rule.id },
    });
    return { from, to: t.to };
  }
}
