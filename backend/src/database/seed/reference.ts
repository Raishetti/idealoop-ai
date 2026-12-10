import * as argon2 from 'argon2';
import { EntityManager } from 'typeorm';
import { SETTING_DEFAULTS } from '../../core/settings.service';
import { PERMISSIONS, ROLES } from './rbac';

export const DEPARTMENTS: [code: string, name: string][] = [
  ['QA', 'Quality Assurance'], ['DEV', 'Development'], ['DEVOPS', 'DevOps'], ['DBA', 'Database Administration'],
  ['PMO', 'Project Management Office'], ['ADMIN', 'Administration'], ['FIN', 'Finance'], ['HR', 'Human Resources'],
];

export const THEMES: [name: string, description: string][] = [
  ['Engineering productivity', 'Less time lost to tooling, environments, reviews and rework in software delivery.'],
  ['Cloud cost optimisation', 'Lower and better-controlled spend on cloud infrastructure and environments.'],
  ['Data privacy & compliance', 'Protecting personal and regulated data and meeting audit obligations.'],
  ['Client delivery excellence', 'Accurate, on-time delivery and billing for clients.'],
  ['Employee experience', 'A better working day for employees: facilities, processes and wellbeing.'],
];

/** Fictional demo users (sample-data-analysis §6.1). */
export const DEMO_USERS: { email: string; name: string; dept: string; title: string; roles: string[] }[] = [
  { email: 'asha.verma@northwind.demo', name: 'Asha Verma', dept: 'QA', title: 'QA Engineer', roles: [] },
  { email: 'rohan.mehta@northwind.demo', name: 'Rohan Mehta', dept: 'DEV', title: 'Software Engineer', roles: [] },
  { email: 'kiran.rao@northwind.demo', name: 'Kiran Rao', dept: 'DEVOPS', title: 'DevOps Engineer', roles: ['IMPLEMENTATION_OWNER'] },
  { email: 'neha.iyer@northwind.demo', name: 'Neha Iyer', dept: 'DBA', title: 'Database Administrator', roles: [] },
  { email: 'vikram.singh@northwind.demo', name: 'Vikram Singh', dept: 'PMO', title: 'Project Manager', roles: [] },
  { email: 'meera.nair@northwind.demo', name: 'Meera Nair', dept: 'ADMIN', title: 'Office Administrator', roles: [] },
  { email: 'arjun.patel@northwind.demo', name: 'Arjun Patel', dept: 'DEV', title: 'Engineering Lead', roles: ['REVIEWER'] },
  { email: 'sana.qureshi@northwind.demo', name: 'Sana Qureshi', dept: 'FIN', title: 'Finance Analyst', roles: ['REVIEWER'] },
  { email: 'dev.malhotra@northwind.demo', name: 'Dev Malhotra', dept: 'DEVOPS', title: 'Platform Lead', roles: ['REVIEWER'] },
  { email: 'priya.menon@northwind.demo', name: 'Priya Menon', dept: 'PMO', title: 'Head of Delivery', roles: ['COMMITTEE'] },
  { email: 'farhan.ali@northwind.demo', name: 'Farhan Ali', dept: 'DEV', title: 'Director of Engineering', roles: ['COMMITTEE'] },
  { email: 'lakshmi.das@northwind.demo', name: 'Lakshmi Das', dept: 'HR', title: 'HR Business Partner', roles: ['COMMITTEE'] },
  { email: 'rahul.joshi@northwind.demo', name: 'Rahul Joshi', dept: 'DBA', title: 'Senior DBA', roles: ['IMPLEMENTATION_OWNER'] },
  { email: 'admin@northwind.demo', name: 'Admin User', dept: 'ADMIN', title: 'Platform Administrator', roles: ['ADMIN'] },
];

export async function seedRbac(em: EntityManager) {
  for (const [code, description] of PERMISSIONS) {
    await em.query(`INSERT INTO permissions (code, module, description) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING`, [code, code.split(':')[0], description]);
  }
  for (const r of ROLES) {
    await em.query(`INSERT INTO roles (code, name, description) VALUES ($1,$2,$3) ON CONFLICT (code) DO NOTHING`, [r.code, r.name, r.description]);
    await em.query(
      `INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p
       WHERE r.code = $1 AND p.code = ANY($2) ON CONFLICT DO NOTHING`,
      [r.code, r.permissions],
    );
  }
}

export async function seedOrganisation(em: EntityManager) {
  for (const [code, name] of DEPARTMENTS) {
    await em.query(`INSERT INTO departments (code, name) VALUES ($1,$2) ON CONFLICT (code) DO NOTHING`, [code, name]);
  }
  for (const [i, [name, description]] of THEMES.entries()) {
    await em.query(`INSERT INTO strategic_themes (name, description, display_order) VALUES ($1,$2,$3) ON CONFLICT (name) DO NOTHING`, [name, description, i]);
  }
  for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
    await em.query(`INSERT INTO system_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING`, [key, JSON.stringify(value)]);
  }
}

export async function seedUsers(em: EntityManager, password: string): Promise<Record<string, string>> {
  const hash = await argon2.hash(password);
  const ids: Record<string, string> = {};
  for (const u of DEMO_USERS) {
    const [row] = await em.query(
      `INSERT INTO users (email, password_hash, full_name, job_title, department_id)
       SELECT $1, $2, $3, $4, d.id FROM departments d WHERE d.code = $5
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
      [u.email, hash, u.name, u.title, u.dept],
    );
    ids[u.email] = row.id;
    await em.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, r.id FROM roles r WHERE r.code = ANY($2) ON CONFLICT DO NOTHING`,
      [row.id, ['EMPLOYEE', ...u.roles]],
    );
  }
  return ids;
}
