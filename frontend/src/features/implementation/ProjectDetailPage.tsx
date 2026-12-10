import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Banner } from '@/components/ui/ai';
import { Badge, Button, DemoBadge, ErrorState, LoadingBlock, Modal, PageHeader, Panel, Select, TextArea, TextField } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { HealthBadge, Progress } from '@/features/home/HomePage';
import { api, errorText } from '@/lib/api';
import { fmtDate, fmtNum, relative, titleCase } from '@/lib/format';

interface Milestone { id: string; title: string; description: string | null; dueDate: string | null; status: string; weight: number; overdue: boolean; completedAt: string | null; owner: { fullName: string } | null }
interface Update { id: string; updateType: string; body: string; healthSnapshot: string | null; progressSnapshot: number | null; isDemoData: boolean; createdAt: string; author: { fullName: string } }
interface Metric {
  id: string; name: string; metricType: string; unit: string; direction: string; aggregation: string; baselineValue: number | null; plannedValue: number; targetDate: string | null; measurementMethod: string; source: string; isDemoData: boolean;
  measurements: { id: string; measuredOn: string; actualValue: number; notes: string | null; isDemoData: boolean }[]; realisedValue: number | null; attainmentPct: number | null; status: string; note: string | null; lastMeasuredOn: string | null;
}
interface Project {
  id: string; title: string; objective: string | null; status: string; health: string; progressPct: number; startDate: string | null; targetEndDate: string | null; actualEndDate: string | null;
  budgetPlanned: number | null; budgetActual: number | null; cancelReason: string | null; idea: { id: string; referenceCode: string; title: string; status: string }; owner: { id: string; fullName: string };
  milestones: Milestone[]; updates: Update[]; metrics: Metric[]; hints: string[]; allowedActions: string[];
}

const MS_STATUS = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED', 'CANCELLED'];
const statusTone = (s: string) => (s === 'DONE' ? 'success' : s === 'BLOCKED' ? 'danger' : s === 'IN_PROGRESS' ? 'info' : 'neutral') as 'success' | 'danger' | 'info' | 'neutral';
const attainTone: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { EXCEEDED: 'success', ON_TARGET: 'success', BEHIND: 'warning', WRONG_DIRECTION: 'danger', OVERDUE_NO_MEASUREMENT: 'warning', NOT_MEASURED: 'neutral' };

