import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

const SECRET_KEYS = /password|token|secret|credential|ciphertext|hash|apikey/i;

/** Strips anything secret before it reaches the append-only audit log. */
export function scrub(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(scrub);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !SECRET_KEYS.test(k))
        .map(([k, val]) => [k, scrub(val)]),
    );
  }
  return v;
}

@Injectable()
export class AuditService {
  async log(
    em: EntityManager,
    entry: { actorId: string | null; action: string; entityType: string; entityId: string; before?: unknown; after?: unknown; requestId?: string },
  ) {
    await em.query(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, before, after, request_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        entry.actorId,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.before === undefined ? null : JSON.stringify(scrub(entry.before)),
        entry.after === undefined ? null : JSON.stringify(scrub(entry.after)),
        entry.requestId ?? null,
      ],
    );
  }
}
