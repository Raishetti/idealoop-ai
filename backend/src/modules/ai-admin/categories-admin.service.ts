import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { Errors } from '../../common/errors';
import { AuditService } from '../../core/audit.service';
import { ClassificationService } from '../ai/classification.service';
import { CategoryAgentsDto, CreateCategoryDto, UpdateCategoryDto } from './ai-admin.dto';
import { coverageGaps } from './coverage';

const CATEGORY_SELECT = `
  SELECT c.id, c.code, c.name, c.description, c.keywords, c.department_priors AS "departmentPriors", c.selection_mode AS "selectionMode",
         c.mandatory_criteria AS "mandatoryCriteria", c.is_active AS "isActive", c.display_order AS "displayOrder", c.updated_at AS "updatedAt",
         COALESCE((SELECT json_agg(json_build_object('agentId', a.id, 'slug', a.slug, 'name', a.name, 'role', m.role, 'agentStatus', a.status) ORDER BY m.role, a.name)
                   FROM ai_agent_categories m JOIN ai_agents a ON a.id = m.agent_id WHERE m.category_id = c.id), '[]') AS agents,
         (SELECT count(DISTINCT idea_id)::int FROM idea_category_assignments x WHERE x.category_id = c.id) AS "ideaCount"
  FROM idea_categories c`;

/** Category registry and agent mappings (api-design §3.14, agent-model-management §6). */
@Injectable()
export class CategoriesAdminService {
  constructor(
    private readonly ds: DataSource,
    private readonly audit: AuditService,
    private readonly classification: ClassificationService,
  ) {}

  /** Active categories for everyone (submitter hints and display). */
  async publicList() {
    return this.ds.query(`SELECT id, code, name, description FROM idea_categories WHERE is_active ORDER BY display_order, name`);
  }

  async list() {
    const rows = await this.ds.query(`${CATEGORY_SELECT} ORDER BY c.display_order, c.name`);
    const gaps = await coverageGaps(this.ds);
    return rows.map((r: { code: string }) => ({ ...r, coverageGaps: gaps.filter((g) => g.categoryCode === r.code).map((g) => g.criterionCode) }));
  }

  private async one(id: string, em: Pick<EntityManager, 'query'> = this.ds) {
    const [c] = await em.query(`${CATEGORY_SELECT} WHERE c.id = $1`, [id]);
    if (!c) throw Errors.notFound('Category');
    return c;
  }

  private async view(id: string) {
    const c = await this.one(id);
    const gaps = await coverageGaps(this.ds, { categoryIds: [id] });
    return { ...c, coverageGaps: gaps.map((g) => g.criterionCode) };
  }

  private async checkCriteria(codes: string[] | undefined) {
    if (!codes?.length) return;
    const rows: { code: string }[] = await this.ds.query(`SELECT code FROM evaluation_criteria WHERE is_active AND code = ANY($1)`, [codes]);
    const missing = codes.filter((c) => !rows.some((r) => r.code === c));
    if (missing.length) throw Errors.validation(`Unknown or inactive criteria: ${missing.join(', ')}.`, missing.map((m) => ({ field: 'mandatoryCriteria', issue: m })));
  }

  private static checkPriors(priors: Record<string, number> | undefined) {
    if (!priors) return;
    for (const [k, v] of Object.entries(priors)) {
      if (!/^[A-Z][A-Z0-9_]{1,20}$/.test(k) || typeof v !== 'number' || v < 0 || v > 1) {
        throw Errors.validation('Department priors map department codes to weights between 0 and 1.', [{ field: `departmentPriors.${k}`, issue: 'invalid' }]);
      }
    }
  }

