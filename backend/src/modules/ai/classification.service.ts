import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { SettingsService } from '../../core/settings.service';
import { EmbeddingsService, cosine } from './embeddings.service';
import { lexicalSimilarities } from './engine/lexical';
import { fullText } from './engine/text';
import { AllModelsFailedError, ModelGatewayService } from './models/model-gateway.service';
import { IdeaForPrompt, classificationPrompt } from './prompts';
import { AiRegistryService, CategoryRow } from './registry.service';
import { CategoryClassification } from './schemas';

export interface ClassifiedCategory {
  categoryId: string;
  code: string;
  name: string;
  confidence: number;
  signalScore: number;
  llmConfidence: number | null;
  rationale: string;
  isPrimary: boolean;
}

export interface ClassificationResult {
  status: 'CONFIDENT' | 'UNCERTAIN' | 'MANUAL';
  method: 'LLM' | 'SIGNALS_ONLY' | 'MANUAL';
  categories: ClassifiedCategory[];
  agentVersionId: string | null;
  modelId: string | null;
}

export interface IdeaForClassification extends IdeaForPrompt {
  id: string;
  versionNumber: number;
  departmentId: string;
  departmentCode: string;
  categoryHints: string[];
}

/** Two-stage classification (ai-orchestration-architecture §3, category-mapping CL-01…CL-08). */
@Injectable()
export class ClassificationService {
  private readonly logger = new Logger('Classification');
  private readonly categoryVectors = new Map<string, number[]>();

  constructor(
    private readonly ds: DataSource,
    private readonly registry: AiRegistryService,
    private readonly gateway: ModelGatewayService,
    private readonly embeddings: EmbeddingsService,
    private readonly settings: SettingsService,
  ) {}

  /** Active manual categories are honoured on automatic re-runs (§3.4). */
  async manualAssignments(ideaId: string, em: EntityManager = this.ds.manager): Promise<ClassifiedCategory[]> {
    return em.query(
      `SELECT c.id AS "categoryId", c.code, c.name, 1 AS confidence, 0 AS "signalScore", NULL AS "llmConfidence", a.rationale, a.is_primary AS "isPrimary"
       FROM idea_category_assignments a JOIN idea_categories c ON c.id = a.category_id WHERE a.idea_id = $1 AND a.is_active AND a.source = 'MANUAL'`,
      [ideaId],
    );
  }

  /** Category text changed: drop cached category embeddings. */
  invalidateCategoryVectors() {
    this.categoryVectors.clear();
  }

  private async signals(idea: IdeaForClassification, cats: CategoryRow[]): Promise<Map<string, number>> {
    const text = fullText(idea);
    const title = idea.title.toLowerCase();
    const lower = text.toLowerCase();
    let sem = new Map<string, number>();
    const ideaVec = await this.embeddings.embed(text);
    if (ideaVec) {
      for (const c of cats) {
        const key = `${c.code}:${c.description}`;
        let v = this.categoryVectors.get(key);
        if (!v) {
          v = (await this.embeddings.embed(`${c.name}. ${c.description} ${c.keywords.join(', ')}`))!;
          this.categoryVectors.set(key, v);
        }
        sem.set(c.code, Math.max(0, Math.min(1, (cosine(ideaVec, v) - 0.1) / 0.4)));
      }
    } else {
      const lex = lexicalSimilarities(text, cats.map((c) => ({ id: c.code, text: `${c.name} ${c.description} ${c.keywords.join(' ')}` })));
      sem = new Map([...lex].map(([k, v]) => [k, Math.min(1, v / 0.3)]));
    }
    const out = new Map<string, number>();
    for (const c of cats) {
      const has = (hay: string, k: string) => new RegExp(`(?<![a-z0-9])${k.toLowerCase().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:s|es)?(?![a-z0-9])`).test(hay);
      const hits = c.keywords.reduce((n, k) => n + (has(lower, k) ? (has(title, k) ? 2 : 1) : 0), 0);
      const kw = Math.min(1, hits / 3);
      const prior = Math.min(0.3, Number(c.departmentPriors[idea.departmentCode] ?? 0));
      const hint = idea.categoryHints.includes(c.id) ? 0.1 : 0;
      out.set(c.code, Math.round(Math.min(1, 0.5 * (sem.get(c.code) ?? 0) + 0.3 * kw + prior + hint) * 1000) / 1000);
    }
    return out;
  }

