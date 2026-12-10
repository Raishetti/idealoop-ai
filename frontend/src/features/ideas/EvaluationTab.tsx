import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Check, ChevronDown, ChevronRight, Lock, RotateCw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AiMark, Banner, methodLabel, RatingBar, ReportStatusBanner, ScoreWithRange } from '@/components/ui/ai';
import { Badge, Button, Checkbox, Drawer, EmptyState, ErrorState, LoadingBlock, Modal, Panel, Select, Tabs, TextArea } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDateTime, titleCase } from '@/lib/format';
import { useCategories } from '@/lib/queries';
import type { IdeaDetail } from './types';

interface Reason { type: 'CATEGORY' | 'BASELINE' | 'COVERAGE' | 'MANUAL'; categoryCode?: string; role?: string; criterionCode?: string }
interface AgentSummary {
  runAgentId: string; agentSlug: string; name: string; agentVersion?: number; status: string; reasons: Reason[]; isMandatory: boolean; latencyMs?: number | null; failureReason: string | null;
  summary: string | null; strengths: string[] | null; concerns: string[] | null; risks: { risk: string; domain: string; severity: string; likelihood: string; mitigation: string }[] | null;
  recommendations: { title: string; detail: string; priority: string }[] | null; clarificationQuestions: string[] | null;
  criterionAssessments: { code: string; rating: number; rationale: string; evidence: string[]; assumptions: string[]; ungrounded?: boolean }[] | null;
  informationSufficiency: string | null; advisoryRecommendation?: string; effortEstimate: { personWeeksMin: number; personWeeksMax: number; costBand: string } | null;
  customFindings: Record<string, unknown> | null; criteriaRoles: Record<string, string> | null;
  model?: string | null; usedFallback?: boolean; attempts?: number; lastErrorCode?: string | null; usage?: { inputTokens: number; outputTokens: number; estimatedCost: number | null };
}
interface CriterionScore { code: string; name: string; isCovered: boolean; rating: number | null; score: number | null; weight: number; rationale: string; evidence: string[]; contributorCount: number; spread: number | null; hasConflict: boolean; specialistCovered: boolean; higherIsBetter: boolean; alignedThemes?: string[] }
export interface Evaluation {
  id: string; ideaVersionNumber: number; overallScore: number | null; scoreRange: { low: number; high: number } | null; confidence: string; reportStatus: string; reducedScope: boolean;
  clarityStatus: string; informationCompleteness: number | null; clarificationQuestions: string[]; summary: string; criteria: CriterionScore[]; strengths: string[]; weaknesses: string[];
  risks: { risk: string; domain: string; severity: string; likelihood: string; mitigation: string; raisedBy?: string[] }[]; recommendations: { title: string; detail: string; priority: string; sourceAgents?: string[] }[];
  effortEstimate: { personWeeksMin: number; personWeeksMax: number; costBand: string } | null; completeness: { agentCompletion: number; criterionCoverage: number; missing: { agent?: string; criterion?: string }[] };
  conflicts: { type: string; criterionCode?: string; riskDomain?: string; agents: string[]; detail: string; explanation?: string | null }[]; advisorySummary?: Record<string, number>;
  categories: { code: string; name: string; primary: boolean; confidence: number | null; source: string; rationale: string }[]; categoriesChangedSinceEvaluation: boolean;
  agents: AgentSummary[]; calculation: { criterion?: string; code?: string; contributors: { agentName: string; rating: number; authority: number; role: string; ungrounded: boolean }[] }[];
  provenance: { method: string; evaluationRunId: string | null; createdAt: string };
}
interface RunView { id: string; status: string; mode: string; trigger: string; autostartAt: string | null; modeUpgradedReason: string | null; excluded: { slug: string; name: string; reason: string }[]; agents: { runAgentId: string; agentSlug: string; name: string; status: string; reasons: Reason[]; isMandatory: boolean; latencyMs: number | null; model?: string; attempts?: number; usedFallback?: boolean }[]; estimate?: { llmCalls: number; estimatedCost: number | null; currency: string | null } }
interface AiStatus { job: { id: string; status: string; steps: { step: string; status: string }[] } | null; run: RunView | null }

const reasonText = (r: Reason) =>
  r.type === 'CATEGORY' ? `${titleCase(r.categoryCode ?? '')} (${(r.role ?? '').toLowerCase()})` : r.type === 'BASELINE' ? 'Baseline business view' : r.type === 'COVERAGE' ? `Covers ${titleCase(r.criterionCode ?? 'a criterion')}` : 'Chosen manually';

const advisoryLabel: Record<string, string> = { PROCEED: 'Proceed', PROCEED_WITH_CHANGES: 'Proceed with changes', NEEDS_MORE_INFO: 'Needs more information', NOT_RECOMMENDED: 'Not recommended' };

