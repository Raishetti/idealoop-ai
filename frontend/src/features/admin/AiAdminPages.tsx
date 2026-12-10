import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AiMark, Banner, RatingBar } from '@/components/ui/ai';
import { AXIS, ChartPanel, GRID, SERIES } from '@/components/ui/chart';
import { Badge, Button, Checkbox, Drawer, EmptyState, ErrorState, LoadingBlock, Modal, PageHeader, Panel, Select, Stat, Tabs, TextArea, TextField } from '@/components/ui/primitives';
import { Pager, Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, fmtNum, fmtPct, titleCase } from '@/lib/format';

const CONTEXT = ['STRATEGIC_THEMES', 'SIMILAR_IDEAS', 'DEPARTMENT_PROFILE', 'CATEGORY_CONTEXT'];
interface ModelLite { id: string; displayName: string; status: string; availability: string; provider: { displayName: string; adapterType: string } }
const useModels = () => useQuery({ queryKey: ['admin', 'models'], queryFn: () => api.get<ModelLite[]>('/admin/ai/models') });
const useCriteriaList = () => useQuery({ queryKey: ['criteria-admin'], queryFn: () => api.get<{ items: { code: string; name: string; isActive: boolean }[] }>('/admin/evaluation-criteria').then((r) => r.items.filter((c) => c.isActive)) });

// ───────────── Agent dashboard and list (S-30, S-31) ─────────────
interface AgentRow { id: string; slug: string; name: string; kind: string; status: string; isBaseline: boolean; priority: number; currentVersion: number | null; draftVersion: number | null; primaryModel: string | null; categories: { code: string; name: string; role: string }[]; executions: number; avgLatencyMs: number | null; failureRate: number | null }
interface Dash { agents: { total: number; active: number; inactive: number; draft: number }; categories: { active: number; covered: number }; executions: { executions: number; failureRate: number | null; avgLatencyMs: number | null; p95LatencyMs: number | null }; fallback: { rate: number | null }; reports: Record<string, number>; topFailingAgents: { slug: string; name: string; executions: number; failures: number }[]; topFailingModels: { displayName: string; calls: number; failures: number }[]; note: string }

export function AiDashboardPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [kind, setKind] = useState<'EVALUATOR' | 'SYSTEM'>('EVALUATOR');
  const [creating, setCreating] = useState(false);
  const dash = useQuery({ queryKey: ['admin', 'ai-dashboard'], queryFn: () => api.get<Dash>('/admin/ai/dashboard'), enabled: can('admin:ai_agents') });
  const agents = useQuery({ queryKey: ['admin', 'agents', kind], queryFn: () => api.page<AgentRow>('/admin/ai/agents', { kind, pageSize: 50 }) });
  const d = dash.data;
  return (
    <>
      <PageHeader title="AI agents" subtitle="The specialists that evaluate ideas, and the system agents that classify, combine and suggest." actions={can('admin:ai_agents') && <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>New specialist</Button>} />
      {d && (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Active specialists" value={`${d.agents.active} of ${d.agents.total}`} hint={`${d.agents.inactive} inactive · ${d.agents.draft} draft`} />
          <Stat label="Categories covered" value={`${d.categories.covered} of ${d.categories.active}`} />
          <Stat label="Evaluations (30 days)" value={d.executions.executions} hint={d.executions.avgLatencyMs ? `avg ${(d.executions.avgLatencyMs / 1000).toFixed(1)} s · p95 ${((d.executions.p95LatencyMs ?? 0) / 1000).toFixed(1)} s` : 'No executions yet'} />
          <Stat label="Failure rate" value={fmtPct(d.executions.failureRate === null ? null : d.executions.failureRate * 100)} hint={`fallback model used ${fmtPct(d.fallback.rate === null ? null : d.fallback.rate * 100)}`} />
        </div>
      )}
      {d && (d.topFailingAgents.length > 0 || d.topFailingModels.length > 0) && (
        <Panel title="Needs attention" className="mb-5"><ul className="text-ui">{d.topFailingAgents.map((a) => <li key={a.slug}>{a.name}: {a.failures} of {a.executions} executions failed</li>)}{d.topFailingModels.map((m) => <li key={m.displayName}>{m.displayName}: {m.failures} of {m.calls} calls failed</li>)}</ul></Panel>
      )}
      <div className="mb-3"><Tabs label="Agent kind" value={kind} onChange={setKind} items={[{ id: 'EVALUATOR', label: 'Specialists' }, { id: 'SYSTEM', label: 'System agents' }]} /></div>
      <Table<AgentRow> caption="Agents" rowKey={(a) => a.id} rows={agents.data?.items} loading={agents.isLoading} error={agents.error} onRowClick={(a) => nav(`/admin/ai/agents/${a.id}`)}
        columns={[
          { key: 'name', header: 'Agent', cell: (a) => <span><span className="font-medium">{a.name}</span>{a.isBaseline && <Badge className="ml-2" tone="pine">Baseline</Badge>}<span className="block text-small text-ink-muted">{a.slug}</span></span> },
          { key: 'status', header: 'Status', cell: (a) => <Badge tone={a.status === 'ACTIVE' ? 'success' : a.status === 'DRAFT' ? 'info' : 'neutral'}>{titleCase(a.status)}</Badge> },
          { key: 'version', header: 'Version', cell: (a) => <span className="tnum">{a.currentVersion ? `v${a.currentVersion}` : '—'}{a.draftVersion ? <span className="text-small text-info"> · draft v{a.draftVersion}</span> : ''}</span> },
          { key: 'model', header: 'Primary model', cell: (a) => a.primaryModel ?? '—' },
          { key: 'cats', header: 'Categories', cell: (a) => <span className="flex flex-wrap gap-1">{a.categories.slice(0, 3).map((c) => <Badge key={c.code}>{c.name} · {c.role.toLowerCase()}</Badge>)}{a.categories.length > 3 && <Badge>+{a.categories.length - 3}</Badge>}</span> },
          { key: 'runs', header: 'Runs (30 d)', align: 'right', cell: (a) => a.executions },
          { key: 'fail', header: 'Failure rate', align: 'right', cell: (a) => (a.failureRate === null ? '—' : fmtPct(a.failureRate * 100)) },
        ]} />
      {d && <p className="mt-2 text-small text-ink-muted">{d.note}</p>}
      {creating && <CreateAgentDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateAgentDialog({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const models = useModels();
  const criteria = useCriteriaList();
  const [f, setF] = useState({ slug: '', name: '', responsibilities: '', systemInstructions: '', primaryModelId: '', priority: 50 });
  const [crit, setCrit] = useState<Record<string, 'PRIMARY' | 'SUPPORTING'>>({});
  const m = useMutation({
    mutationFn: () => api.post<{ id: string }>('/admin/ai/agents', { ...f, criteria: Object.entries(crit).map(([code, role]) => ({ code, role })) }),
    onSuccess: (r) => { toast('success', 'Specialist created as a draft. Test it, then publish.'); nav(`/admin/ai/agents/${r.id}`); },
    onError: (e) => toast('error', errorText(e)),
  });
  const valid = /^[a-z][a-z0-9-]{2,60}$/.test(f.slug) && f.name.length >= 3 && f.responsibilities.length >= 20 && f.systemInstructions.length >= 50 && f.primaryModelId && Object.keys(crit).length > 0;
  return (
    <Modal open onClose={onClose} title="New specialist" size="lg" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>Create draft</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: f.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') })} />
        <TextField label="Slug" required helper="Lowercase, numbers and dashes. Cannot change later." value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} />
        <div className="sm:col-span-2"><TextArea label="Responsibilities" required rows={2} helper="20–1000 characters: what this specialist judges." value={f.responsibilities} onChange={(e) => setF({ ...f, responsibilities: e.target.value })} /></div>
        <div className="sm:col-span-2"><TextArea label="Instructions" required rows={5} helper="50–8000 characters. Leave out the output format; the platform adds it." value={f.systemInstructions} onChange={(e) => setF({ ...f, systemInstructions: e.target.value })} /></div>
        <Select label="Primary model" required placeholder="Choose…" value={f.primaryModelId} onChange={(e) => setF({ ...f, primaryModelId: e.target.value })} options={(models.data ?? []).map((x) => ({ value: x.id, label: `${x.displayName} · ${x.provider.displayName}` }))} />
        <TextField label="Priority (1–100)" type="number" min={1} max={100} value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })} />
        <fieldset className="sm:col-span-2"><legend className="mb-1 text-ui font-medium">Criteria it assesses</legend>
          <div className="grid gap-1 sm:grid-cols-2">{criteria.data?.map((c) => (
            <div key={c.code} className="flex items-center justify-between gap-2 rounded-control px-2 py-1 hover:bg-canvas"><span className="text-ui">{c.name}</span>
              <select aria-label={`${c.name} role`} className="h-8 rounded-control border border-line-strong px-1 text-small" value={crit[c.code] ?? ''} onChange={(e) => setCrit((x) => { const n = { ...x }; if (e.target.value) n[c.code] = e.target.value as 'PRIMARY'; else delete n[c.code]; return n; })}>
                <option value="">Not assessed</option><option value="PRIMARY">Primary</option><option value="SUPPORTING">Supporting</option>
              </select></div>
          ))}</div>
        </fieldset>
      </div>
    </Modal>
  );
}