  async create(dto: CreateCategoryDto, user: AuthUser) {
    await this.checkCriteria(dto.mandatoryCriteria);
    CategoriesAdminService.checkPriors(dto.departmentPriors);
    const id = await this.ds.transaction(async (em) => {
      const [dup] = await em.query(`SELECT 1 FROM idea_categories WHERE code = $1 OR lower(name) = lower($2)`, [dto.code, dto.name]);
      if (dup) throw Errors.conflict('CATEGORY_EXISTS', 'A category with this code or name already exists.');
      // New categories start inactive: they need at least one mandatory or default agent before classification may use them.
      const [c] = await em.query(
        `INSERT INTO idea_categories (code, name, description, keywords, department_priors, selection_mode, mandatory_criteria, is_active, display_order, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,false,$8,$9,$9) RETURNING id`,
        [dto.code, dto.name, dto.description, dto.keywords ?? [], JSON.stringify(dto.departmentPriors ?? {}), dto.selectionMode ?? 'AUTOMATIC', dto.mandatoryCriteria ?? [], dto.displayOrder ?? 100, user.id],
      );
      await this.audit.log(em, { actorId: user.id, action: 'AI_CATEGORY_CREATED', entityType: 'idea_category', entityId: c.id, after: dto });
      return c.id as string;
    });
    this.classification.invalidateCategoryVectors();
    return this.view(id);
  }

  async update(id: string, dto: UpdateCategoryDto, user: AuthUser) {
    await this.checkCriteria(dto.mandatoryCriteria);
    CategoriesAdminService.checkPriors(dto.departmentPriors);
    await this.ds.transaction(async (em) => {
      const before = await this.one(id, em);
      if (dto.isActive === true && !before.isActive) {
        const usable = (before.agents as { role: string; agentStatus: string }[]).some((a) => a.role !== 'OPTIONAL' && a.agentStatus === 'ACTIVE');
        if (!usable) throw Errors.rule('CATEGORY_NEEDS_AGENTS', 'Map at least one active agent as mandatory or default before activating this category.');
      }
      if (dto.name) {
        const [dup] = await em.query(`SELECT 1 FROM idea_categories WHERE lower(name) = lower($2) AND id <> $1`, [id, dto.name]);
        if (dup) throw Errors.conflict('CATEGORY_EXISTS', 'Another category already uses this name.');
      }
      await em.query(
        `UPDATE idea_categories SET name = COALESCE($2, name), description = COALESCE($3, description), keywords = COALESCE($4, keywords),
                department_priors = COALESCE($5, department_priors), selection_mode = COALESCE($6::selection_mode, selection_mode),
                mandatory_criteria = COALESCE($7, mandatory_criteria), display_order = COALESCE($8, display_order), is_active = COALESCE($9, is_active),
                updated_by = $10, updated_at = now() WHERE id = $1`,
        [id, dto.name ?? null, dto.description ?? null, dto.keywords ?? null, dto.departmentPriors ? JSON.stringify(dto.departmentPriors) : null, dto.selectionMode ?? null,
          dto.mandatoryCriteria ?? null, dto.displayOrder ?? null, dto.isActive ?? null, user.id],
      );
      const plain = { name: before.name, description: before.description, keywords: before.keywords, selectionMode: before.selectionMode, mandatoryCriteria: before.mandatoryCriteria, isActive: before.isActive };
      await this.audit.log(em, { actorId: user.id, action: 'AI_CATEGORY_UPDATED', entityType: 'idea_category', entityId: id, before: plain, after: dto });
    });
    this.classification.invalidateCategoryVectors();
    return this.view(id);
  }