// ───────────── live run (S-12) ─────────────
export function useAiStatus(ideaId: string, active: boolean) {
  return useQuery({
    queryKey: ['idea', ideaId, 'ai-status'], queryFn: () => api.get<AiStatus>(`/ideas/${ideaId}/ai-status`), enabled: active,
    refetchInterval: (q) => (q.state.data?.job && ['PENDING', 'RUNNING'].includes(q.state.data.job.status)) || q.state.data?.run?.status === 'RUNNING' ? 1500 : false,
  });
}

function AgentChip({ status }: { status: string }) {
  const ring = status === 'RUNNING' ? 'border-marigold border-t-transparent ring-running' : status === 'SUCCEEDED' ? 'border-success bg-success-tint' : status === 'FAILED' ? 'border-danger bg-danger-tint' : 'border-line-strong';
  return (
    <span className={clsx('relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', ring)} aria-hidden>
      {status === 'SUCCEEDED' && <Check size={12} className="text-success" />}
      {status === 'FAILED' && <X size={12} className="text-danger" />}
    </span>
  );
}

export function AgentRunProgress({ ideaId, onDone }: { ideaId: string; onDone: () => void }) {
  const s = useAiStatus(ideaId, true);
  const { can } = useAuth();
  const toast = useToast();
  const canEvaluate = can('ai:evaluate');
  const startRun = useMutation({
    mutationFn: (runId: string) => api.post(`/evaluation-runs/${runId}/start`),
    onSuccess: () => { toast('success', 'Evaluation started'); void s.refetch(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const job = s.data?.job;
  const run = s.data?.run;
  const finished = job && !['PENDING', 'RUNNING'].includes(job.status) && run?.status !== 'RUNNING';
  useEffect(() => { if (finished) onDone(); }, [finished, onDone]);
  const steps = [
    { key: 'classify', label: 'Classify', done: !!run },
    { key: 'select', label: 'Select specialists', done: !!run && run.status !== 'PLANNED' },
    { key: 'specialists', label: 'Specialists', done: !!run && ['AGGREGATING', 'COMPLETED', 'PARTIAL', 'FAILED'].includes(run.status) },
    { key: 'combine', label: 'Combine', done: !!finished },
  ];
  const doneCount = run?.agents.filter((a) => ['SUCCEEDED', 'FAILED'].includes(a.status)).length ?? 0;
  return (
    <Panel variant="ai" title="The AI specialists are evaluating your idea" actions={<AiMark method="Live run" />}>
      <ol className="mb-4 flex flex-wrap gap-4" aria-label="Evaluation steps">
        {steps.map((st, i) => <li key={st.key} className={clsx('flex items-center gap-2 text-ui', st.done ? 'text-success' : 'text-ink-muted')}><span className="tnum">{i + 1}.</span>{st.label}{st.done && <Check size={14} aria-hidden />}</li>)}
      </ol>
      {run?.status === 'AWAITING_SELECTION' && (
        <Banner tone="info" title="Waiting for specialist confirmation" action={canEvaluate ? <Button size="sm" variant="primary" loading={startRun.isPending} onClick={() => startRun.mutate(run.id)}>Start with these specialists</Button> : undefined}>
          The categories were uncertain, so a committee member confirms which specialists run. It starts automatically{run.autostartAt ? ` at ${fmtDateTime(run.autostartAt)}` : ''} if nobody changes it.
        </Banner>
      )}
      <ul className="flex flex-col divide-y divide-line" aria-live="polite">
        {run?.agents.map((a) => (
          <li key={a.runAgentId} className="flex items-center gap-3 py-2">
            <AgentChip status={a.status} />
            <span className="flex-1"><span className="font-medium">{a.name}</span><span className="block text-small text-ink-muted">{a.reasons.map(reasonText).join(' · ')}</span></span>
            <span className="text-small text-ink-muted tnum">{a.status === 'SUCCEEDED' && a.latencyMs != null ? `${(a.latencyMs / 1000).toFixed(1)} s` : a.status === 'SUCCEEDED' ? 'Done' : a.status === 'FAILED' ? 'Failed' : a.status === 'RUNNING' ? 'Working…' : 'Waiting'}</span>
          </li>
        ))}
        {!run && <li className="py-2 text-ui text-ink-muted">Reading the idea and choosing categories…</li>}
      </ul>
      {run && <p className="mt-3 text-small text-ink-muted tnum">{doneCount} of {run.agents.length} specialists finished</p>}
    </Panel>
  );
}

// ───────────── evaluation tab (S-14) ─────────────
type SubTab = 'overview' | 'criteria' | 'specialists' | 'consolidated' | 'transparency';

export function EvaluationTab({ idea, live, onLiveDone }: { idea: IdeaDetail; live: boolean; onLiveDone: () => void }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const running = live || idea.status === 'SUBMITTED';
  const ev = useQuery({ queryKey: ['idea', idea.id, 'evaluation'], queryFn: () => api.get<Evaluation>(`/ideas/${idea.id}/evaluations/current`), enabled: !!idea.currentEvaluation && !running, retry: false });
  const [sub, setSub] = useState<SubTab>('overview');
  const [rerun, setRerun] = useState(false);
  const [cats, setCats] = useState(false);
  const [agent, setAgent] = useState<AgentSummary | null>(null);
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['idea', idea.id] });
    onLiveDone();
  };
  if (running) return <AgentRunProgress ideaId={idea.id} onDone={done} />;
  if (!idea.currentEvaluation) return <Panel><EmptyState title="Not evaluated yet" body={idea.status === 'DRAFT' ? 'Submit the idea to get feedback from the AI specialists.' : 'The evaluation will appear here.'} /></Panel>;
  if (ev.isLoading) return <LoadingBlock rows={6} />;
  if (ev.error) return <ErrorState error={ev.error} retry={() => void ev.refetch()} />;
  const e = ev.data!;
  const details = can('ai:execution_details');
  const failed = e.agents.filter((a) => a.status === 'FAILED');
  const canRerun = idea.allowedActions.includes('rerunEvaluation');
  const subTabs: { id: SubTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' }, { id: 'criteria', label: 'Criteria', count: e.criteria.length }, { id: 'specialists', label: 'Specialists', count: e.agents.length },
    { id: 'consolidated', label: 'Consolidated' }, ...(details ? [{ id: 'transparency' as const, label: 'Transparency' }] : []),
  ];
  const decided = ['APPROVED', 'REJECTED', 'PARKED', 'IN_IMPLEMENTATION', 'COMPLETED'].includes(idea.status);
  return (
    <div className="flex flex-col gap-4">
      <ReportStatusBanner status={e.reportStatus} reducedScope={e.reducedScope} missing={failed.map((a) => a.name)} uncovered={e.criteria.filter((c) => !c.specialistCovered).map((c) => c.name)}
        action={failed.length && idea.allowedActions.includes('retryAgent') ? <RetryButton ideaId={idea.id} runId={e.provenance.evaluationRunId!} agent={failed[0]!} /> : undefined} />
      {e.categoriesChangedSinceEvaluation && <Banner tone="info" title="Categories changed after this evaluation">Re-run the evaluation to use the new categories.</Banner>}
      {decided && <p className="text-small text-ink-muted">Evaluations are locked after the decision.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Evaluation sections" items={subTabs} value={sub} onChange={setSub} />
        <div className="flex gap-2">
          {idea.allowedActions.includes('changeCategories') && <Button size="sm" onClick={() => setCats(true)}>Change categories</Button>}
          {canRerun && <Button size="sm" icon={<RotateCw size={14} />} onClick={() => setRerun(true)}>Re-run evaluation</Button>}
        </div>
      </div>
      {sub === 'overview' && <Overview e={e} />}
      {sub === 'criteria' && <Criteria e={e} />}
      {sub === 'specialists' && <Specialists e={e} onOpen={setAgent} />}
      {sub === 'consolidated' && <Consolidated e={e} />}
      {sub === 'transparency' && e.provenance.evaluationRunId && <Transparency runId={e.provenance.evaluationRunId} ideaId={idea.id} />}
      <AgentDrawer agent={agent} onClose={() => setAgent(null)} criteria={e.criteria} />
      {rerun && <RerunDialog idea={idea} onClose={() => setRerun(false)} />}
      {cats && <CategoryDialog idea={idea} current={e.categories} onClose={() => setCats(false)} />}
    </div>
  );
}

function Overview({ e }: { e: Evaluation }) {
  const heuristic = e.reportStatus === 'HEURISTIC';
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {e.clarityStatus === 'NEEDS_CLARIFICATION' && e.clarificationQuestions.length > 0 && (
        <div className="lg:col-span-12">
          <Panel variant="ai" title="Add a few details to get a reliable evaluation" actions={<AiMark />}>
            <ol className="list-decimal pl-5 text-body">{e.clarificationQuestions.map((q) => <li key={q}>{q}</li>)}</ol>
          </Panel>
        </div>
      )}
      <div className="lg:col-span-5">
        <Panel variant={e.reportStatus === 'COMPLETE' ? 'ai' : 'provisional'} title="Overall assessment" actions={<AiMark method={methodLabel(e.provenance.method, e.agents.length)} />}>
          <ScoreWithRange score={e.overallScore} low={e.scoreRange?.low} high={e.scoreRange?.high} confidence={e.confidence} provisional={e.reportStatus !== 'COMPLETE'} />
          <dl className="mt-4 grid grid-cols-2 gap-3 text-small">
            {!heuristic && <div><dt className="text-ink-muted">Specialists finished</dt><dd className="font-medium tnum">{Math.round(e.completeness.agentCompletion * 100)}%</dd></div>}
            {!heuristic && <div><dt className="text-ink-muted">Criteria with a specialist view</dt><dd className="font-medium tnum">{Math.round(e.completeness.criterionCoverage * 100)}%</dd></div>}
            {e.informationCompleteness !== null && <div><dt className="text-ink-muted">Information in the idea</dt><dd className="font-medium tnum">{Math.round(e.informationCompleteness * 100)}%</dd></div>}
            {e.effortEstimate && <div><dt className="text-ink-muted">Effort estimate</dt><dd className="font-medium tnum">{e.effortEstimate.personWeeksMin}–{e.effortEstimate.personWeeksMax} person-weeks</dd></div>}
          </dl>
          <p className="mt-4 text-small text-ink-muted">Evaluated {fmtDateTime(e.provenance.createdAt)} on version {e.ideaVersionNumber}. {heuristic ? 'Rule-based estimate; no AI model was used.' : 'Advisory: people make the decision.'}</p>
        </Panel>
      </div>
      <div className="flex flex-col gap-4 lg:col-span-7">
        <Panel variant="ai" title="What the specialists say" actions={<AiMark />}>
          <p className="max-w-read text-body">{e.summary}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div><h4 className="mb-1 text-ui font-semibold text-success">Strengths</h4><ul className="list-disc pl-5 text-ui">{e.strengths.length ? e.strengths.map((s) => <li key={s}>{s}</li>) : <li className="list-none text-ink-muted">None noted</li>}</ul></div>
            <div><h4 className="mb-1 text-ui font-semibold text-warning">Weaknesses</h4><ul className="list-disc pl-5 text-ui">{e.weaknesses.length ? e.weaknesses.map((s) => <li key={s}>{s}</li>) : <li className="list-none text-ink-muted">None noted</li>}</ul></div>
          </div>
        </Panel>
        <Panel title="Categories">
          <div className="flex flex-wrap gap-2">
            {e.categories.map((c) => <span key={c.code} title={c.rationale}><Badge tone={c.primary ? 'pine' : 'neutral'}>{c.source === 'MANUAL' ? '👤 ' : ''}{c.name}{c.primary ? ' · primary' : ''}{c.confidence !== null ? ` · ${Math.round(c.confidence * 100)}%` : ''}</Badge></span>)}
          </div>
          {e.advisorySummary && Object.keys(e.advisorySummary).length > 0 && (
            <div className="mt-3 text-small text-ink-muted">Specialist advice: {Object.entries(e.advisorySummary).map(([k, v]) => `${advisoryLabel[k] ?? k} ${v}`).join(' · ')}</div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Criteria({ e }: { e: Evaluation }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Panel variant="ai" title="Criteria" actions={<AiMark />}>
      <ul className="flex flex-col divide-y divide-line">
        {e.criteria.map((c) => {
          const calc = e.calculation.find((x) => (x.criterion ?? x.code) === c.code);
          const isOpen = open === c.code;
          return (
            <li key={c.code} className="py-3">
              <button className="flex w-full items-start gap-3 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.code)}>
                {isOpen ? <ChevronDown size={16} className="mt-1" aria-hidden /> : <ChevronRight size={16} className="mt-1" aria-hidden />}
                <span className="flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.name}</span><span className="text-small text-ink-muted tnum">weight {c.weight}%</span>
                    {!c.higherIsBetter && <span className="text-small text-ink-muted">lower is better</span>}
                    {c.hasConflict && <Badge tone="warning">Specialists disagree</Badge>}
                    {!c.specialistCovered && <Badge tone="neutral">No specialist view</Badge>}
                  </span>
                  <span className="mt-1 block text-ui text-ink-muted">{c.rationale}</span>
                  {c.alignedThemes?.length ? <span className="mt-1 block text-small">Themes: {c.alignedThemes.join(', ')}</span> : null}
                </span>
                <RatingBar rating={c.rating} lowerIsBetter={!c.higherIsBetter} />
              </button>
              {isOpen && (
                <div className="ml-7 mt-3 rounded-panel border border-line p-3">
                  {calc?.contributors.length ? (
                    <table className="w-full text-small">
                      <thead><tr className="text-left text-ink-muted"><th className="py-1">Specialist</th><th>Role</th><th className="text-right">Rating</th><th className="text-right">Weight in this criterion</th></tr></thead>
                      <tbody>{calc.contributors.map((k) => <tr key={k.agentName} className="border-t border-line"><td className="py-1">{k.agentName}{k.ungrounded && <span className="ml-1 text-warning" title="No quote from the idea supported this rating">(not grounded)</span>}</td><td>{k.role.toLowerCase()}</td><td className="text-right tnum">{k.rating}</td><td className="text-right tnum">{k.authority}</td></tr>)}</tbody>
                    </table>
                  ) : <p className="text-small text-ink-muted">No specialist assessed this criterion.</p>}
                  {c.evidence.length > 0 && <div className="mt-2"><p className="text-small font-medium">Evidence quoted from the idea</p><ul className="mt-1 flex flex-col gap-1">{c.evidence.map((q) => <li key={q} className="border-l-2 border-line-strong pl-2 text-small italic">“{q}”</li>)}</ul></div>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-small text-ink-muted">Overall = weighted average of criterion scores (rating 1–5 mapped to 0–100, inverted for “lower is better”). Primary specialists count fully, supporting ones half; ratings without evidence from the idea count less.</p>
    </Panel>
  );
}

function Specialists({ e, onOpen }: { e: Evaluation; onOpen: (a: AgentSummary) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {e.agents.map((a) => (
        <button key={a.runAgentId} onClick={() => onOpen(a)} className={clsx('ai-rule flex flex-col gap-2 rounded-panel border border-line bg-surface p-3 text-left hover:border-marigold', a.status === 'FAILED' && 'provisional border-danger')}>
          <span className="flex items-center gap-2"><AgentChip status={a.status} /><span className="font-semibold">{a.name}</span>{a.isMandatory && <Lock size={12} className="text-ink-muted" aria-label="Protected" />}</span>
          <span className="text-small text-ink-muted">{a.reasons.map(reasonText).join(' · ')}</span>
          {a.status === 'FAILED' ? <span className="text-ui text-danger">{a.failureReason}</span> : <span className="line-clamp-3 text-ui">{a.summary}</span>}
          {a.criterionAssessments && <span className="flex flex-wrap gap-1">{a.criterionAssessments.map((c) => <Badge key={c.code} tone="ai">{titleCase(c.code)} {c.rating}</Badge>)}</span>}
          {a.advisoryRecommendation && <span className="text-small text-marigold-ink">Advice: {advisoryLabel[a.advisoryRecommendation]}</span>}
        </button>
      ))}
    </div>
  );
}

function AgentDrawer({ agent, onClose, criteria }: { agent: AgentSummary | null; onClose: () => void; criteria: CriterionScore[] }) {
  if (!agent) return null;
  const name = (code: string) => criteria.find((c) => c.code === code)?.name ?? titleCase(code);
  return (
    <Drawer open onClose={onClose} title={agent.name} width={720}>
      <div className="flex flex-col gap-4">
        <AiMark method={agent.agentVersion != null ? `Specialist · version ${agent.agentVersion}` : 'Specialist'} />
        <p className="text-small text-ink-muted">Selected because: {agent.reasons.map(reasonText).join(' · ')}</p>
        {agent.status === 'FAILED' ? <Banner tone="danger" title="This specialist did not finish">{agent.failureReason}{agent.lastErrorCode ? ` (${agent.lastErrorCode})` : ''}</Banner> : (
          <>
            <p className="text-body">{agent.summary}</p>
            {agent.criterionAssessments?.map((c) => (
              <div key={c.code} className="rounded-panel border border-line p-3">
                <div className="flex items-center justify-between"><span className="font-semibold">{name(c.code)} <span className="text-small font-normal text-ink-muted">({(agent.criteriaRoles?.[c.code] ?? '').toLowerCase()})</span></span><RatingBar rating={c.rating} /></div>
                <p className="mt-1 text-ui">{c.rationale}</p>
                {c.evidence.map((q) => <p key={q} className="mt-1 border-l-2 border-line-strong pl-2 text-small italic">“{q}”</p>)}
                {c.ungrounded && <p className="mt-1 text-small text-warning">No quote from the idea supported this rating, so it counts less.</p>}
                {c.assumptions.length > 0 && <p className="mt-1 text-small text-ink-muted">Assumes: {c.assumptions.join('; ')}</p>}
              </div>
            ))}
            {!!agent.concerns?.length && <div><h4 className="font-semibold">Concerns</h4><ul className="list-disc pl-5 text-ui">{agent.concerns.map((c) => <li key={c}>{c}</li>)}</ul></div>}
            {!!agent.risks?.length && <div><h4 className="font-semibold">Risks</h4><ul className="flex flex-col gap-1 text-ui">{agent.risks.map((r) => <li key={r.risk}><Badge tone={r.severity === 'HIGH' ? 'danger' : r.severity === 'MEDIUM' ? 'warning' : 'neutral'}>{r.severity.toLowerCase()}</Badge> {r.risk}. <span className="text-ink-muted">{r.mitigation}</span></li>)}</ul></div>}
            {!!agent.recommendations?.length && <div><h4 className="font-semibold">Recommendations</h4><ul className="flex flex-col gap-1 text-ui">{agent.recommendations.map((r) => <li key={r.title}><span className="font-medium">{r.title}:</span> {r.detail}</li>)}</ul></div>}
            {!!agent.clarificationQuestions?.length && <div><h4 className="font-semibold">Questions for the author</h4><ol className="list-decimal pl-5 text-ui">{agent.clarificationQuestions.map((q) => <li key={q}>{q}</li>)}</ol></div>}
            {agent.customFindings && Object.keys(agent.customFindings).filter((k) => k !== 'alignedThemes').length > 0 && (
              <div><h4 className="font-semibold">Specialist findings</h4><dl className="grid grid-cols-2 gap-2 text-ui">{Object.entries(agent.customFindings).filter(([k]) => k !== 'alignedThemes').map(([k, v]) => <div key={k}><dt className="text-small text-ink-muted">{titleCase(k.replace(/([A-Z])/g, ' $1'))}</dt><dd>{String(v)}</dd></div>)}</dl></div>
            )}
          </>
        )}
        {agent.model !== undefined && (
          <div className="rounded-panel border border-line bg-canvas p-3 text-small">
            <p className="font-semibold">Execution</p>
            <p>Model: {agent.model ?? '—'}{agent.usedFallback ? ' (fallback)' : ''} · attempts {agent.attempts} · {agent.latencyMs != null ? `${(agent.latencyMs / 1000).toFixed(1)} s` : '—'}</p>
            {agent.usage && <p className="tnum">Tokens {agent.usage.inputTokens} in / {agent.usage.outputTokens} out{agent.usage.estimatedCost !== null ? ` · estimated cost ${Number(agent.usage.estimatedCost).toFixed(4)}` : ''}</p>}
          </div>
        )}
      </div>
    </Drawer>
  );
}

function Consolidated({ e }: { e: Evaluation }) {
  return (
    <div className="flex flex-col gap-4">
      {e.conflicts.length > 0 && (
        <Panel title="Where specialists disagree" className="border-warning/50">
          <ul className="flex flex-col gap-3">{e.conflicts.map((c, i) => (
            <li key={i} className="text-ui"><span className="font-semibold">{c.criterionCode ? titleCase(c.criterionCode) : c.riskDomain ? `${c.riskDomain} risk` : 'Overall advice'}</span><span className="ml-2 text-small text-ink-muted">{c.detail}</span>{c.explanation && <p className="mt-1">{c.explanation}</p>}</li>
          ))}</ul>
          <p className="mt-2 text-small text-ink-muted">Risk takes the most cautious view; other criteria use the weighted average.</p>
        </Panel>
      )}
      <Panel variant="ai" title="Risk register" actions={<AiMark />}>
        {e.risks.length === 0 ? <p className="text-ui text-ink-muted">No risks were raised.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-ui">
            <thead><tr className="text-left text-small text-ink-muted"><th className="py-1">Risk</th><th>Area</th><th>Severity</th><th>Likelihood</th><th>Mitigation</th></tr></thead>
            <tbody>{e.risks.map((r) => <tr key={r.risk} className="border-t border-line align-top"><td className="py-2 pr-3">{r.risk}</td><td className="pr-3">{r.domain}</td><td className="pr-3"><Badge tone={r.severity === 'HIGH' ? 'danger' : r.severity === 'MEDIUM' ? 'warning' : 'neutral'}>{r.severity.toLowerCase()}</Badge></td><td className="pr-3">{r.likelihood.toLowerCase()}</td><td>{r.mitigation}</td></tr>)}</tbody>
          </table></div>
        )}
      </Panel>
      <Panel variant="ai" title="Recommendations" actions={<AiMark />}>
        {e.recommendations.length === 0 ? <p className="text-ui text-ink-muted">No recommendations.</p> : (
          <ul className="flex flex-col gap-3">{e.recommendations.map((r) => (
            <li key={r.title}><p className="font-semibold">{r.title} <Badge tone={r.priority === 'HIGH' ? 'warning' : 'neutral'}>{r.priority.toLowerCase()} priority</Badge></p><p className="text-ui">{r.detail}</p>{r.sourceAgents?.length ? <p className="text-small text-ink-muted">From: {r.sourceAgents.join(', ')}</p> : null}</li>
          ))}</ul>
        )}
      </Panel>
    </div>
  );
}

function Transparency({ runId, ideaId }: { runId: string; ideaId: string }) {
  const run = useQuery({ queryKey: ['run', runId], queryFn: () => api.get<RunView>(`/evaluation-runs/${runId}`) });
  if (run.isLoading) return <LoadingBlock />;
  if (run.error) return <ErrorState error={run.error} />;
  const r = run.data!;
  return (
    <div className="flex flex-col gap-4">
      <Panel title="How this run was planned">
        <p className="mb-3 text-ui">Mode: <strong>{r.mode.toLowerCase()}</strong> · trigger {r.trigger.toLowerCase().replace('_', ' ')} · status {r.status.toLowerCase()}{r.modeUpgradedReason ? ` · ${r.modeUpgradedReason}` : ''}{r.estimate ? ` · ${r.estimate.llmCalls} planned model calls` : ''}</p>
        <table className="w-full text-ui">
          <thead><tr className="text-left text-small text-ink-muted"><th className="py-1">Specialist</th><th>Why</th><th>Model</th><th className="text-right">Attempts</th><th className="text-right">Time</th><th>Status</th></tr></thead>
          <tbody>
            {r.agents.map((a) => <tr key={a.runAgentId} className="border-t border-line"><td className="py-1.5">{a.name}{a.isMandatory && ' 🔒'}</td><td className="text-small">{a.reasons.map(reasonText).join(' · ')}</td><td className="text-small">{a.model ?? '—'}{a.usedFallback ? ' (fallback)' : ''}</td><td className="text-right tnum">{a.attempts ?? '—'}</td><td className="text-right tnum">{a.latencyMs != null ? `${(a.latencyMs / 1000).toFixed(1)} s` : '—'}</td><td>{a.status.toLowerCase()}</td></tr>)}
            {r.excluded.map((x) => <tr key={x.slug} className="border-t border-line text-ink-muted"><td className="py-1.5">{x.name}</td><td colSpan={5} className="text-small">Not run: {x.reason}</td></tr>)}
          </tbody>
        </table>
      </Panel>
      <RunHistory ideaId={ideaId} />
    </div>
  );
}

function RetryButton({ ideaId, runId, agent }: { ideaId: string; runId: string; agent: AgentSummary }) {
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: () => api.post(`/evaluation-runs/${runId}/agents/${agent.runAgentId}/retry`),
    onSuccess: () => { toast('success', `Retrying ${agent.name}`); void qc.invalidateQueries({ queryKey: ['idea', ideaId] }); },
    onError: (e) => toast('error', errorText(e)),
  });
  return <Button size="sm" loading={m.isPending} onClick={() => m.mutate()}>Retry {agent.name}</Button>;
}

// ───────────── re-run and agent selection (S-14b) ─────────────
const REASONS = [
  { value: 'NEW_INFORMATION', label: 'New information' }, { value: 'INCORRECT_CATEGORY', label: 'Incorrect category' }, { value: 'AGENT_FAILURE', label: 'A specialist failed' },
  { value: 'MISSING_PERSPECTIVE', label: 'Missing perspective' }, { value: 'SUSPECTED_AI_ERROR', label: 'Suspected AI error' }, { value: 'OTHER', label: 'Other' },
];
interface Preview { mode: string; agents: { slug: string; name: string; reasons: Reason[]; isMandatory: boolean }[]; excluded: { slug: string; reason: string }[]; suggestedExtras: { slug: string; name: string }[]; limitExceeded: boolean; uncoveredCriteria: string[]; reducedScope: boolean; estimate: { llmCalls: number; estimatedCost: number | null; currency: string | null } }

function RerunDialog({ idea, onClose }: { idea: IdeaDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<'AUTOMATIC' | 'HYBRID'>('AUTOMATIC');
  const [reasonCode, setReasonCode] = useState('NEW_INFORMATION');
  const [reason, setReason] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [ack, setAck] = useState(false);
  const body = useMemo(() => ({ mode, removeAgents: mode === 'HYBRID' ? removed : undefined, addAgents: mode === 'HYBRID' ? added : undefined, acknowledgeCoverageGaps: ack || undefined }), [mode, removed, added, ack]);
  const preview = useQuery({ queryKey: ['preview', idea.id, body], queryFn: () => api.post<Preview>(`/ideas/${idea.id}/evaluation-runs/preview`, body), retry: false });
  const min = reasonCode === 'OTHER' ? 40 : 20;
  const start = useMutation({
    mutationFn: () => api.post(`/ideas/${idea.id}/evaluation-runs`, { ...body, reasonCode, reason, startImmediately: true }),
    onSuccess: () => { toast('success', 'Evaluation re-run started'); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const protectedRemoved = removed.length > 0 && preview.error;
  const p = preview.data;
  return (
    <Modal open onClose={onClose} title="Re-run evaluation" size="lg" busy={start.isPending}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={reason.trim().length < min || !p} loading={start.isPending} onClick={() => start.mutate()}>Start evaluation</Button></>}>
      <div className="flex flex-col gap-4">
        <p className="text-ui text-ink-muted">The previous report is kept so you can compare. Re-runs are limited per reviewer per day.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Who chooses the specialists" value={mode} onChange={(e) => setMode(e.target.value as 'AUTOMATIC' | 'HYBRID')} options={[{ value: 'AUTOMATIC', label: 'Automatic (recommended plan)' }, { value: 'HYBRID', label: 'Adjust the recommended plan' }]} />
          <Select label="Reason" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} options={REASONS} />
        </div>
        <TextArea label="Explain the re-run" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} counter={{ value: reason.length, max: 500 }} helper={`At least ${min} characters. Shown in the run history.`} />
        {preview.isLoading && <LoadingBlock />}
        {protectedRemoved && <Banner tone="warning" title="Removing a protected specialist leaves criteria uncovered">{errorText(preview.error)}<div className="mt-2"><Checkbox label="I understand the report will be marked reduced scope" checked={ack} onChange={(e) => setAck(e.target.checked)} /></div></Banner>}
        {p && (
          <div className="rounded-panel border border-line">
            <p className="border-b border-line px-3 py-2 text-ui font-semibold">Specialists in this run ({p.agents.length})</p>
            <ul className="divide-y divide-line">
              {p.agents.map((a) => (
                <li key={a.slug} className="flex items-center gap-3 px-3 py-2">
                  {mode === 'HYBRID' ? <input type="checkbox" aria-label={`Include ${a.name}`} checked onChange={() => setRemoved((r) => [...r, a.slug])} className="accent-pine" /> : <Check size={14} className="text-success" aria-hidden />}
                  <span className="flex-1">{a.name}{a.isMandatory && <Lock size={12} className="ml-1 inline text-ink-muted" aria-label="Protected" />}<span className="block text-small text-ink-muted">{a.reasons.map(reasonText).join(' · ')}</span></span>
                </li>
              ))}
              {mode === 'HYBRID' && removed.map((s) => <li key={s} className="flex items-center gap-3 px-3 py-2 text-ink-muted"><input type="checkbox" aria-label={`Include ${s}`} checked={false} onChange={() => setRemoved((r) => r.filter((x) => x !== s))} className="accent-pine" /><span className="line-through">{s}</span></li>)}
            </ul>
            {mode === 'HYBRID' && p.suggestedExtras.length > 0 && (
              <div className="border-t border-line px-3 py-2"><p className="mb-1 text-small font-medium">Suggested extras</p>{p.suggestedExtras.map((x) => <Checkbox key={x.slug} label={x.name} checked={added.includes(x.slug)} onChange={(e) => setAdded((a) => (e.target.checked ? [...a, x.slug] : a.filter((y) => y !== x.slug)))} />)}</div>
            )}
            <p className="border-t border-line px-3 py-2 text-small text-ink-muted">{p.estimate.llmCalls} model calls{p.estimate.estimatedCost !== null ? ` · estimated ${p.estimate.estimatedCost.toFixed(3)} ${p.estimate.currency ?? ''}` : ''}{p.limitExceeded ? ' · over the agent limit to keep mandatory coverage' : ''}{p.uncoveredCriteria.length ? ` · uncovered: ${p.uncoveredCriteria.join(', ')}` : ''}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

function CategoryDialog({ idea, current, onClose }: { idea: IdeaDetail; current: Evaluation['categories']; onClose: () => void }) {
  const all = useCategories();
  const qc = useQueryClient();
  const toast = useToast();
  const [picked, setPicked] = useState<string[]>(() => idea.categories.map((c) => c.id));
  const [primary, setPrimary] = useState<string>(() => idea.categories.find((c) => c.primary)?.id ?? '');
  const [reason, setReason] = useState('');
  const [rerun, setRerun] = useState(true);
  const m = useMutation({
    mutationFn: () => api.put(`/ideas/${idea.id}/categories`, { categories: picked.map((id) => ({ categoryId: id, isPrimary: id === primary })), reason, rerunEvaluation: rerun }),
    onSuccess: () => { toast('success', rerun ? 'Categories changed; evaluation re-run started' : 'Categories changed'); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const valid = picked.length >= 1 && picked.length <= 3 && picked.includes(primary) && reason.trim().length >= 10;
  return (
    <Modal open onClose={onClose} title="Change categories" busy={m.isPending}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>Save categories</Button></>}>
      <p className="mb-3 text-small text-ink-muted">Currently: {current.map((c) => c.name).join(', ') || 'none'}. Choose 1–3 and mark one as primary. The change is kept in the history.</p>
      <ul className="mb-4 grid gap-1 sm:grid-cols-2">
        {all.data?.map((c) => (
          <li key={c.id} className="flex items-center gap-2 rounded-control px-2 py-1 hover:bg-canvas">
            <input type="checkbox" id={`cat-${c.id}`} checked={picked.includes(c.id)} disabled={!picked.includes(c.id) && picked.length >= 3} className="accent-pine"
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
            <label htmlFor={`cat-${c.id}`} className="flex-1 text-ui">{c.name}</label>
            {picked.includes(c.id) && <label className="flex items-center gap-1 text-small"><input type="radio" name="primary" checked={primary === c.id} onChange={() => setPrimary(c.id)} className="accent-pine" />primary</label>}
          </li>
        ))}
      </ul>
      <TextArea label="Reason" required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} helper="At least 10 characters." />
      <div className="mt-3"><Checkbox label="Re-run the evaluation now" checked={rerun} onChange={(e) => setRerun(e.target.checked)} /></div>
    </Modal>
  );
}

/** Evaluation runs with trigger, requester and reason; visible to everyone who can see the idea (AC-25.3, D-14). */
export function RunHistory({ ideaId }: { ideaId: string }) {
  const runs = useQuery({ queryKey: ['idea', ideaId, 'runs'], queryFn: () => api.get<{ id: string; trigger: string; mode: string; status: string; reportStatus: string | null; createdAt: string; rerunReasonCode: string | null; overrideReason: string | null; requestedBy: { fullName: string } | null }[]>(`/ideas/${ideaId}/evaluation-runs`) });
  return (
    <Panel title="Evaluation runs">
      {runs.isLoading ? <LoadingBlock /> : runs.error ? <ErrorState error={runs.error} /> : (
        <ul className="flex flex-col divide-y divide-line">{runs.data!.map((x) => (
          <li key={x.id} className="py-2 text-ui"><span className="font-medium">{fmtDateTime(x.createdAt)}</span> · {x.trigger.toLowerCase().replace('_', ' ')} · {x.mode.toLowerCase()} · {(x.reportStatus ?? x.status).toLowerCase()}{x.requestedBy ? ` · by ${x.requestedBy.fullName}` : ''}{x.overrideReason && <p className="text-small text-ink-muted">Reason ({titleCase(x.rerunReasonCode ?? '')}): {x.overrideReason}</p>}</li>
        ))}</ul>
      )}
    </Panel>
  );
}