// ───────────── Agent configuration (S-32) ─────────────
interface VersionView { id: string; versionNumber: number; status: string; responsibilities: string; systemInstructions: string; contextSources: string[]; outputSchemaKey: string; customFindingsFields: { key: string; label: string; type: string; enumValues?: string[] }[]; modelParams: { temperature?: number; maxOutputTokens?: number }; timeoutMs: number; maxRetries: number; changeNote: string | null; publishedAt: string | null; publishedBy: string | null; primaryModel: { id: string; displayName: string }; fallbackModels: { id: string; displayName: string }[]; criteria: { code: string; role: string }[]; lastTest: { outcome: string; at: string; matchesConfig: boolean } | null }
interface AgentDetail { id: string; slug: string; name: string; description: string | null; kind: string; status: string; isBaseline: boolean; priority: number; categories: { name: string; role: string }[]; coverageFor: string[]; currentVersion: VersionView | null; draftVersion: VersionView | null }

export function AgentConfigPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const manage = can('admin:ai_agents');
  const q = useQuery({ queryKey: ['admin', 'agent', id], queryFn: () => api.get<AgentDetail>(`/admin/ai/agents/${id}`) });
  const [tab, setTab] = useState<'config' | 'test' | 'versions' | 'executions'>('config');
  const [publishing, setPublishing] = useState(false);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin', 'agent', id] }); void qc.invalidateQueries({ queryKey: ['admin', 'agents'] }); };
  const lifecycle = useMutation({
    mutationFn: (action: string) => api.post<{ warnings?: { message: string }[] }>(`/admin/ai/agents/${id}/${action}`, {}),
    onSuccess: (r, action) => { toast(r?.warnings?.length ? 'warning' : 'success', r?.warnings?.length ? r.warnings.map((w) => w.message).join(' ') : `Agent ${action}d`); refresh(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const draft = useMutation({ mutationFn: () => api.post(`/admin/ai/agents/${id}/versions`), onSuccess: () => { toast('success', 'Draft created from the current version'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  const v = a.draftVersion ?? a.currentVersion;
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-2">{a.name}<Badge tone={a.status === 'ACTIVE' ? 'success' : a.status === 'DRAFT' ? 'info' : 'neutral'}>{titleCase(a.status)}</Badge>{a.kind === 'SYSTEM' && <Badge>System agent</Badge>}</span>}
        subtitle={<span>{a.slug} · priority {a.priority}{a.categories.length ? ` · ${a.categories.map((c) => `${c.name} (${c.role.toLowerCase()})`).join(', ')}` : ''}{a.coverageFor.length ? ` · covers ${a.coverageFor.join(', ')}` : ''}</span>}
        actions={manage && a.status !== 'ARCHIVED' && <>
          {!a.draftVersion && a.currentVersion && <Button onClick={() => draft.mutate()} loading={draft.isPending}>Create draft</Button>}
          {a.draftVersion && <Button variant="primary" onClick={() => setPublishing(true)}>Publish v{a.draftVersion.versionNumber}</Button>}
          {['INACTIVE', 'DRAFT'].includes(a.status) && a.currentVersion && <Button onClick={() => lifecycle.mutate('activate')}>Activate</Button>}
          {a.status === 'ACTIVE' && <Button variant="ghost" onClick={() => lifecycle.mutate('deactivate')}>Deactivate</Button>}
          {a.kind === 'EVALUATOR' && a.status !== 'ACTIVE' && <Button variant="ghost" onClick={() => window.confirm('Archiving is permanent. Continue?') && lifecycle.mutate('archive')}>Archive</Button>}
        </>} />
      <div className="mb-4"><Tabs label="Agent sections" value={tab} onChange={setTab} items={[{ id: 'config', label: a.draftVersion ? `Draft v${a.draftVersion.versionNumber}` : 'Configuration' }, { id: 'test', label: 'Test' }, { id: 'versions', label: 'Versions' }, { id: 'executions', label: 'Executions' }]} /></div>
      {tab === 'config' && v && <VersionEditor agent={a} version={v} editable={manage && !!a.draftVersion} onSaved={refresh} />}
      {tab === 'test' && <TestPanel agent={a} disabled={!manage || a.kind !== 'EVALUATOR'} onDone={refresh} />}
      {tab === 'versions' && <Versions agentId={a.id} />}
      {tab === 'executions' && <Executions agentId={a.id} />}
      {publishing && a.draftVersion && <PublishDialog agent={a} version={a.draftVersion} onClose={() => setPublishing(false)} onDone={refresh} />}
    </>
  );
}

function VersionEditor({ agent, version, editable, onSaved }: { agent: AgentDetail; version: VersionView; editable: boolean; onSaved: () => void }) {
  const toast = useToast();
  const models = useModels();
  const criteria = useCriteriaList();
  const [f, setF] = useState(version);
  useEffect(() => setF(version), [version]);
  const system = agent.kind === 'SYSTEM';
  const save = useMutation({
    mutationFn: async () => {
      await api.patch(`/admin/ai/agents/${agent.id}/versions/${version.versionNumber}`, {
        responsibilities: f.responsibilities, systemInstructions: f.systemInstructions, modelParams: f.modelParams, timeoutMs: f.timeoutMs, maxRetries: f.maxRetries,
        ...(system ? {} : { criteria: f.criteria, contextSources: f.contextSources.filter((c) => CONTEXT.includes(c)) }),
      });
      if (f.primaryModel.id !== version.primaryModel.id || f.fallbackModels.map((m) => m.id).join() !== version.fallbackModels.map((m) => m.id).join()) {
        await api.put(`/admin/ai/agents/${agent.id}/versions/${version.versionNumber}/model-assignment`, { primaryModelId: f.primaryModel.id, fallbackModelIds: f.fallbackModels.map((m) => m.id) });
      }
    },
    onSuccess: () => { toast('success', 'Draft saved. Test it again before publishing.'); onSaved(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const ro = !editable;
  return (
    <div className="flex flex-col gap-4">
      {!editable && <Banner tone="info" title={`Version ${version.versionNumber} is published and cannot change.`}>Create a draft to edit. Past evaluations keep the version they used.</Banner>}
      {version.lastTest && <p className="text-small text-ink-muted">Last test: {version.lastTest.outcome.toLowerCase()} on {fmtDateTime(version.lastTest.at)}{version.lastTest.matchesConfig ? '' : ' (before the latest edits)'}</p>}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Panel title="What it does">
            <div className="flex flex-col gap-3">
              <TextArea label="Responsibilities" rows={2} disabled={ro} value={f.responsibilities} onChange={(e) => setF({ ...f, responsibilities: e.target.value })} counter={{ value: f.responsibilities.length, max: 1000 }} />
              <TextArea label="Instructions" rows={10} disabled={ro} value={f.systemInstructions} onChange={(e) => setF({ ...f, systemInstructions: e.target.value })} counter={{ value: f.systemInstructions.length, max: 8000 }} helper="Leave out the output format; the platform adds it." />
            </div>
          </Panel>
          {!system && (
            <Panel title="Criteria">
              <div className="grid gap-1 sm:grid-cols-2">{criteria.data?.map((c) => {
                const role = f.criteria.find((x) => x.code === c.code)?.role ?? '';
                return (
                  <div key={c.code} className="flex items-center justify-between gap-2 rounded-control px-2 py-1"><span className="text-ui">{c.name}</span>
                    <select aria-label={`${c.name} role`} disabled={ro} className="h-8 rounded-control border border-line-strong px-1 text-small" value={role} onChange={(e) => setF({ ...f, criteria: e.target.value ? [...f.criteria.filter((x) => x.code !== c.code), { code: c.code, role: e.target.value }] : f.criteria.filter((x) => x.code !== c.code) })}>
                      <option value="">Not assessed</option><option value="PRIMARY">Primary</option><option value="SUPPORTING">Supporting</option>
                    </select></div>
                );
              })}</div>
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel title="Models">
            <div className="flex flex-col gap-3">
              <Select label="Primary model" disabled={ro} value={f.primaryModel.id} onChange={(e) => setF({ ...f, primaryModel: { id: e.target.value, displayName: '' } })} options={(models.data ?? []).map((m) => ({ value: m.id, label: `${m.displayName} · ${m.provider.displayName}` }))} />
              <Select label="Fallback model" disabled={ro} placeholder="None" value={f.fallbackModels[0]?.id ?? ''} onChange={(e) => setF({ ...f, fallbackModels: e.target.value ? [{ id: e.target.value, displayName: '' }] : [] })} options={(models.data ?? []).filter((m) => m.id !== f.primaryModel.id).map((m) => ({ value: m.id, label: m.displayName }))} />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Temperature" type="number" step="0.1" min={0} max={2} disabled={ro} value={f.modelParams.temperature ?? ''} onChange={(e) => setF({ ...f, modelParams: { ...f.modelParams, temperature: e.target.value === '' ? undefined : Number(e.target.value) } })} />
                <TextField label="Max output tokens" type="number" disabled={ro} value={f.modelParams.maxOutputTokens ?? ''} onChange={(e) => setF({ ...f, modelParams: { ...f.modelParams, maxOutputTokens: Number(e.target.value) } })} />
                <TextField label="Timeout (ms)" type="number" min={5000} max={120000} disabled={ro} value={f.timeoutMs} onChange={(e) => setF({ ...f, timeoutMs: Number(e.target.value) })} />
                <TextField label="Retries" type="number" min={0} max={3} disabled={ro} value={f.maxRetries} onChange={(e) => setF({ ...f, maxRetries: Number(e.target.value) })} />
              </div>
            </div>
          </Panel>
          {!system && (
            <Panel title="Context it receives">
              <p className="mb-2 text-small text-ink-muted">The idea and the rubric are always included.</p>
              {CONTEXT.map((c) => <Checkbox key={c} label={titleCase(c)} disabled={ro} checked={f.contextSources.includes(c)} onChange={(e) => setF({ ...f, contextSources: e.target.checked ? [...f.contextSources, c] : f.contextSources.filter((x) => x !== c) })} />)}
            </Panel>
          )}
          {system && <p className="flex items-center gap-1 text-small text-ink-muted"><Lock size={12} />System agents keep their output schema, criteria and context.</p>}
        </div>
      </div>
      {editable && <div className="flex justify-end"><Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Save draft</Button></div>}
    </div>
  );
}

interface TestResult { executionId: string | null; outcome: string; versionNumber: number; latencyMs: number | null; model: { displayName: string } | null; usage: { inputTokens: number; outputTokens: number; estimatedCost: number | null }; validated: { summary: string; criterionAssessments: { code: string; rating: number; rationale: string }[]; advisoryRecommendation: string } | null; validationErrors: string[] }

function TestPanel({ agent, disabled, onDone }: { agent: AgentDetail; disabled: boolean; onDone: () => void }) {
  const toast = useToast();
  const samples = useQuery({ queryKey: ['ideas', 'samples'], queryFn: () => api.page<{ id: string; referenceCode: string; title: string }>('/ideas', { scope: 'visible', pageSize: 20, sort: 'referenceCode' }) });
  const [source, setSource] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<TestResult | null>(null);
  const m = useMutation({
    mutationFn: () => api.post<TestResult>(`/admin/ai/agents/${agent.id}/test`, source === 'text' ? { ideaText: text } : { sampleIdeaId: source }),
    onSuccess: (r) => { setResult(r); onDone(); },
    onError: (e) => toast('error', errorText(e)),
  });
  if (agent.kind !== 'EVALUATOR') return <Panel><EmptyState title="System agents are tested by the pipeline" body="Only specialists can be tested here." /></Panel>;
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="lg:col-span-5"><Panel title={`Test ${agent.draftVersion ? `draft v${agent.draftVersion.versionNumber}` : 'current version'}`}>
        <div className="flex flex-col gap-3">
          <Select label="Input" placeholder="Choose…" value={source} onChange={(e) => setSource(e.target.value)} options={[...(samples.data?.items ?? []).map((i) => ({ value: i.id, label: `${i.referenceCode} ${i.title}` })), { value: 'text', label: 'Type an idea' }]} />
          {source === 'text' && <TextArea label="Idea text" rows={5} helper="First line is the title." value={text} onChange={(e) => setText(e.target.value)} />}
          <Button variant="primary" disabled={disabled || !source || (source === 'text' && text.length < 20)} loading={m.isPending} onClick={() => m.mutate()}>Run test</Button>
          <p className="text-small text-ink-muted">Uses the real model and validation. Test runs are logged and excluded from evaluation statistics.</p>
        </div>
      </Panel></div>
      <div className="lg:col-span-7">
        {result ? (
          <Panel variant={result.outcome === 'SUCCEEDED' ? 'ai' : 'provisional'} title={<span className="font-semibold">{result.outcome === 'SUCCEEDED' ? 'Test passed' : `Test failed: ${titleCase(result.outcome)}`}</span>} actions={<AiMark method={result.model?.displayName} />}>
            <p className="mb-2 text-small text-ink-muted tnum">{result.latencyMs !== null ? `${(result.latencyMs / 1000).toFixed(1)} s · ` : ''}{result.usage.inputTokens} in / {result.usage.outputTokens} out tokens{result.usage.estimatedCost !== null ? ` · estimated ${Number(result.usage.estimatedCost).toFixed(4)}` : ''}</p>
            {result.validated && <><p className="text-body">{result.validated.summary}</p><ul className="mt-2 flex flex-col gap-2">{result.validated.criterionAssessments.map((c) => <li key={c.code} className="text-ui"><span className="flex items-center justify-between font-medium">{titleCase(c.code)}<RatingBar rating={c.rating} /></span><span className="text-small text-ink-muted">{c.rationale}</span></li>)}</ul></>}
            {result.validationErrors.length > 0 && <ul className="list-disc pl-5 text-small text-danger">{result.validationErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </Panel>
        ) : <Panel><EmptyState title="No test run yet" body="A passing test on the current draft configuration is needed before publishing." /></Panel>}
      </div>
    </div>
  );
}

function PublishDialog({ agent, version, onClose, onDone }: { agent: AgentDetail; version: VersionView; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [override, setOverride] = useState('');
  const tested = version.lastTest?.outcome === 'SUCCEEDED' && version.lastTest.matchesConfig;
  const m = useMutation({ mutationFn: () => api.post(`/admin/ai/agents/${agent.id}/versions/${version.versionNumber}/publish`, { changeNote: note, overrideReason: !tested && override ? override : undefined }), onSuccess: () => { toast('success', `Version ${version.versionNumber} published`); onDone(); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title={`Publish version ${version.versionNumber}`} busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={note.length < 10 || (!tested && override.length < 20)} loading={m.isPending} onClick={() => m.mutate()}>Publish version</Button></>}>
      <div className="flex flex-col gap-3">
        <TextArea label="Change note" required rows={2} value={note} onChange={(e) => setNote(e.target.value)} helper="Why this version exists. At least 10 characters." />
        {!tested && <><Banner tone="warning" title="This draft has no passing test on its current configuration." /><TextArea label="Publish anyway because…" rows={2} value={override} onChange={(e) => setOverride(e.target.value)} helper="At least 20 characters. Recorded in the audit log." /></>}
        <p className="text-small text-ink-muted">New evaluations use this version immediately. Past evaluations keep the version they used.</p>
      </div>
    </Modal>
  );
}

function Versions({ agentId }: { agentId: string }) {
  const q = useQuery({ queryKey: ['admin', 'agent', agentId, 'versions'], queryFn: () => api.get<{ versionNumber: number; status: string; changeNote: string | null; publishedAt: string | null; publishedBy: string | null; primaryModel: string; runCount: number }[]>(`/admin/ai/agents/${agentId}/versions`) });
  return <Table caption="Versions" rowKey={(v) => String(v.versionNumber)} rows={q.data} loading={q.isLoading} error={q.error} columns={[
    { key: 'v', header: 'Version', cell: (v) => <span className="tnum">v{v.versionNumber}</span> },
    { key: 's', header: 'Status', cell: (v) => <Badge tone={v.status === 'PUBLISHED' ? 'success' : v.status === 'DRAFT' ? 'info' : 'neutral'}>{titleCase(v.status)}</Badge> },
    { key: 'n', header: 'Change note', cell: (v) => v.changeNote ?? '—' },
    { key: 'm', header: 'Model', cell: (v) => v.primaryModel },
    { key: 'p', header: 'Published', cell: (v) => (v.publishedAt ? `${fmtDate(v.publishedAt)}${v.publishedBy ? ` · ${v.publishedBy}` : ''}` : '—') },
    { key: 'r', header: 'Used in runs', align: 'right', cell: (v) => v.runCount },
  ]} />;
}

function Executions({ agentId }: { agentId: string }) {
  const [page, setPage] = useState(1);
  const [purpose, setPurpose] = useState('');
  const q = useQuery({ queryKey: ['admin', 'agent', agentId, 'executions', purpose, page], queryFn: () => api.page<{ id: string; purpose: string; versionNumber: number; outcome: string | null; errorCode: string | null; latencyMs: number | null; startedAt: string; model: string | null; ideaReference: string | null; inputTokens: number | null; outputTokens: number | null; estimatedCost: number | null }>(`/admin/ai/agents/${agentId}/executions`, { purpose: purpose || undefined, page, pageSize: 20 }) });
  return (
    <>
      <div className="mb-3 w-48"><Select label="Purpose" placeholder="All" value={purpose} onChange={(e) => { setPurpose(e.target.value); setPage(1); }} options={[{ value: 'EVALUATION', label: 'Evaluations' }, { value: 'TEST', label: 'Tests' }]} /></div>
      <Table caption="Executions" rowKey={(x) => x.id} rows={q.data?.items} loading={q.isLoading} error={q.error} columns={[
        { key: 'at', header: 'When', cell: (x) => fmtDateTime(x.startedAt) },
        { key: 'p', header: 'Purpose', cell: (x) => `${x.purpose.toLowerCase()}${x.ideaReference ? ` · ${x.ideaReference}` : ''}` },
        { key: 'v', header: 'Version', cell: (x) => `v${x.versionNumber}` },
        { key: 'm', header: 'Model', cell: (x) => x.model ?? '—' },
        { key: 'o', header: 'Outcome', cell: (x) => <Badge tone={x.outcome === 'SUCCEEDED' ? 'success' : 'danger'}>{titleCase(x.outcome ?? 'unknown')}</Badge> },
        { key: 'l', header: 'Time', align: 'right', cell: (x) => (x.latencyMs !== null ? `${(x.latencyMs / 1000).toFixed(1)} s` : '—') },
        { key: 't', header: 'Tokens', align: 'right', cell: (x) => (x.inputTokens !== null ? `${x.inputTokens} / ${x.outputTokens}` : '—') },
      ]} />
      <Pager meta={q.data?.meta} onPage={setPage} />
    </>
  );
}

// ───────────── Models and providers (S-33, S-34) ─────────────
interface Provider { id: string; key: string; displayName: string; adapterType: string; baseUrl: string | null; credentialSource: string; credentialEnvVar: string | null; credentialConfigured: boolean; credentialUpdatedAt: string | null; rateLimitRpm: number | null; isEnabled: boolean; isTestOnly: boolean; modelCount: number }
interface ModelRow { id: string; modelKey: string; displayName: string; tier: string | null; status: string; availability: string; lastCheckedAt: string | null; hasModelCredential?: boolean; credentialUpdatedAt?: string | null; capabilities: { structuredOutput: string; supportsSystemPrompt?: boolean; supportsTemperature?: boolean; temperatureRange?: [number, number]; maxContextTokens: number; maxOutputTokens: number }; pricing?: { inputPerMillion: number; outputPerMillion: number; currency: string } | null; provider: { id: string; displayName: string; adapterType: string }; assignedAgents: number; calls: number; inputTokens: number; outputTokens: number; estimatedCost?: number | null; failureRate: number | null; breaker: string }

export function ModelsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const providers = useQuery({ queryKey: ['admin', 'providers'], queryFn: () => api.get<{ items: Provider[]; encryptedStorageAvailable: boolean }>('/admin/ai/providers') });
  const models = useQuery({ queryKey: ['admin', 'models'], queryFn: () => api.get<ModelRow[]>('/admin/ai/models') });
  const [dialog, setDialog] = useState<null | 'provider' | 'model' | { credential: Provider } | { modelCredential: ModelRow } | { editProvider: Provider } | { editModel: ModelRow }>(null);
  const [model, setModel] = useState<ModelRow | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin'] }); };
  const check = useMutation({ mutationFn: (pid: string) => api.post<{ results: { displayName: string; ok: boolean; reason: string | null }[] }>(`/admin/ai/providers/${pid}/health-check`), onSuccess: (r) => { toast(r.results.every((x) => x.ok) ? 'success' : 'warning', r.results.map((x) => `${x.displayName}: ${x.ok ? 'answering' : x.reason}`).join(' · ') || 'No enabled models'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  const toggleModel = useMutation({ mutationFn: (m: ModelRow) => api.patch<{ incompatibleVersions: { agentName: string }[] }>(`/admin/ai/models/${m.id}`, { status: m.status === 'ENABLED' ? 'DISABLED' : 'ENABLED' }), onSuccess: (r) => { toast(r.incompatibleVersions.length ? 'warning' : 'success', r.incompatibleVersions.length ? `Model updated. Affected agents: ${r.incompatibleVersions.map((x) => x.agentName).join(', ')}` : 'Model updated'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  const clearModelCred = useMutation({ mutationFn: (m: ModelRow) => api.del(`/admin/ai/models/${m.id}/credential`), onSuccess: (_r, m) => { toast('success', 'Model credential removed; using provider credential'); setModel((cur) => (cur?.id === m.id ? { ...cur, hasModelCredential: false, credentialUpdatedAt: null } : cur)); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <>
      <PageHeader title="Models" subtitle="Where the AI calls go, whether they answer, and what they cost. Credentials are never shown." actions={<><Button onClick={() => setDialog('provider')}>Add provider</Button><Button variant="primary" onClick={() => setDialog('model')}>Add model</Button></>} />
      <h2 className="mb-2 text-h2 font-semibold">Providers</h2>
      {providers.isLoading ? <LoadingBlock /> : providers.error ? <ErrorState error={providers.error} /> : (
        <div className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{providers.data!.items.map((p) => (
          <Panel key={p.id} title={<span className="flex flex-wrap items-center gap-2 font-semibold">{p.displayName}{p.isTestOnly && <Badge>Test only</Badge>}{!p.isEnabled && <Badge>Disabled</Badge>}</span>}>
            <dl className="grid grid-cols-2 gap-2 text-small">
              <div><dt className="text-ink-muted">Adapter</dt><dd>{titleCase(p.adapterType)}</dd></div>
              <div><dt className="text-ink-muted">Credential</dt><dd>{p.credentialConfigured ? <Badge tone="success">Configured</Badge> : <Badge tone="warning">Missing</Badge>} <span className="text-ink-muted">{p.credentialSource === 'ENV' ? `env ${p.credentialEnvVar ?? ''}` : 'stored, encrypted'}</span></dd></div>
              <div><dt className="text-ink-muted">Rate limit</dt><dd>{p.rateLimitRpm ? `${p.rateLimitRpm}/min` : 'None'}</dd></div>
              <div><dt className="text-ink-muted">Models</dt><dd>{p.modelCount}</dd></div>
              {p.credentialUpdatedAt && <div className="col-span-2"><dt className="text-ink-muted">Credential last set</dt><dd>{fmtDateTime(p.credentialUpdatedAt)}</dd></div>}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" loading={check.isPending && check.variables === p.id} onClick={() => check.mutate(p.id)}>Check health</Button>
              {!p.isTestOnly && <Button size="sm" onClick={() => setDialog({ editProvider: p })}>Edit</Button>}
              {p.credentialSource === 'ENCRYPTED_DB' && !p.isTestOnly && <Button size="sm" onClick={() => setDialog({ credential: p })}>Set credential</Button>}
            </div>
          </Panel>
        ))}</div>
      )}
      <h2 className="mb-2 text-h2 font-semibold">Models</h2>
      <Table<ModelRow> caption="Models" rowKey={(m) => m.id} rows={models.data} loading={models.isLoading} error={models.error} onRowClick={setModel} columns={[
        { key: 'name', header: 'Model', cell: (m) => <span><span className="font-medium">{m.displayName}</span><span className="block text-small text-ink-muted">{m.provider.displayName} · {m.modelKey}</span></span> },
        { key: 'status', header: 'Status', cell: (m) => <span className="flex flex-wrap gap-1"><Badge tone={m.status === 'ENABLED' ? 'success' : 'neutral'}>{titleCase(m.status)}</Badge><Badge tone={m.availability === 'UP' ? 'success' : m.availability === 'DOWN' ? 'danger' : 'neutral'}>{titleCase(m.availability)}</Badge>{m.breaker === 'OPEN' && <Badge tone="warning">Paused</Badge>}</span> },
        { key: 'agents', header: 'Agents', align: 'right', cell: (m) => m.assignedAgents },
        { key: 'calls', header: 'Calls (7 d)', align: 'right', cell: (m) => m.calls },
        { key: 'cost', header: 'Estimated cost (7 d)', align: 'right', cell: (m) => (m.estimatedCost === undefined ? '—' : m.estimatedCost === null ? (m.pricing ? '0' : 'No pricing') : `${Number(m.estimatedCost).toFixed(3)} ${m.pricing?.currency ?? ''}`) },
        { key: 'fail', header: 'Failure rate', align: 'right', cell: (m) => (m.failureRate === null ? '—' : fmtPct(m.failureRate * 100)) },
      ]} />
      <Drawer open={!!model} onClose={() => setModel(null)} title={model?.displayName ?? ''}>
        {model && (
          <div className="flex flex-col gap-4 text-ui">
            <p>{model.provider.displayName} · <span className="text-ink-muted">{model.modelKey}</span></p>
            <dl className="grid grid-cols-2 gap-3 text-small">
              <div><dt className="text-ink-muted">Structured output</dt><dd>{titleCase(model.capabilities.structuredOutput)}</dd></div>
              <div><dt className="text-ink-muted">Context / output tokens</dt><dd className="tnum">{fmtNum(model.capabilities.maxContextTokens)} / {fmtNum(model.capabilities.maxOutputTokens)}</dd></div>
              <div><dt className="text-ink-muted">Pricing per million</dt><dd className="tnum">{model.pricing ? `${model.pricing.inputPerMillion} in / ${model.pricing.outputPerMillion} out ${model.pricing.currency}` : 'Not set (no cost estimates)'}</dd></div>
              <div><dt className="text-ink-muted">Last health check</dt><dd>{fmtDateTime(model.lastCheckedAt)}</dd></div>
              <div><dt className="text-ink-muted">API key</dt><dd>{model.hasModelCredential ? <Badge tone="success">Model override</Badge> : 'Inherits provider'}</dd></div>
            </dl>
            {model.provider.adapterType !== 'FAKE' && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setDialog({ editModel: model })}>Edit</Button>
                <Button onClick={() => setDialog({ modelCredential: model })}>Set model key</Button>
                {model.hasModelCredential && <Button onClick={() => clearModelCred.mutate(model)} loading={clearModelCred.isPending}>Use provider key</Button>}
                <Button onClick={() => toggleModel.mutate(model)} loading={toggleModel.isPending}>{model.status === 'ENABLED' ? 'Disable model' : 'Enable model'}</Button>
              </div>
            )}
          </div>
        )}
      </Drawer>
      {dialog === 'provider' && <ProviderDialog onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog === 'model' && <ModelDialog providers={(providers.data?.items ?? []).filter((p) => !p.isTestOnly)} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog && typeof dialog === 'object' && 'credential' in dialog && <CredentialDialog title={`Credential for ${dialog.credential.displayName}`} endpoint={`/admin/ai/providers/${dialog.credential.id}/credential`} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog && typeof dialog === 'object' && 'modelCredential' in dialog && <CredentialDialog title={`API key override for ${dialog.modelCredential.displayName}`} endpoint={`/admin/ai/models/${dialog.modelCredential.id}/credential`} onClose={() => setDialog(null)} onDone={() => { setModel((cur) => (cur?.id === dialog.modelCredential.id ? { ...cur, hasModelCredential: true } : cur)); refresh(); }} />}
      {dialog && typeof dialog === 'object' && 'editProvider' in dialog && <EditProviderDialog provider={dialog.editProvider} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog && typeof dialog === 'object' && 'editModel' in dialog && <EditModelDialog model={dialog.editModel} onClose={() => setDialog(null)} onDone={(updated) => { setModel(updated); refresh(); }} />}
    </>
  );
}

function ProviderDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ key: '', displayName: '', adapterType: 'ANTHROPIC', baseUrl: '', credentialSource: 'ENCRYPTED_DB', credentialEnvVar: '', rateLimitRpm: '' });
  const m = useMutation({ mutationFn: () => api.post('/admin/ai/providers', { ...f, baseUrl: f.baseUrl || null, credentialEnvVar: f.credentialSource === 'ENV' ? f.credentialEnvVar : null, rateLimitRpm: f.rateLimitRpm ? Number(f.rateLimitRpm) : null }), onSuccess: () => { toast('success', 'Provider added'); onDone(); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title="Add provider" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Add provider</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Key" helper="Lowercase, e.g. anthropic-main" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} />
        <TextField label="Display name" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        <Select label="Adapter" value={f.adapterType} onChange={(e) => setF({ ...f, adapterType: e.target.value })} options={[{ value: 'ANTHROPIC', label: 'Anthropic' }, { value: 'GEMINI', label: 'Google Gemini' }, { value: 'GROK', label: 'Grok (xAI)' }, { value: 'OPENROUTER', label: 'OpenRouter' }, { value: 'OPENAI_COMPATIBLE', label: 'OpenAI-compatible' }]} />
        <TextField label="Base URL" placeholder="https://…" helper="https, or http for localhost" value={f.baseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} />
        <Select label="Credential" value={f.credentialSource} onChange={(e) => setF({ ...f, credentialSource: e.target.value })} options={[{ value: 'ENCRYPTED_DB', label: 'Stored, encrypted' }, { value: 'ENV', label: 'Environment variable' }]} />
        {f.credentialSource === 'ENV' && <TextField label="Variable name" placeholder="ANTHROPIC_API_KEY" value={f.credentialEnvVar} onChange={(e) => setF({ ...f, credentialEnvVar: e.target.value.toUpperCase() })} />}
        <TextField label="Rate limit (requests/min)" type="number" value={f.rateLimitRpm} onChange={(e) => setF({ ...f, rateLimitRpm: e.target.value })} />
      </div>
    </Modal>
  );
}

function EditProviderDialog({ provider, onClose, onDone }: { provider: Provider; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    displayName: provider.displayName,
    baseUrl: provider.baseUrl ?? '',
    credentialSource: provider.credentialSource,
    credentialEnvVar: provider.credentialEnvVar ?? '',
    rateLimitRpm: provider.rateLimitRpm ? String(provider.rateLimitRpm) : '',
    isEnabled: provider.isEnabled,
  });
  const m = useMutation({
    mutationFn: () => api.patch('/admin/ai/providers/' + provider.id, {
      displayName: f.displayName || undefined,
      baseUrl: f.baseUrl || null,
      credentialSource: f.credentialSource,
      credentialEnvVar: f.credentialSource === 'ENV' ? f.credentialEnvVar || undefined : null,
      rateLimitRpm: f.rateLimitRpm ? Number(f.rateLimitRpm) : null,
      isEnabled: f.isEnabled,
    }),
    onSuccess: () => { toast('success', 'Provider updated'); onDone(); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  return (
    <Modal open onClose={onClose} title={`Edit ${provider.displayName}`} busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Save changes</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Display name" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        <TextField label="Base URL" placeholder="https://…" helper="https, or http for localhost" value={f.baseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} />
        <Select label="Credential source" value={f.credentialSource} onChange={(e) => setF({ ...f, credentialSource: e.target.value })} options={[{ value: 'ENCRYPTED_DB', label: 'Stored, encrypted' }, { value: 'ENV', label: 'Environment variable' }]} />
        {f.credentialSource === 'ENV' && <TextField label="Variable name" placeholder="ANTHROPIC_API_KEY" value={f.credentialEnvVar} onChange={(e) => setF({ ...f, credentialEnvVar: e.target.value.toUpperCase() })} />}
        <TextField label="Rate limit (requests/min)" type="number" value={f.rateLimitRpm} onChange={(e) => setF({ ...f, rateLimitRpm: e.target.value })} />
        <div className="flex items-center gap-2 pt-5"><Checkbox label="Enabled" checked={f.isEnabled} onChange={(e) => setF({ ...f, isEnabled: e.target.checked })} /></div>
      </div>
      {f.credentialSource !== provider.credentialSource && f.credentialSource === 'ENCRYPTED_DB' && (
        <p className="mt-3 text-small text-ink-muted">After saving, use the "Set credential" button to store the API key.</p>
      )}
    </Modal>
  );
}

function CredentialDialog({ title, endpoint, onClose, onDone }: { title: string; endpoint: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState('');
  const m = useMutation({ mutationFn: () => api.put(endpoint, { value }), onSuccess: () => { toast('success', 'Credential stored'); onDone(); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title={title} size="sm" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={value.length < 8} loading={m.isPending} onClick={() => m.mutate()}>Store credential</Button></>}>
      <TextField label="API key" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} helper="Encrypted on the server. It is never shown again or logged." />
    </Modal>
  );
}

function ModelDialog({ providers, onClose, onDone }: { providers: Provider[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ providerId: '', modelKey: '', displayName: '', tier: 'BALANCED', structuredOutput: 'TOOL_USE', maxContextTokens: '200000', maxOutputTokens: '8192', inputPerMillion: '', outputPerMillion: '', currency: 'USD' });
  const m = useMutation({
    mutationFn: () => api.post('/admin/ai/models', {
      providerId: f.providerId, modelKey: f.modelKey, displayName: f.displayName, tier: f.tier,
      capabilities: { structuredOutput: f.structuredOutput, supportsSystemPrompt: true, supportsTemperature: true, temperatureRange: [0, 1], maxContextTokens: Number(f.maxContextTokens), maxOutputTokens: Number(f.maxOutputTokens) },
      defaultParams: { temperature: 0.2, maxOutputTokens: Math.min(1500, Number(f.maxOutputTokens)) },
      pricing: f.inputPerMillion !== '' && f.outputPerMillion !== '' ? { inputPerMillion: Number(f.inputPerMillion), outputPerMillion: Number(f.outputPerMillion), currency: f.currency, asOf: new Date().toISOString().slice(0, 10) } : null,
    }),
    onSuccess: () => { toast('success', 'Model added'); onDone(); onClose(); }, onError: (e) => toast('error', errorText(e)),
  });
  return (
    <Modal open onClose={onClose} title="Add model" size="lg" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.providerId || !f.modelKey || !f.displayName} loading={m.isPending} onClick={() => m.mutate()}>Add model</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="Provider" placeholder="Choose…" value={f.providerId} onChange={(e) => setF({ ...f, providerId: e.target.value })} options={providers.map((p) => ({ value: p.id, label: p.displayName }))} />
        <TextField label="Provider model id" value={f.modelKey} onChange={(e) => setF({ ...f, modelKey: e.target.value })} />
        <TextField label="Display name" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        <Select label="Tier" value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} options={[{ value: 'FAST', label: 'Fast' }, { value: 'BALANCED', label: 'Balanced' }, { value: 'REASONING', label: 'Reasoning' }]} />
        <Select label="Structured output" value={f.structuredOutput} onChange={(e) => setF({ ...f, structuredOutput: e.target.value })} options={[{ value: 'TOOL_USE', label: 'Tool use' }, { value: 'JSON_SCHEMA', label: 'JSON schema' }, { value: 'JSON_PROMPT', label: 'JSON in prompt' }]} />
        <TextField label="Max context tokens" type="number" value={f.maxContextTokens} onChange={(e) => setF({ ...f, maxContextTokens: e.target.value })} />
        <TextField label="Max output tokens" type="number" value={f.maxOutputTokens} onChange={(e) => setF({ ...f, maxOutputTokens: e.target.value })} />
        <TextField label="Input price / million" type="number" step="any" value={f.inputPerMillion} onChange={(e) => setF({ ...f, inputPerMillion: e.target.value })} />
        <TextField label="Output price / million" type="number" step="any" value={f.outputPerMillion} onChange={(e) => setF({ ...f, outputPerMillion: e.target.value })} />
      </div>
      <p className="mt-3 text-small text-ink-muted">Prices are entered by you and only used for estimates. Without them, costs show as “No pricing”.</p>
    </Modal>
  );
}

function EditModelDialog({ model, onClose, onDone }: { model: ModelRow; onClose: () => void; onDone: (updated: ModelRow) => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    modelKey: model.modelKey,
    displayName: model.displayName,
    tier: model.tier ?? 'BALANCED',
    structuredOutput: model.capabilities.structuredOutput,
    maxContextTokens: String(model.capabilities.maxContextTokens),
    maxOutputTokens: String(model.capabilities.maxOutputTokens),
    inputPerMillion: model.pricing ? String(model.pricing.inputPerMillion) : '',
    outputPerMillion: model.pricing ? String(model.pricing.outputPerMillion) : '',
    currency: model.pricing?.currency ?? 'USD',
  });
  const m = useMutation({
    mutationFn: () => api.patch<{ model: ModelRow; incompatibleVersions: { agentName: string }[] }>(`/admin/ai/models/${model.id}`, {
      modelKey: f.modelKey,
      displayName: f.displayName,
      tier: f.tier,
      capabilities: {
        structuredOutput: f.structuredOutput,
        supportsSystemPrompt: model.capabilities.supportsSystemPrompt ?? true,
        supportsTemperature: model.capabilities.supportsTemperature ?? true,
        temperatureRange: model.capabilities.temperatureRange ?? [0, 1],
        maxContextTokens: Number(f.maxContextTokens),
        maxOutputTokens: Number(f.maxOutputTokens),
      },
      pricing: f.inputPerMillion !== '' && f.outputPerMillion !== ''
        ? { inputPerMillion: Number(f.inputPerMillion), outputPerMillion: Number(f.outputPerMillion), currency: f.currency, asOf: new Date().toISOString().slice(0, 10) }
        : null,
    }),
    onSuccess: (r) => {
      toast(r.incompatibleVersions.length ? 'warning' : 'success', r.incompatibleVersions.length ? `Model updated. Affected agents: ${r.incompatibleVersions.map((x) => x.agentName).join(', ')}` : 'Model updated');
      onDone({ ...model, ...r.model });
      onClose();
    },
    onError: (e) => toast('error', errorText(e)),
  });
  return (
    <Modal open onClose={onClose} title={`Edit ${model.displayName}`} size="lg" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!f.modelKey || !f.displayName} loading={m.isPending} onClick={() => m.mutate()}>Save changes</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Provider" disabled value={model.provider.displayName} />
        <TextField label="Provider model id" value={f.modelKey} onChange={(e) => setF({ ...f, modelKey: e.target.value })} />
        <TextField label="Display name" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        <Select label="Tier" value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} options={[{ value: 'FAST', label: 'Fast' }, { value: 'BALANCED', label: 'Balanced' }, { value: 'REASONING', label: 'Reasoning' }]} />
        <Select label="Structured output" value={f.structuredOutput} onChange={(e) => setF({ ...f, structuredOutput: e.target.value })} options={[{ value: 'TOOL_USE', label: 'Tool use' }, { value: 'JSON_SCHEMA', label: 'JSON schema' }, { value: 'JSON_PROMPT', label: 'JSON in prompt' }]} />
        <TextField label="Max context tokens" type="number" value={f.maxContextTokens} onChange={(e) => setF({ ...f, maxContextTokens: e.target.value })} />
        <TextField label="Max output tokens" type="number" value={f.maxOutputTokens} onChange={(e) => setF({ ...f, maxOutputTokens: e.target.value })} />
        <TextField label="Input price / million" type="number" step="any" value={f.inputPerMillion} onChange={(e) => setF({ ...f, inputPerMillion: e.target.value })} />
        <TextField label="Output price / million" type="number" step="any" value={f.outputPerMillion} onChange={(e) => setF({ ...f, outputPerMillion: e.target.value })} />
      </div>
      <p className="mt-3 text-small text-ink-muted">Prices are entered by you and only used for estimates. Clear both price fields to remove pricing.</p>
    </Modal>
  );
}

// ───────────── Categories (S-35) ─────────────
interface Cat { id: string; code: string; name: string; description: string; keywords: string[]; selectionMode: string; mandatoryCriteria: string[]; isActive: boolean; agents: { agentId: string; slug: string; name: string; role: string; agentStatus: string }[]; ideaCount: number; coverageGaps: string[] }
interface Matrix { categories: { id: string; code: string; name: string; isActive: boolean }[]; agents: { id: string; name: string; status: string }[]; criteria: { code: string; name: string }[]; roles: { categoryId: string; agentId: string; role: string }[]; coverage: { categoryId: string; criteria: { code: string; coveredBy: string[]; mandatory: boolean; gap: boolean }[] }[] }

export function CategoriesPage() {
  const q = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<Cat[]>('/admin/ai/categories') });
  const [tab, setTab] = useState<'list' | 'matrix'>('list');
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const current = q.data?.find((c) => c.id === sel) ?? q.data?.[0];
  return (
    <>
      <PageHeader title="Categories" subtitle="How ideas are classified and which specialists each category calls." actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>New category</Button>} />
      <div className="mb-4"><Tabs label="Category views" value={tab} onChange={setTab} items={[{ id: 'list', label: 'Categories' }, { id: 'matrix', label: 'Coverage matrix' }]} /></div>
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} /> : tab === 'matrix' ? <CoverageMatrix /> : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4"><Panel><ul className="flex flex-col">{q.data!.map((c) => (
            <li key={c.id}><button onClick={() => setSel(c.id)} className={clsx('flex w-full items-center justify-between gap-2 rounded-control px-2 py-2 text-left', current?.id === c.id ? 'bg-pine-tint text-pine' : 'hover:bg-canvas')}>
              <span>{c.name}{!c.isActive && <span className="ml-1 text-small text-ink-muted">(inactive)</span>}</span>
              {c.coverageGaps.length > 0 && c.isActive && <Badge tone="warning">{c.coverageGaps.length} gap{c.coverageGaps.length === 1 ? '' : 's'}</Badge>}
            </button></li>
          ))}</ul></Panel></div>
          <div className="lg:col-span-8">{current && <CategoryEditor key={current.id} cat={current} />}</div>
        </div>
      )}
      {creating && <CreateCategoryDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function CategoryEditor({ cat }: { cat: Cat }) {
  const qc = useQueryClient();
  const toast = useToast();
  const agents = useQuery({ queryKey: ['admin', 'agents', 'EVALUATOR'], queryFn: () => api.page<AgentRow>('/admin/ai/agents', { kind: 'EVALUATOR', pageSize: 50 }) });
  const criteria = useCriteriaList();
  const [f, setF] = useState({ description: cat.description, keywords: cat.keywords.join(', '), selectionMode: cat.selectionMode, mandatoryCriteria: cat.mandatoryCriteria });
  const [map, setMap] = useState<Record<string, string>>(() => Object.fromEntries(cat.agents.map((a) => [a.agentId, a.role])));
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin'] });
  const save = useMutation({ mutationFn: () => api.patch(`/admin/ai/categories/${cat.id}`, { description: f.description, keywords: f.keywords.split(',').map((k) => k.trim()).filter(Boolean), selectionMode: f.selectionMode, mandatoryCriteria: f.mandatoryCriteria }), onSuccess: () => { toast('success', 'Category saved'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  const saveMap = useMutation({ mutationFn: () => api.put<{ warnings: { message: string }[] }>(`/admin/ai/categories/${cat.id}/agents`, { agents: Object.entries(map).map(([agentId, role]) => ({ agentId, role })) }), onSuccess: (r) => { toast(r.warnings.length ? 'warning' : 'success', r.warnings.length ? r.warnings.map((w) => w.message).join(' ') : 'Mappings saved'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  const active = useMutation({ mutationFn: () => api.patch(`/admin/ai/categories/${cat.id}`, { isActive: !cat.isActive }), onSuccess: refresh, onError: (e) => toast('error', errorText(e)) });
  return (
    <div className="flex flex-col gap-4">
      {cat.isActive && cat.coverageGaps.length > 0 && <Banner tone="warning" title={`No active specialist mapped here covers ${cat.coverageGaps.join(', ')} as a primary criterion.`}>Coverage fill adds a specialist on each run until this is fixed.</Banner>}
      <Panel title={`${cat.name} (${cat.code})`} actions={<><span className="text-small text-ink-muted">{cat.ideaCount} ideas</span><Button size="sm" onClick={() => active.mutate()}>{cat.isActive ? 'Deactivate' : 'Activate'}</Button></>}>
        <div className="flex flex-col gap-3">
          <TextArea label="Description" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} helper="Used by the classifier." />
          <TextField label="Keywords" helper="Comma-separated, matched as whole words" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} />
          <Select label="Specialist selection" value={f.selectionMode} onChange={(e) => setF({ ...f, selectionMode: e.target.value })} options={[{ value: 'AUTOMATIC', label: 'Automatic' }, { value: 'HYBRID', label: 'Wait for confirmation (hybrid)' }]} />
          <fieldset><legend className="mb-1 text-ui font-medium">Criteria that must have a specialist view</legend><div className="flex flex-wrap gap-3">{criteria.data?.map((c) => <Checkbox key={c.code} label={c.name} checked={f.mandatoryCriteria.includes(c.code)} onChange={(e) => setF({ ...f, mandatoryCriteria: e.target.checked ? [...f.mandatoryCriteria, c.code] : f.mandatoryCriteria.filter((x) => x !== c.code) })} />)}</div></fieldset>
          <div className="flex justify-end"><Button loading={save.isPending} onClick={() => save.mutate()}>Save category</Button></div>
        </div>
      </Panel>
      <Panel title="Specialists for this category">
        <ul className="grid gap-1 sm:grid-cols-2">{agents.data?.items.filter((a) => a.status !== 'ARCHIVED').map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2 rounded-control px-2 py-1 hover:bg-canvas"><span className="text-ui">{a.name}{a.status !== 'ACTIVE' && <span className="text-small text-ink-muted"> ({a.status.toLowerCase()})</span>}</span>
            <select aria-label={`${a.name} role`} className="h-8 rounded-control border border-line-strong px-1 text-small" value={map[a.id] ?? ''} onChange={(e) => setMap((m) => { const n = { ...m }; if (e.target.value) n[a.id] = e.target.value; else delete n[a.id]; return n; })}>
              <option value="">Not mapped</option><option value="MANDATORY">Mandatory</option><option value="DEFAULT">Default</option><option value="OPTIONAL">Optional</option>
            </select></li>
        ))}</ul>
        <div className="mt-3 flex justify-end"><Button variant="primary" loading={saveMap.isPending} onClick={() => saveMap.mutate()}>Save mappings</Button></div>
      </Panel>
    </div>
  );
}

function CoverageMatrix() {
  const q = useQuery({ queryKey: ['admin', 'matrix'], queryFn: () => api.get<Matrix>('/admin/ai/category-mappings') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const m = q.data!;
  const agentName = (id: string) => m.agents.find((a) => a.id === id)?.name ?? '';
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="w-full text-small">
        <thead><tr><th className="p-2 text-left">Category</th>{m.criteria.map((c) => <th key={c.code} className="p-2 text-left">{c.name}</th>)}</tr></thead>
        <tbody>{m.categories.filter((c) => c.isActive).map((c) => {
          const row = m.coverage.find((x) => x.categoryId === c.id)!;
          return (
            <tr key={c.id} className="border-t border-line align-top">
              <td className="p-2 font-medium">{c.name}</td>
              {row.criteria.map((k) => (
                <td key={k.code} className={clsx('p-2', k.gap && 'bg-warning-tint')}>
                  {k.coveredBy.length ? k.coveredBy.map(agentName).join(', ') : <span className={k.gap ? 'font-semibold text-warning' : 'text-ink-muted'}>{k.gap ? '▲ Gap' : '—'}</span>}
                  {k.mandatory && <span className="block text-micro text-ink-muted">must be covered</span>}
                </td>
              ))}
            </tr>
          );
        })}</tbody>
      </table>
      <p className="p-2 text-small text-ink-muted">Cells list the active specialists mapped as mandatory or default that assess the criterion as primary.</p>
    </div>
  );
}

function CreateCategoryDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ code: '', name: '', description: '', keywords: '' });
  const m = useMutation({ mutationFn: () => api.post('/admin/ai/categories', { ...f, keywords: f.keywords.split(',').map((k) => k.trim()).filter(Boolean) }), onSuccess: () => { toast('success', 'Category created (inactive). Map specialists, then activate it.'); void qc.invalidateQueries({ queryKey: ['admin'] }); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title="New category" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Create category</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Code" placeholder="OBSERVABILITY" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
        <TextField label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="sm:col-span-2"><TextArea label="Description" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="sm:col-span-2"><TextField label="Keywords" helper="Comma-separated" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

// ───────────── Usage (S-36) ─────────────
export function UsagePage() {
  const [groupBy, setGroupBy] = useState('model');
  const q = useQuery({ queryKey: ['admin', 'usage', groupBy], queryFn: () => api.get<{ rows: { key: string; label: string; calls: number; failures: number; inputTokens: number; outputTokens: number; estimatedCost: number | null; avgLatencyMs: number | null }[]; currency: string | null; costNote: string; from: string; to: string }>('/admin/ai/usage', { groupBy }) });
  const rows = q.data?.rows ?? [];
  return (
    <>
      <PageHeader title="AI usage and cost" subtitle={q.data ? `${fmtDate(q.data.from)} – ${fmtDate(q.data.to)}` : undefined} />
      <div className="mb-4 w-56"><Select label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} options={['model', 'agent', 'provider', 'purpose', 'day'].map((v) => ({ value: v, label: titleCase(v) }))} /></div>
      {q.error ? <ErrorState error={q.error} /> : (
        <div className="flex flex-col gap-5">
          <ChartPanel title="Calls" summary={`Provider calls grouped by ${groupBy}.`} table={{ headers: [titleCase(groupBy), 'Calls', 'Failures', 'Input tokens', 'Output tokens', `Estimated cost${q.data?.currency ? ` (${q.data.currency})` : ''}`], rows: rows.map((r) => [r.label, r.calls, r.failures, r.inputTokens, r.outputTokens, r.estimatedCost === null ? null : Number(r.estimatedCost).toFixed(4)]) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" {...AXIS} interval={0} tick={{ ...AXIS.tick, fontSize: 10 }} />
                <YAxis allowDecimals={false} {...AXIS} />
                <Tooltip cursor={{ fill: '#F3F5F7' }} contentStyle={{ borderRadius: 8, fontSize: 13 }} />
                <Bar dataKey="calls" name="Calls" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartPanel>
          <Table caption="Usage" rowKey={(r) => r.key} rows={rows} loading={q.isLoading} columns={[
            { key: 'l', header: titleCase(groupBy), cell: (r) => r.label },
            { key: 'c', header: 'Calls', align: 'right', cell: (r) => r.calls },
            { key: 'f', header: 'Failures', align: 'right', cell: (r) => r.failures },
            { key: 't', header: 'Tokens in / out', align: 'right', cell: (r) => `${fmtNum(r.inputTokens)} / ${fmtNum(r.outputTokens)}` },
            { key: 'lat', header: 'Avg time', align: 'right', cell: (r) => (r.avgLatencyMs !== null ? `${(r.avgLatencyMs / 1000).toFixed(1)} s` : '—') },
            { key: 'cost', header: 'Estimated cost', align: 'right', cell: (r) => (r.estimatedCost === null ? '—' : Number(r.estimatedCost).toFixed(4)) },
          ]} />
          <p className="text-small text-ink-muted">{q.data?.costNote}</p>
        </div>
      )}
    </>
  );
}