  async remove(id: string, user: AuthUser) {
    await this.ds.transaction(async (em) => {
      const c = await this.one(id, em);
      const [used] = await em.query(`SELECT 1 FROM idea_category_assignments WHERE category_id = $1 LIMIT 1`, [id]);
      if (used) throw Errors.conflict('CATEGORY_IN_USE', 'Ideas have been assigned to this category. Deactivate it instead.');
      await em.query(`DELETE FROM idea_categories WHERE id = $1`, [id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_CATEGORY_DELETED', entityType: 'idea_category', entityId: id, before: { code: c.code, name: c.name } });
    });
    this.classification.invalidateCategoryVectors();
  }

  async setAgents(id: string, dto: CategoryAgentsDto, user: AuthUser) {
    const ids = dto.agents.map((a) => a.agentId);
    if (new Set(ids).size !== ids.length) throw Errors.validation('Each agent can be mapped once.', [{ field: 'agents', issue: 'duplicate agent' }]);
    const gaps = await this.ds.transaction(async (em) => {
      const c = await this.one(id, em);
      const agents: { id: string; status: string; kind: string; name: string }[] = await em.query(`SELECT id, status, kind, name FROM ai_agents WHERE id = ANY($1)`, [ids]);
      const problems = ids.flatMap((aid) => {
        const a = agents.find((x) => x.id === aid);
        if (!a) return [{ field: aid, issue: 'agent not found' }];
        if (a.status === 'ARCHIVED') return [{ field: a.name, issue: 'agent is archived' }];
        if (a.kind !== 'EVALUATOR') return [{ field: a.name, issue: 'only evaluator agents can be mapped to categories' }];
        return [];
      });
      if (problems.length) throw Errors.validation('Some agents cannot be mapped.', problems);
      if (c.isActive && !dto.agents.some((a) => a.role !== 'OPTIONAL')) throw Errors.rule('CATEGORY_NEEDS_AGENTS', 'An active category needs at least one mandatory or default agent.');
      const before = c.agents;
      await em.query(`DELETE FROM ai_agent_categories WHERE category_id = $1`, [id]);
      for (const a of dto.agents) await em.query(`INSERT INTO ai_agent_categories (category_id, agent_id, role, created_by) VALUES ($1,$2,$3,$4)`, [id, a.agentId, a.role, user.id]);
      await em.query(`UPDATE idea_categories SET updated_by = $2, updated_at = now() WHERE id = $1`, [id, user.id]);
      await this.audit.log(em, { actorId: user.id, action: 'AI_CATEGORY_AGENTS_SET', entityType: 'idea_category', entityId: id, before, after: dto.agents });
      return coverageGaps(em, { categoryIds: [id] });
    });
    const inactive = (await this.one(id)).agents.filter((a: { agentStatus: string }) => a.agentStatus !== 'ACTIVE');
    return {
      category: await this.view(id),
      warnings: [
        ...gaps.map((g) => ({ code: 'MANDATORY_CRITERION_UNCOVERED', message: `No mapped active agent covers ${g.criterionCode} as a primary criterion. Coverage fill will add an agent on each run.`, criterionCode: g.criterionCode })),
        ...inactive.map((a: { name: string }) => ({ code: 'AGENT_INACTIVE', message: `${a.name} is not active and will not be selected.`, criterionCode: null })),
      ],
    };
  }

  /** Categories × agents (roles) and categories × criteria (covered by a PRIMARY active agent), with gaps flagged. */
  async matrix() {
    const categories = await this.ds.query(`SELECT id, code, name, is_active AS "isActive", mandatory_criteria AS "mandatoryCriteria" FROM idea_categories ORDER BY display_order, name`);
    const agents = await this.ds.query(`SELECT id, slug, name, status FROM ai_agents WHERE kind = 'EVALUATOR' AND status <> 'ARCHIVED' ORDER BY priority DESC, name`);
    const criteria = await this.ds.query(`SELECT code, name FROM evaluation_criteria WHERE is_active ORDER BY display_order`);
    const roles = await this.ds.query(`SELECT category_id AS "categoryId", agent_id AS "agentId", role FROM ai_agent_categories`);
    const primaries: { agent_id: string; criterion_code: string }[] = await this.ds.query(
      `SELECT a.id AS agent_id, c.criterion_code FROM ai_agents a JOIN ai_agent_evaluation_criteria c ON c.agent_version_id = a.current_version_id WHERE a.status = 'ACTIVE' AND c.role = 'PRIMARY'`,
    );
    const coverage = categories.map((cat: { id: string; code: string; mandatoryCriteria: string[] }) => {
      const mapped = roles.filter((r: { categoryId: string; role: string }) => r.categoryId === cat.id && r.role !== 'OPTIONAL').map((r: { agentId: string }) => r.agentId);
      return {
        categoryId: cat.id,
        criteria: criteria.map((cr: { code: string }) => {
          const by = primaries.filter((p) => p.criterion_code === cr.code && mapped.includes(p.agent_id)).map((p) => p.agent_id);
          const mandatory = cat.mandatoryCriteria.includes(cr.code);
          return { code: cr.code, coveredBy: by, mandatory, gap: mandatory && by.length === 0 };
        }),
      };
    });
    return { categories, agents, criteria, roles, coverage };
  }
}
