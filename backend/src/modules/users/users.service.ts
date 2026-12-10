import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser, hasPermission } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { paginate, sortClause } from '../../core/pagination';
import { Where } from '../../core/sql';
import { CreateUserDto, DepartmentDto, UpdateDepartmentDto, UpdateUserDto, UserListQueryDto } from './users.dto';

const USER_SELECT = `
  SELECT u.id, u.email, u.full_name AS "fullName", u.job_title AS "jobTitle", u.is_active AS "isActive",
         u.last_login_at AS "lastLoginAt", u.created_at AS "createdAt",
         json_build_object('id', d.id, 'code', d.code, 'name', d.name) AS department,
         COALESCE((SELECT array_agg(r.code ORDER BY r.code) FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id), '{}') AS roles
  FROM users u JOIN departments d ON d.id = u.department_id`;

@Injectable()
export class UsersService {
  constructor(
    private readonly ds: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(q: UserListQueryDto) {
    const w = new Where();
    if (q.q) w.add(`(u.full_name ILIKE ? OR u.email::text ILIKE ?)`, `%${q.q}%`, `%${q.q}%`);
    if (q.departmentId) w.add('u.department_id = ?', q.departmentId);
    if (q.isActive !== undefined) w.add('u.is_active = ?', q.isActive);
    if (q.role) w.add('EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = ?)', q.role);
    const order = sortClause(q.sort, { fullName: 'u.full_name', createdAt: 'u.created_at' }, 'u.full_name ASC');
    const [{ count }] = await this.ds.query(`SELECT count(*)::int AS count FROM users u ${w.sql}`, w.params);
    const items = await this.ds.query(
      `${USER_SELECT} ${w.sql} ORDER BY ${order} LIMIT ${w.bind(q.pageSize)} OFFSET ${w.bind((q.page - 1) * q.pageSize)}`,
      w.params,
    );
    return paginate(items, count, q.page, q.pageSize);
  }

  /** Minimal picker data; only active users. Visibility filtering for mentions happens in CommentsService. */
  async lookup(q: string, roleCode?: string) {
    const params: unknown[] = [`%${q ?? ''}%`];
    let roleSql = '';
    if (roleCode) {
      params.push(roleCode);
      roleSql = `AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code = $2)`;
    }
    return this.ds.query(
      `SELECT u.id, u.full_name AS "fullName", json_build_object('code', d.code, 'name', d.name) AS department
       FROM users u JOIN departments d ON d.id = u.department_id
       WHERE u.is_active AND u.full_name ILIKE $1 ${roleSql} ORDER BY u.full_name LIMIT 10`,
      params,
    );
  }

  async get(id: string, caller: AuthUser) {
    if (caller.id !== id && !hasPermission(caller, 'admin:users')) throw Errors.forbidden();
    const [u] = await this.ds.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
    if (!u) throw Errors.notFound('User');
    return u;
  }

  private async assertDepartment(em: EntityManager, id: string) {
    const [d] = await em.query(`SELECT is_active FROM departments WHERE id = $1`, [id]);
    if (!d || !d.is_active) throw Errors.validation('Choose an active department.', [{ field: 'departmentId', issue: 'inactive or missing' }]);
  }

  async create(dto: CreateUserDto, caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      await this.assertDepartment(em, dto.departmentId);
      const [u] = await em.query(
        `INSERT INTO users (email, password_hash, full_name, job_title, department_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [dto.email.trim(), await argon2.hash(dto.password), dto.fullName, dto.jobTitle ?? null, dto.departmentId],
      );
      await this.replaceRoles(em, u.id, dto.roles ?? [], caller.id);
      await this.audit.log(em, { actorId: caller.id, action: 'user.created', entityType: 'user', entityId: u.id, after: { ...dto } });
      const [created] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [u.id]);
      return created;
    });
  }

  async update(id: string, dto: UpdateUserDto, caller: AuthUser) {
    const isAdmin = hasPermission(caller, 'admin:users');
    if (caller.id !== id && !isAdmin) throw Errors.forbidden();
    if (dto.departmentId && !isAdmin) throw Errors.forbidden('Only administrators can change departments.');
    return this.ds.transaction(async (em) => {
      const [before] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      if (!before) throw Errors.notFound('User');
      if (dto.departmentId) await this.assertDepartment(em, dto.departmentId);
      await em.query(
        `UPDATE users SET full_name = COALESCE($2, full_name), job_title = COALESCE($3, job_title),
         department_id = COALESCE($4, department_id), updated_at = now() WHERE id = $1`,
        [id, dto.fullName ?? null, dto.jobTitle ?? null, dto.departmentId ?? null],
      );
      const [after] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      await this.audit.log(em, { actorId: caller.id, action: 'user.updated', entityType: 'user', entityId: id, before, after });
      return after;
    });
  }

  private async replaceRoles(em: EntityManager, userId: string, roles: string[], actorId: string) {
    const set = [...new Set(['EMPLOYEE', ...roles])];
    await em.query(`DELETE FROM user_roles WHERE user_id = $1`, [userId]);
    await em.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by) SELECT $1, r.id, $3 FROM roles r WHERE r.code = ANY($2)`,
      [userId, set, actorId],
    );
  }

  async setRoles(id: string, roles: string[], caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      const [before] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      if (!before) throw Errors.notFound('User');
      if (caller.id === id && before.roles.includes('ADMIN') && !roles.includes('ADMIN')) {
        throw Errors.rule('CANNOT_REMOVE_OWN_ADMIN', 'You cannot remove your own administrator role.');
      }
      if (before.roles.includes('ADMIN') && !roles.includes('ADMIN')) await this.assertNotLastAdmin(em, id);
      if (before.roles.includes('IMPLEMENTATION_OWNER') && !roles.includes('IMPLEMENTATION_OWNER')) {
        const [{ n }] = await em.query(
          `SELECT count(*)::int AS n FROM implementation_projects WHERE owner_id = $1 AND status IN ('PLANNED','ACTIVE','ON_HOLD')`,
          [id],
        );
        if (n > 0) throw Errors.rule('OWNER_HAS_ACTIVE_PROJECTS', 'This user owns active projects. Reassign them first.');
      }
      await this.replaceRoles(em, id, roles, caller.id);
      const [after] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      await this.audit.log(em, { actorId: caller.id, action: 'user.roles_changed', entityType: 'user', entityId: id, before: before.roles, after: after.roles });
      return after;
    });
  }

  private async assertNotLastAdmin(em: EntityManager, userId: string) {
    const [{ n }] = await em.query(
      `SELECT count(*)::int AS n FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       WHERE r.code = 'ADMIN' AND u.is_active AND u.id <> $1`,
      [userId],
    );
    if (n === 0) throw Errors.rule('LAST_ADMIN', 'At least one active administrator must remain.');
  }

  async setStatus(id: string, isActive: boolean, caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      const [before] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      if (!before) throw Errors.notFound('User');
      if (!isActive) {
        if (caller.id === id) throw Errors.rule('CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account.');
        if (before.roles.includes('ADMIN')) await this.assertNotLastAdmin(em, id);
        await em.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [id]);
        // RL-04: open review assignments are expired so they can be reassigned.
        await em.query(`UPDATE idea_reviews SET status = 'EXPIRED', updated_at = now() WHERE reviewer_id = $1 AND status IN ('ASSIGNED','IN_PROGRESS')`, [id]);
      }
      await em.query(`UPDATE users SET is_active = $2, updated_at = now() WHERE id = $1`, [id, isActive]);
      await this.audit.log(em, { actorId: caller.id, action: isActive ? 'user.activated' : 'user.deactivated', entityType: 'user', entityId: id });
      const [after] = await em.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
      return after;
    });
  }

  roles() {
    return this.ds.query(
      `SELECT r.id, r.code, r.name, r.description, r.is_system AS "isSystem",
              COALESCE(array_agg(p.code ORDER BY p.code) FILTER (WHERE p.code IS NOT NULL), '{}') AS permissions
       FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
       GROUP BY r.id ORDER BY r.code`,
    );
  }

  permissions() {
    return this.ds.query(`SELECT id, code, module, description FROM permissions ORDER BY module, code`);
  }

  async setRolePermissions(roleId: string, perms: string[], caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      const [role] = await em.query(`SELECT id, code FROM roles WHERE id = $1`, [roleId]);
      if (!role) throw Errors.notFound('Role');
      const known = await em.query(`SELECT code FROM permissions WHERE code = ANY($1)`, [perms]);
      if (known.length !== new Set(perms).size) throw Errors.validation('Unknown permission code.');
      if (role.code === 'ADMIN' && !perms.includes('admin:roles')) {
        throw Errors.rule('ADMIN_NEEDS_ROLES', 'The administrator role must keep admin:roles.');
      }
      if (role.code === 'ADMIN' && perms.includes('decisions:make')) {
        throw Errors.rule('SEPARATION_OF_DUTIES', 'Administrators cannot make committee decisions.');
      }
      const before = await em.query(`SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1`, [roleId]);
      await em.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);
      await em.query(`INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE code = ANY($2)`, [roleId, perms]);
      await this.audit.log(em, { actorId: caller.id, action: 'role.permissions_changed', entityType: 'role', entityId: roleId, before, after: perms });
      return (await this.roles()).find((r: { id: string }) => r.id === roleId);
    });
  }

  departments(includeInactive: boolean) {
    return this.ds.query(
      `SELECT d.id, d.code, d.name, d.description, d.is_active AS "isActive", d.head_user_id AS "headUserId",
              (SELECT count(*)::int FROM users u WHERE u.department_id = d.id AND u.is_active) AS "activeUsers"
       FROM departments d ${includeInactive ? '' : 'WHERE d.is_active'} ORDER BY d.name`,
    );
  }

  async createDepartment(dto: DepartmentDto, caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      const [d] = await em.query(`INSERT INTO departments (code, name, description) VALUES ($1,$2,$3) RETURNING id, code, name`, [
        dto.code,
        dto.name,
        dto.description ?? null,
      ]);
      await this.audit.log(em, { actorId: caller.id, action: 'department.created', entityType: 'department', entityId: d.id, after: dto });
      return d;
    });
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDto, caller: AuthUser) {
    return this.ds.transaction(async (em) => {
      const [before] = await em.query(`SELECT * FROM departments WHERE id = $1`, [id]);
      if (!before) throw Errors.notFound('Department');
      if (dto.isActive === false) {
        const [{ n }] = await em.query(`SELECT count(*)::int AS n FROM users WHERE department_id = $1 AND is_active`, [id]);
        if (n > 0) throw Errors.rule('DEPARTMENT_HAS_USERS', 'Move the active users to another department first.');
      }
      await em.query(
        `UPDATE departments SET name = COALESCE($2, name), description = COALESCE($3, description),
         is_active = COALESCE($4, is_active), head_user_id = CASE WHEN $6 THEN $5::uuid ELSE head_user_id END, updated_at = now() WHERE id = $1`,
        [id, dto.name ?? null, dto.description ?? null, dto.isActive ?? null, dto.headUserId ?? null, dto.headUserId !== undefined],
      );
      await this.audit.log(em, { actorId: caller.id, action: 'department.updated', entityType: 'department', entityId: id, before, after: dto });
      const [after] = await em.query(`SELECT id, code, name, description, is_active AS "isActive" FROM departments WHERE id = $1`, [id]);
      return after;
    });
  }
}
