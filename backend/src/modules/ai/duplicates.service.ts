import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NotificationsService } from '../../core/notifications.service';
import { SettingsService } from '../../core/settings.service';
import { EmbeddingsService } from './embeddings.service';
import { jaccard, lexicalSimilarities } from './engine/lexical';
import { AllModelsFailedError, ModelGatewayService } from './models/model-gateway.service';
import { IdeaForPrompt, duplicatePrompt } from './prompts';
import { AiRegistryService } from './registry.service';
import { DuplicateAdjudication } from './schemas';

interface Candidate {
  id: string;
  ref: string;
  title: string;
  description: string;
  status: string;
  cosine: number | null;
  lexical: number;
}

/**
 * Duplicate and overlap detection (ai-architecture §5, embedding-calibration.md).
 * Candidates: cosine ≥ related threshold OR glossary-lexical ≥ lexical threshold; top 5.
 * The LLM adjudicator classifies; without it a conservative rule applies and nothing is called a duplicate.
 */
@Injectable()
export class DuplicatesService {
  private readonly logger = new Logger('Duplicates');

  constructor(
    private readonly ds: DataSource,
    private readonly embeddings: EmbeddingsService,
    private readonly gateway: ModelGatewayService,
    private readonly registry: AiRegistryService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  async embedIdea(ideaId: string, version: number): Promise<number[] | null> {
    const [v] = await this.ds.query(`SELECT title, description FROM idea_versions WHERE idea_id = $1 AND version_number = $2`, [ideaId, version]);
    const text = EmbeddingsService.embeddingText(v.title, v.description);
    const vec = await this.embeddings.embed(text);
    if (!vec) return null;
    await this.ds.query(
      `INSERT INTO idea_embeddings (idea_id, idea_version_number, provider, model, dimensions, embedding, content_hash) VALUES ($1,$2,'local',$3,$4,$5::vector,$6)
       ON CONFLICT (idea_id, model) DO UPDATE SET idea_version_number = EXCLUDED.idea_version_number, embedding = EXCLUDED.embedding, content_hash = EXCLUDED.content_hash, dimensions = EXCLUDED.dimensions, created_at = now()`,
      [ideaId, version, this.embeddings.modelName, vec.length, `[${vec.join(',')}]`, EmbeddingsService.hash(text)],
    );
    return vec;
  }

  /** Candidate search shared by post-submission detection and the pre-submission check. */
  async candidates(text: string, vec: number[] | null, excludeIdeaId: string | null): Promise<{ method: 'EMBEDDING' | 'LEXICAL_FALLBACK'; list: Candidate[] }> {
    const pool: { id: string; reference_code: string; title: string; description: string; status: string }[] = await this.ds.query(
      `SELECT id, reference_code, title, description, status FROM ideas WHERE status NOT IN ('DRAFT','WITHDRAWN','MERGED') AND ($1::uuid IS NULL OR id <> $1)`,
      [excludeIdeaId],
    );
    const lex = lexicalSimilarities(text, pool.map((p) => ({ id: p.id, text: `${p.title}. ${p.description}` })));
    const cos = new Map<string, number>();
    if (vec) {
      const rows = await this.ds.query(
        `SELECT e.idea_id, 1 - (e.embedding <=> $1::vector) AS cos FROM idea_embeddings e JOIN ideas i ON i.id = e.idea_id
         WHERE e.model = $2 AND i.status NOT IN ('DRAFT','WITHDRAWN','MERGED') AND ($3::uuid IS NULL OR e.idea_id <> $3)`,
        [`[${vec.join(',')}]`, this.embeddings.modelName, excludeIdeaId],
      );
      for (const r of rows) cos.set(r.idea_id, Number(r.cos));
    }
    const related = await this.settings.get('duplicate.related_threshold');
    const lexT = await this.settings.get('duplicate.lexical_related_threshold');
    const max = await this.settings.get('duplicate.max_candidates');
    const list = pool
      .map((p) => ({ id: p.id, ref: p.reference_code, title: p.title, description: p.description, status: p.status, cosine: vec ? (cos.get(p.id) ?? null) : null, lexical: lex.get(p.id) ?? 0 }))
      .filter((c) => (c.cosine !== null && c.cosine >= related) || c.lexical >= lexT)
      .sort((a, b) => Math.max(b.cosine ?? 0, b.lexical * 1.4) - Math.max(a.cosine ?? 0, a.lexical * 1.4))
      .slice(0, max);
    return { method: vec ? 'EMBEDDING' : 'LEXICAL_FALLBACK', list };
  }

  /** Pre-submission check on unsaved text: no LLM, fast (FR-05, AC-06.1). */
  async similarCheck(title: string, description: string, excludeIdeaId: string | null) {
    const text = EmbeddingsService.embeddingText(title, description);
    const vec = await this.embeddings.embed(text);
    const { method, list } = await this.candidates(text, vec, excludeIdeaId);
    const dup = await this.settings.get('duplicate.potential_duplicate_threshold');
    return {
      method,
      model: vec ? this.embeddings.modelName : null,
      matches: list.map((c) => ({
        ideaId: c.id, referenceCode: c.ref, title: c.title, status: c.status,
        similarity: Math.round(Math.max(c.cosine ?? 0, c.lexical) * 100) / 100,
        relationship: c.cosine !== null && c.cosine >= dup ? 'POTENTIAL_DUPLICATE' : vec ? 'RELATED' : 'POSSIBLY_RELATED',
      })),
    };
  }

  /** Post-submission detection with adjudication; stores pairs and notifies owners. */
  async detect(ideaId: string, version: number, idea: IdeaForPrompt & { submitterId: string }, vec: number[] | null) {
    const text = EmbeddingsService.embeddingText(idea.title, idea.description);
    const { method, list } = await this.candidates(text, vec, ideaId);
    if (!list.length) return { method, stored: 0 };
    const dupT = await this.settings.get('duplicate.potential_duplicate_threshold');
    const supportT = await this.settings.get('duplicate.lexical_supporting_threshold');
    const lexT = await this.settings.get('duplicate.lexical_related_threshold');
    const relatedT = await this.settings.get('duplicate.related_threshold');

    let verdicts = new Map<string, { verdict: string; overlapSummary: string; sharedConcepts: string[]; differences: { aspect: string; thisIdea: string; otherIdea: string }[]; recommendedAction: string; rationale: string }>();
    let agentVersionId: string | null = null;
    let modelId: string | null = null;
    const adj = await this.registry.systemAgent('duplicate-adjudicator');
    if (adj) {
      const { chain } = await this.registry.availableChain(adj);
      if (chain.length) {
        try {
          const res = await this.gateway.call({
            purpose: 'DUPLICATE_ADJUDICATION', chain, ...duplicatePrompt(adj.instructions, idea, list.map((c) => ({ ref: c.ref, text: `Title: ${c.title}\nDescription: ${c.description}` }))),
            schemaName: 'duplicate_adjudication', schema: DuplicateAdjudication,
            semanticCheck: (o) => list.filter((c) => !o.pairs.some((p) => p.candidateRef === c.ref)).map((c) => `missing entry for candidate ${c.ref}`),
            temperature: adj.modelParams.temperature ?? 0, maxOutputTokens: adj.modelParams.maxOutputTokens ?? 2000, timeoutMs: adj.timeoutMs, maxRetries: adj.maxRetries, ideaId,
          });
          verdicts = new Map(res.output.pairs.map((p) => [p.candidateRef, p]));
          agentVersionId = adj.versionId;
          modelId = res.modelId;
        } catch (e) {
          if (!(e instanceof AllModelsFailedError)) throw e;
        }
      }
    }
    let stored = 0;
    const notify: string[] = [];
    for (const c of list) {
      const v = verdicts.get(c.ref);
      let relationship: 'POTENTIAL_DUPLICATE' | 'RELATED';
      let action: 'MERGE' | 'LINK' | 'KEEP_SEPARATE';
      let summary: string;
      let shared: string[];
      let differences: { aspect: string; ideaA: string; ideaB: string }[];
      let rationale: string;
      let verdict: string;
      const ideaIsA = ideaId < c.id;
      if (v) {
        if (v.verdict === 'UNRELATED') continue; // false positive (logged by the usage log)
        verdict = v.verdict;
        // Both signals must agree for a duplicate flag (guard rail).
        relationship = v.verdict === 'SAME_IDEA' && (c.cosine ?? 0) >= dupT ? 'POTENTIAL_DUPLICATE' : 'RELATED';
        action = relationship === 'POTENTIAL_DUPLICATE' ? (v.recommendedAction as typeof action) : v.recommendedAction === 'MERGE' ? 'LINK' : (v.recommendedAction as typeof action);
        summary = v.overlapSummary;
        shared = v.sharedConcepts;
        differences = v.differences.map((d) => ({ aspect: d.aspect, ideaA: ideaIsA ? d.thisIdea : d.otherIdea, ideaB: ideaIsA ? d.otherIdea : d.thisIdea }));
        rationale = v.rationale;
      } else {
        // Conservative rule without the adjudicator (embedding-calibration §Decision 3).
        const agree = c.lexical >= lexT || ((c.cosine ?? 0) >= relatedT && c.lexical >= supportT);
        if (!agree) continue;
        verdict = 'POSSIBLY_RELATED';
        relationship = 'RELATED';
        action = 'LINK';
        summary = 'Possibly related (lower-confidence match): similar wording was found, but no AI explanation is available. A reviewer should compare them.';
        shared = [];
        differences = [];
        rationale = 'Matched by text similarity only.';
      }
      const [a, b] = ideaIsA ? [ideaId, c.id] : [c.id, ideaId];
      const res = await this.ds.query(
        `INSERT INTO idea_similarities (idea_a_id, idea_b_id, cosine_similarity, lexical_overlap, relationship, verdict, overlap_summary, shared_concepts, differences, recommended_action, recommendation_rationale, method, agent_version_id, model_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (idea_a_id, idea_b_id) DO UPDATE SET cosine_similarity = EXCLUDED.cosine_similarity, lexical_overlap = EXCLUDED.lexical_overlap,
           relationship = EXCLUDED.relationship, verdict = EXCLUDED.verdict, overlap_summary = EXCLUDED.overlap_summary, shared_concepts = EXCLUDED.shared_concepts,
           differences = EXCLUDED.differences, recommended_action = EXCLUDED.recommended_action, recommendation_rationale = EXCLUDED.recommendation_rationale,
           method = EXCLUDED.method, agent_version_id = EXCLUDED.agent_version_id, model_id = EXCLUDED.model_id, updated_at = now()
         RETURNING (xmax = 0) AS inserted`,
        [a, b, Math.round((c.cosine ?? c.lexical) * 10000) / 10000, jaccard(text, `${c.title}. ${c.description}`), relationship, verdict, summary.slice(0, 1000), JSON.stringify(shared),
          JSON.stringify(differences), action, rationale.slice(0, 1000), v ? 'LLM' : method === 'EMBEDDING' ? 'EMBEDDING' : 'LEXICAL_FALLBACK', agentVersionId, modelId],
      );
      stored++;
      if (res[0]?.inserted) notify.push(c.ref);
    }
    if (notify.length) {
      await this.notifications.notify(this.ds.manager, {
        userIds: [idea.submitterId], type: 'DUPLICATE_FOUND', title: `Similar ideas found for ${idea.referenceCode}`, body: `Related: ${notify.join(', ')}`,
        entityType: 'idea', entityId: ideaId, linkPath: `/ideas/${ideaId}?tab=similar`,
      });
    }
    this.logger.debug(`${idea.referenceCode}: ${stored} similarity record(s) via ${verdicts.size ? 'adjudicator' : method}`);
    return { method, stored };
  }
}
