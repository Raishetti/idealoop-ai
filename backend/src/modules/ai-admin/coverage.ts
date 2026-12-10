import { EntityManager } from 'typeorm';

export interface CoverageGap {
  categoryCode: string;
  categoryName: string;
  criterionCode: string;
}

/**
 * Mandatory criteria of active categories that no ACTIVE agent mapped as MANDATORY or DEFAULT covers as PRIMARY
 * (agent-model-management §6). `excludeAgentId` simulates the agent being deactivated; `override` simulates new mappings.
 */
export async function coverageGaps(
  em: Pick<EntityManager, 'query'>,
  opts: { categoryIds?: string[]; excludeAgentId?: string; override?: { categoryId: string; agents: { agentId: string; role: string }[] } } = {},
): Promise<CoverageGap[]> {
  const cats: { id: string; code: string; name: string; mandatory_criteria: string[] }[] = await em.query(
    `SELECT id, code, name, mandatory_criteria FROM idea_categories WHERE is_active ${opts.categoryIds ? 'AND id = ANY($1)' : ''}`,
    opts.categoryIds ? [opts.categoryIds] : [],
  );
  const mappings: { category_id: string; agent_id: string; role: string }[] = await em.query(`SELECT category_id, agent_id, role FROM ai_agent_categories`);
  const primaries: { agent_id: string; criterion_code: string }[] = await em.query(
    `SELECT a.id AS agent_id, c.criterion_code FROM ai_agents a JOIN ai_agent_evaluation_criteria c ON c.agent_version_id = a.current_version_id
     WHERE a.status = 'ACTIVE' AND c.role = 'PRIMARY'`,
  );
  const covers = new Map<string, Set<string>>();
  for (const p of primaries) {
    if (p.agent_id === opts.excludeAgentId) continue;
    if (!covers.has(p.agent_id)) covers.set(p.agent_id, new Set());
    covers.get(p.agent_id)!.add(p.criterion_code);
  }
  const gaps: CoverageGap[] = [];
  for (const c of cats) {
    const mapped =
      opts.override?.categoryId === c.id
        ? opts.override.agents.filter((a) => a.role !== 'OPTIONAL').map((a) => a.agentId)
        : mappings.filter((m) => m.category_id === c.id && m.role !== 'OPTIONAL').map((m) => m.agent_id);
    for (const code of c.mandatory_criteria) {
      if (!mapped.some((id) => covers.get(id)?.has(code))) gaps.push({ categoryCode: c.code, categoryName: c.name, criterionCode: code });
    }
  }
  return gaps;
}