  async classify(idea: IdeaForClassification, opts: { forceReclassify?: boolean; llmAllowed: boolean; ideaId?: string }): Promise<ClassificationResult> {
    if (!opts.forceReclassify) {
      const manual = await this.manualAssignments(idea.id);
      if (manual.length) return { status: 'MANUAL', method: 'MANUAL', categories: manual, agentVersionId: null, modelId: null };
    }
    const cats = await this.registry.categories();
    const signal = await this.signals(idea, cats);
    const llm = new Map<string, { confidence: number; rationale: string }>();
    let agentVersionId: string | null = null;
    let modelId: string | null = null;
    const classifier = opts.llmAllowed ? await this.registry.systemAgent('category-classifier') : null;
    if (classifier) {
      const { chain } = await this.registry.availableChain(classifier);
      if (chain.length) {
        const codes = new Set(cats.map((c) => c.code));
        const prompt = classificationPrompt(idea, cats, classifier.instructions);
        try {
          const res = await this.gateway.call({
            purpose: 'CLASSIFICATION', chain, ...prompt, schemaName: 'category_classification', schema: CategoryClassification,
            semanticCheck: (o) => o.categories.filter((c) => !codes.has(c.code)).map((c) => `unknown category code ${c.code}`),
            temperature: classifier.modelParams.temperature ?? 0, maxOutputTokens: classifier.modelParams.maxOutputTokens ?? 600,
            timeoutMs: classifier.timeoutMs, maxRetries: classifier.maxRetries, ideaId: idea.id,
          });
          for (const c of res.output.categories) llm.set(c.code, { confidence: c.confidence, rationale: c.rationale });
          agentVersionId = classifier.versionId;
          modelId = res.modelId;
        } catch (e) {
          if (!(e instanceof AllModelsFailedError)) throw e;
          this.logger.warn(`Classifier unavailable for ${idea.referenceCode}; using signals only`);
        }
      }
    }
    const useLlm = agentVersionId !== null;
    const w = await this.settings.get('classification.llm_weight');
    const scored = cats
      .map((c) => {
        const s = signal.get(c.code) ?? 0;
        const l = llm.get(c.code);
        const confidence = useLlm ? w * (l?.confidence ?? 0) + (1 - w) * s : s;
        const rationale = l?.rationale ?? `Signals: ${s >= 0.3 ? 'related wording and department' : 'weak match'} (score ${s.toFixed(2)}).`;
        return { categoryId: c.id, code: c.code, name: c.name, confidence: Math.round(confidence * 1000) / 1000, signalScore: s, llmConfidence: l?.confidence ?? null, rationale, isPrimary: false, defaults: c.defaultForDepartmentIds };
      })
      .sort((a, b) => b.confidence - a.confidence);
    const threshold = await this.settings.get('classification.include_threshold');
    const max = await this.settings.get('classification.max_categories');
    let chosen = scored.filter((c) => c.confidence >= threshold).slice(0, max);
    const [a, b] = scored;
    const uncertain = !chosen.length || (b && a.confidence - b.confidence < 0.1 && a.confidence < 0.7 && b.confidence < 0.7);
    if (uncertain) {
      const dept = scored.find((c) => c.defaults.includes(idea.departmentId));
      chosen = [...new Map([a, b, dept].filter(Boolean).map((c) => [c!.code, c!])).values()].slice(0, max);
    }
    chosen.forEach((c, i) => (c.isPrimary = i === 0));
    return {
      status: uncertain ? 'UNCERTAIN' : 'CONFIDENT',
      method: useLlm ? 'LLM' : 'SIGNALS_ONLY',
      categories: chosen.map(({ defaults: _d, ...c }) => c),
      agentVersionId,
      modelId,
    };
  }

  /** Replaces active AI assignments (manual ones are kept); history stays (append-only apart from is_active). */
  async persist(em: EntityManager, ideaId: string, versionNumber: number, result: ClassificationResult, runId: string | null) {
    // Re-used or manual assignments are already stored; only fresh AI classifications are written.
    if (result.status === 'MANUAL' || result.method === 'MANUAL') return;
    await em.query(`UPDATE idea_category_assignments SET is_active = false, deactivated_at = now() WHERE idea_id = $1 AND is_active AND source = 'AI'`, [ideaId]);
    for (const c of result.categories) {
      await em.query(
        `INSERT INTO idea_category_assignments (idea_id, category_id, idea_version_number, source, is_primary, confidence, signal_score, llm_confidence, rationale, method, evaluation_run_id, agent_version_id, model_id)
         VALUES ($1,$2,$3,'AI',$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [ideaId, c.categoryId, versionNumber, c.isPrimary, c.confidence, c.signalScore, c.llmConfidence, c.rationale.slice(0, 500), result.method, runId, result.agentVersionId, result.modelId],
      );
    }
  }
}
