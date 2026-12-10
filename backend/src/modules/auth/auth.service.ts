import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { AppException, Errors } from '../../common/errors';
import { HttpStatus } from '@nestjs/common';
import { AuditService } from '../../core/audit.service';

const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  jobTitle: string | null;
  department: { id: string; code: string; name: string };
  roles: string[];
  permissions: string[];
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly ds: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async loadSessionUser(userId: string): Promise<SessionUser | null> {
    const [u] = await this.ds.query(
      `SELECT u.id, u.email, u.full_name, u.job_title, d.id AS dept_id, d.code AS dept_code, d.name AS dept_name,
              COALESCE(array_agg(DISTINCT r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS roles,
              COALESCE(array_agg(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
       FROM users u JOIN departments d ON d.id = u.department_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE u.id = $1 AND u.is_active GROUP BY u.id, d.id`,
      [userId],
    );
    if (!u) return null;
    return {
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      jobTitle: u.job_title,
      department: { id: u.dept_id, code: u.dept_code, name: u.dept_name },
      roles: u.roles.sort(),
      permissions: u.permissions.sort(),
    };
  }

  private accessToken(u: SessionUser) {
    return this.jwt.sign({ sub: u.id, email: u.email, name: u.fullName, dept: u.department.id, roles: u.roles, perms: u.permissions });
  }

  private async issueRefresh(userId: string, familyId: string, meta: { ua?: string; ip?: string }) {
    const token = randomBytes(32).toString('base64url');
    const days = this.config.get<number>('REFRESH_TOKEN_TTL_DAYS') ?? 7;
    const [row] = await this.ds.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent, ip)
       VALUES ($1,$2,$3, now() + ($4 || ' days')::interval, $5, $6) RETURNING id`,
      [userId, sha256(token), familyId, String(days), meta.ua ?? null, meta.ip ?? null],
    );
    return { token, id: row.id as string, maxAgeMs: days * 86400_000 };
  }

  async login(email: string, password: string, meta: { ua?: string; ip?: string }) {
    const [u] = await this.ds.query(
      `SELECT id, password_hash, is_active, failed_login_count, locked_until FROM users WHERE email = $1`,
      [email.trim()],
    );
    const invalid = new AppException('AUTH_INVALID_CREDENTIALS', 'Email or password is incorrect.', HttpStatus.UNAUTHORIZED);
    if (!u) {
      await argon2.hash(password).catch(() => undefined); // equalise timing for unknown emails
      throw invalid;
    }
    if (u.locked_until && new Date(u.locked_until) > new Date()) {
      throw Errors.locked('Too many failed attempts. Try again in 15 minutes or reset your password.');
    }
    if (!(await argon2.verify(u.password_hash, password))) {
      const fails = u.failed_login_count + 1;
      if (fails >= LOCK_AFTER) {
        await this.ds.query(
          `UPDATE users SET failed_login_count = 0, locked_until = now() + interval '${LOCK_MINUTES} minutes' WHERE id = $1`,
          [u.id],
        );
      } else {
        await this.ds.query(`UPDATE users SET failed_login_count = $2 WHERE id = $1`, [u.id, fails]);
      }
      throw invalid;
    }
    if (!u.is_active) throw new AppException('AUTH_USER_INACTIVE', 'This account is deactivated.', HttpStatus.FORBIDDEN);
    await this.ds.query(`UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1`, [u.id]);
    const user = (await this.loadSessionUser(u.id))!;
    const refresh = await this.issueRefresh(u.id, randomUUID(), meta);
    return { accessToken: this.accessToken(user), expiresIn: 900, user, refresh };
  }

  /** Rotates the refresh token. Reusing a revoked token revokes its whole family (theft signal). */
  async refresh(token: string | undefined, meta: { ua?: string; ip?: string }) {
    if (!token) throw Errors.unauthenticated();
    const [row] = await this.ds.query(`SELECT * FROM refresh_tokens WHERE token_hash = $1`, [sha256(token)]);
    if (!row) throw Errors.unauthenticated();
    if (row.revoked_at) {
      await this.ds.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL`, [row.family_id]);
      this.logger.warn(`Refresh token reuse detected for user ${row.user_id}; family revoked`);
      throw Errors.unauthenticated();
    }
    if (new Date(row.expires_at) < new Date()) throw Errors.unauthenticated('Your session expired. Sign in again.');
    const user = await this.loadSessionUser(row.user_id);
    if (!user) throw Errors.unauthenticated();
    const next = await this.issueRefresh(row.user_id, row.family_id, meta);
    await this.ds.query(`UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = $2 WHERE id = $1`, [row.id, next.id]);
    return { accessToken: this.accessToken(user), expiresIn: 900, user, refresh: next };
  }

  async logout(token: string | undefined) {
    if (!token) return;
    const [row] = await this.ds.query(`SELECT family_id FROM refresh_tokens WHERE token_hash = $1`, [sha256(token)]);
    if (row) await this.ds.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL`, [row.family_id]);
  }

  /** Always succeeds (no account enumeration). In demo mode the link is logged instead of emailed. */
  async forgotPassword(email: string) {
    const [u] = await this.ds.query(`SELECT id FROM users WHERE email = $1 AND is_active`, [email.trim()]);
    if (!u) return;
    const token = randomBytes(32).toString('base64url');
    await this.ds.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 minutes')`,
      [u.id, sha256(token)],
    );
    if (this.config.get('DEMO_MODE')) this.logger.log(`[email simulated] Password reset link: /reset-password?token=${token}`);
    return token; // returned to the controller only for tests; never sent in the HTTP response
  }

  async resetPassword(token: string, newPassword: string) {
    await this.ds.transaction(async (em) => {
      const [row] = await em.query(
        `SELECT id, user_id FROM password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE`,
        [sha256(token)],
      );
      if (!row) throw Errors.validation('This reset link is invalid or has expired. Request a new one.');
      await em.query(`UPDATE password_reset_tokens SET used_at = now() WHERE id = $1`, [row.id]);
      await em.query(`UPDATE users SET password_hash = $2, failed_login_count = 0, locked_until = NULL, updated_at = now() WHERE id = $1`, [
        row.user_id,
        await argon2.hash(newPassword),
      ]);
      await em.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [row.user_id]);
      await this.audit.log(em, { actorId: row.user_id, action: 'user.password_reset', entityType: 'user', entityId: row.user_id });
    });
  }

  async demoAccounts() {
    return this.ds.query(
      `SELECT u.email, u.full_name AS "fullName", d.code AS department,
              array_agg(r.code ORDER BY r.code) AS roles
       FROM users u JOIN departments d ON d.id = u.department_id
       JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       WHERE u.is_active GROUP BY u.id, d.code ORDER BY u.full_name`,
    );
  }
}