export function ProjectDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['project', id], queryFn: () => api.get<Project>(`/implementation/projects/${id}`) });
  const [dialog, setDialog] = useState<null | 'update' | 'cancel' | 'edit' | 'milestone' | { measure: Metric }>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['project', id] }); void qc.invalidateQueries({ queryKey: ['projects'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const msUpdate = useMutation({ mutationFn: ({ mid, status }: { mid: string; status: string }) => api.patch(`/implementation/milestones/${mid}`, { status }), onSuccess: refresh, onError: (e) => toast('error', errorText(e)) });
  const complete = useMutation({ mutationFn: () => api.post(`/implementation/projects/${id}/complete`), onSuccess: () => { toast('success', 'Project completed'); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const p = q.data!;
  const can = (a: string) => p.allowedActions.includes(a);
  const demo = p.metrics.some((m) => m.isDemoData) || p.updates.some((u) => u.isDemoData);
  const chart = p.metrics.map((m) => ({ name: m.name.length > 22 ? `${m.name.slice(0, 21)}…` : m.name, Baseline: m.baselineValue, Planned: m.plannedValue, Realised: m.realisedValue, unit: m.unit }));
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{p.title}{demo && <DemoBadge />}</span>}
        subtitle={<span><Link to={`/ideas/${p.idea.id}`} className="font-medium text-pine hover:underline">{p.idea.referenceCode} {p.idea.title}</Link> · owner {p.owner.fullName}</span>}
        actions={<>
          {can('postUpdate') && <Button onClick={() => setDialog('update')}>Post update</Button>}
          {can('edit') && <Button onClick={() => setDialog('edit')}>Edit project</Button>}
          {can('cancel') && <Button variant="ghost" onClick={() => setDialog('cancel')}>Cancel project</Button>}
          {can('complete') && <Button variant="primary" loading={complete.isPending} onClick={() => complete.mutate()}>Complete project</Button>}
        </>} />
      {p.status === 'CANCELLED' && <Banner tone="warning" title="Project cancelled">{p.cancelReason}</Banner>}
      {p.hints.map((h) => <Banner key={h} tone="warning" title={h} />)}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-panel border border-line bg-surface p-4"><p className="text-small text-ink-muted">Health</p><div className="mt-2"><HealthBadge health={p.health} status={p.status} /></div></div>
        <div className="rounded-panel border border-line bg-surface p-4"><p className="text-small text-ink-muted">Progress</p><div className="mt-2"><Progress value={p.progressPct} /></div></div>
        <div className="rounded-panel border border-line bg-surface p-4"><p className="text-small text-ink-muted">Dates</p><p className="mt-1 text-ui tnum">{fmtDate(p.startDate)} → {fmtDate(p.actualEndDate ?? p.targetEndDate)}</p></div>
        <div className="rounded-panel border border-line bg-surface p-4"><p className="text-small text-ink-muted">Budget (INR)</p><p className="mt-1 text-ui tnum">{p.budgetPlanned === null && p.budgetActual === null ? 'Not set' : `${fmtNum(p.budgetActual)} spent of ${fmtNum(p.budgetPlanned)}`}</p></div>
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          <Panel title="Milestones" actions={can('addMilestone') && <Button size="sm" onClick={() => setDialog('milestone')}>Add milestone</Button>}>
            <ol className="flex flex-col divide-y divide-line">{p.milestones.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className={clsx('h-3 w-3 shrink-0 rounded-full border-2', m.status === 'DONE' ? 'border-success bg-success' : m.status === 'CANCELLED' ? 'border-line-strong' : 'border-pine')} aria-hidden />
                <span className="min-w-0 flex-1"><span className={clsx('font-medium', m.status === 'CANCELLED' && 'line-through text-ink-muted')}>{m.title}</span><span className="block text-small text-ink-muted">weight {m.weight}{m.dueDate ? ` · due ${fmtDate(m.dueDate)}` : ''}{m.owner ? ` · ${m.owner.fullName}` : ''}{m.overdue ? ' · overdue' : ''}</span></span>
                {can('edit') ? (
                  <select aria-label={`Status of ${m.title}`} value={m.status} onChange={(e) => msUpdate.mutate({ mid: m.id, status: e.target.value })} className="h-8 rounded-control border border-line-strong px-2 text-small">
                    {MS_STATUS.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                  </select>
                ) : <Badge tone={statusTone(m.status)}>{titleCase(m.status)}</Badge>}
              </li>
            ))}</ol>
            {p.milestones.length === 0 && <p className="text-ui text-ink-muted">No milestones yet.</p>}
          </Panel>
          <Panel title="Impact: planned and realised" actions={demo ? <DemoBadge /> : undefined}>
            {p.metrics.length === 0 ? <p className="text-ui text-ink-muted">No planned metrics yet.</p> : (
              <>
                <div className="h-64" role="img" aria-label={`Planned and realised values for ${p.metrics.length} metric(s). The table below has the same data.`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                      <CartesianGrid stroke="#DCE1E7" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5B6675' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#5B6675' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="Baseline" fill="#DCE1E7" stroke="#7D8796" />
                      <Bar dataKey="Planned" fill="#FFFFFF" stroke="#5B6675" strokeDasharray="4 2" />
                      <Bar dataKey="Realised" fill="#008a6e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-3 flex flex-col divide-y divide-line">{p.metrics.map((m) => (
                  <li key={m.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{m.name} <span className="text-small font-normal text-ink-muted">({m.unit}, {m.direction === 'DECREASE' ? 'lower is better' : 'higher is better'})</span></span>
                      <Badge tone={attainTone[m.status] ?? 'neutral'}>{m.attainmentPct !== null ? `${m.attainmentPct}% of target` : titleCase(m.status)}</Badge>
                    </div>
                    <p className="mt-1 text-small tnum">Baseline {fmtNum(m.baselineValue, 2)} · planned {fmtNum(m.plannedValue, 2)} · realised {m.realisedValue === null ? 'not measured' : fmtNum(m.realisedValue, 2)}{m.lastMeasuredOn ? ` (latest ${fmtDate(m.lastMeasuredOn)})` : ''}{m.targetDate ? ` · target ${fmtDate(m.targetDate)}` : ''}</p>
                    {m.note && <p className="text-small text-warning">{m.note}</p>}
                    <p className="text-small text-ink-muted">Measured by: {m.measurementMethod}{m.source === 'AI_SUGGESTED_ACCEPTED' ? ' · from an accepted AI suggestion' : ''}</p>
                    {can('recordMeasurement') && p.status !== 'CANCELLED' && <Button size="sm" className="mt-2" onClick={() => setDialog({ measure: m })}>Record measurement</Button>}
                  </li>
                ))}</ul>
              </>
            )}
          </Panel>
        </div>
        <div className="lg:col-span-5">
          <Panel title="Updates">
            <ol className="flex flex-col gap-4">{p.updates.map((u) => (
              <li key={u.id} className="border-l-2 border-line pl-3">
                <p className="flex flex-wrap items-center gap-2 text-small"><Badge tone={u.updateType === 'BLOCKER' ? 'danger' : u.updateType === 'RISK' ? 'warning' : 'neutral'}>{titleCase(u.updateType)}</Badge><span className="font-medium">{u.author.fullName}</span><span className="text-ink-muted">{relative(u.createdAt)}</span>{u.isDemoData && <DemoBadge />}</p>
                <p className="mt-1 text-ui">{u.body}</p>
              </li>
            ))}</ol>
            {p.updates.length === 0 && <p className="text-ui text-ink-muted">No updates yet.</p>}
          </Panel>
        </div>
      </div>
      {dialog === 'update' && <UpdateDialog project={p} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog === 'cancel' && <CancelDialog project={p} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog === 'edit' && <EditDialog project={p} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog === 'milestone' && <MilestoneDialog project={p} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog && typeof dialog === 'object' && <MeasureDialog metric={dialog.measure} start={p.startDate} onClose={() => setDialog(null)} onDone={refresh} />}
    </div>
  );
}

function useAction(path: string, method: 'post' | 'patch', onDone: () => void, onClose: () => void, success: string) {
  const toast = useToast();
  return useMutation({
    mutationFn: (body: unknown) => (method === 'post' ? api.post(path, body) : api.patch(path, body)),
    onSuccess: () => { toast('success', success); onDone(); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
}

function UpdateDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState('PROGRESS');
  const [body, setBody] = useState('');
  const [health, setHealth] = useState(project.health);
  const m = useAction(`/implementation/projects/${project.id}/updates`, 'post', onDone, onClose, 'Update posted');
  return (
    <Modal open onClose={onClose} title="Post update" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={body.trim().length < 5} loading={m.isPending} onClick={() => m.mutate({ updateType: type, body, health })}>Post update</Button></>}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Select label="Type" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: 'PROGRESS', label: 'Progress' }, { value: 'RISK', label: 'Risk' }, { value: 'BLOCKER', label: 'Blocker' }]} />
          <Select label="Project health" value={health} onChange={(e) => setHealth(e.target.value)} options={[{ value: 'ON_TRACK', label: 'On track' }, { value: 'AT_RISK', label: 'At risk' }, { value: 'OFF_TRACK', label: 'Off track' }]} />
        </div>
        <TextArea label="What happened" required rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
    </Modal>
  );
}

function CancelDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const m = useAction(`/implementation/projects/${project.id}/cancel`, 'post', onDone, onClose, 'Project cancelled');
  return (
    <Modal open onClose={onClose} title="Cancel project" size="sm" busy={m.isPending} footer={<><Button onClick={onClose}>Keep project</Button><Button variant="danger" disabled={reason.trim().length < 20} loading={m.isPending} onClick={() => m.mutate({ reason })}>Cancel project</Button></>}>
      <p className="mb-3 text-ui">The idea returns to approved, so a new project can be planned.</p>
      <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} helper="At least 20 characters." />
    </Modal>
  );
}

function EditDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ status: project.status, health: project.health, targetEndDate: project.targetEndDate?.slice(0, 10) ?? '', budgetActual: project.budgetActual?.toString() ?? '' });
  const m = useAction(`/implementation/projects/${project.id}`, 'patch', onDone, onClose, 'Project updated');
  return (
    <Modal open onClose={onClose} title="Edit project" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate({ status: f.status, health: f.health, targetEndDate: f.targetEndDate || undefined, budgetActual: f.budgetActual ? Number(f.budgetActual) : undefined })}>Save changes</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={[{ value: 'PLANNED', label: 'Planned' }, { value: 'ACTIVE', label: 'Active' }, { value: 'ON_HOLD', label: 'On hold' }]} />
        <Select label="Health" value={f.health} onChange={(e) => setF({ ...f, health: e.target.value })} options={[{ value: 'ON_TRACK', label: 'On track' }, { value: 'AT_RISK', label: 'At risk' }, { value: 'OFF_TRACK', label: 'Off track' }]} />
        <TextField label="Target end date" type="date" value={f.targetEndDate} onChange={(e) => setF({ ...f, targetEndDate: e.target.value })} />
        <TextField label="Budget spent (INR)" type="number" min={0} value={f.budgetActual} onChange={(e) => setF({ ...f, budgetActual: e.target.value })} />
      </div>
    </Modal>
  );
}

function MilestoneDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ title: '', dueDate: '', weight: '1' });
  const m = useAction(`/implementation/projects/${project.id}/milestones`, 'post', onDone, onClose, 'Milestone added');
  return (
    <Modal open onClose={onClose} title="Add milestone" size="sm" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={f.title.trim().length < 3} loading={m.isPending} onClick={() => m.mutate({ title: f.title, dueDate: f.dueDate || undefined, weight: Number(f.weight) })}>Add milestone</Button></>}>
      <div className="flex flex-col gap-3">
        <TextField label="Title" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <div className="grid grid-cols-2 gap-3"><TextField label="Due" type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /><TextField label="Weight (1–10)" type="number" min={1} max={10} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

function MeasureDialog({ metric, start, onClose, onDone }: { metric: Metric; start: string | null; onClose: () => void; onDone: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ measuredOn: today, actualValue: '', notes: '', evidenceUrl: '' });
  const m = useAction(`/impact/metrics/${metric.id}/measurements`, 'post', onDone, onClose, 'Measurement recorded');
  return (
    <Modal open onClose={onClose} title={`Record ${metric.name}`} size="sm" busy={m.isPending}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={f.actualValue === ''} loading={m.isPending} onClick={() => m.mutate({ measuredOn: f.measuredOn, actualValue: Number(f.actualValue), notes: f.notes || undefined, evidenceUrl: f.evidenceUrl || undefined })}>Record measurement</Button></>}>
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Measured on" type="date" required max={today} min={start?.slice(0, 10)} value={f.measuredOn} onChange={(e) => setF({ ...f, measuredOn: e.target.value })} />
          <TextField label={`Value (${metric.unit})`} type="number" required value={f.actualValue} onChange={(e) => setF({ ...f, actualValue: e.target.value })} />
        </div>
        <TextArea label="Notes" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <TextField label="Evidence link" type="url" placeholder="https://" value={f.evidenceUrl} onChange={(e) => setF({ ...f, evidenceUrl: e.target.value })} />
        <p className="text-small text-ink-muted">One measurement per day. {metric.aggregation === 'SUM' ? 'Values add up over time.' : 'The latest value counts.'}</p>
      </div>
    </Modal>
  );
}
