import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AiMark, Banner } from '@/components/ui/ai';
import { Button, ErrorState, LoadingBlock, PageHeader, Panel, Select, TextArea, TextField } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import type { IdeaDetail } from '../ideas/types';

interface Milestone { title: string; dueDate: string; weight: number }
interface Metric { name: string; metricType: string; unit: string; direction: 'INCREASE' | 'DECREASE'; aggregation: 'SUM' | 'LATEST'; baselineValue: string; plannedValue: string; targetDate: string; measurementMethod: string; sourceSuggestionId: string | null }
const TYPES = ['TIME_SAVED', 'COST_SAVED', 'REVENUE', 'ERROR_REDUCTION', 'COMPLIANCE', 'SATISFACTION', 'OTHER'].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase().replace('_', ' ') }));
const blankMetric = (): Metric => ({ name: '', metricType: 'TIME_SAVED', unit: '', direction: 'DECREASE', aggregation: 'LATEST', baselineValue: '', plannedValue: '', targetDate: '', measurementMethod: '', sourceSuggestionId: null });

export function CreateProjectPage() {
  const [p] = useSearchParams();
  const ideaId = p.get('idea');
  const nav = useNavigate();
  const toast = useToast();
  const idea = useQuery({ queryKey: ['idea', ideaId], queryFn: () => api.get<IdeaDetail>(`/ideas/${ideaId}`), enabled: !!ideaId });
  const owners = useQuery({ queryKey: ['lookup', 'IMPLEMENTATION_OWNER'], queryFn: () => api.get<{ id: string; fullName: string; department: { name: string } }[]>('/users/lookup', { q: '', role: 'IMPLEMENTATION_OWNER' }) });
  const decisions = useQuery({ queryKey: ['idea', ideaId, 'decisions'], queryFn: () => api.get<{ decision: string; implementationOwner: { id: string } | null }[]>(`/ideas/${ideaId}/decisions`), enabled: !!ideaId });
  const suggestions = useQuery({ queryKey: ['idea', ideaId, 'suggestions'], queryFn: () => api.get<{ id: string; category: string; status: string; title: string; details: { name?: string; unit?: string; measurementMethod?: string } | null }[]>(`/ideas/${ideaId}/suggestions`), enabled: !!ideaId });
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10));
  const [budget, setBudget] = useState('');
  const [milestones, setMilestones] = useState<Milestone[]>([{ title: '', dueDate: '', weight: 1 }]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (idea.data && !title) setTitle(idea.data.title); }, [idea.data, title]);
  useEffect(() => { const o = decisions.data?.find((d) => d.decision === 'APPROVED')?.implementationOwner?.id; if (o && !ownerId) setOwnerId(o); }, [decisions.data, ownerId]);
  useEffect(() => {
    // Accepted success-metric suggestions pre-fill planned metrics (BR-I03); the owner completes the numbers.
    const accepted = (suggestions.data ?? []).filter((s) => s.category === 'SUCCESS_METRIC' && ['ACCEPTED', 'APPLIED'].includes(s.status));
    if (accepted.length && metrics.length === 0) setMetrics(accepted.slice(0, 10).map((s) => ({ ...blankMetric(), name: s.details?.name ?? s.title, unit: s.details?.unit ?? '', measurementMethod: s.details?.measurementMethod ?? '', sourceSuggestionId: s.id })));
  }, [suggestions.data, metrics.length]);

  const create = useMutation({
    mutationFn: () => api.post<{ id: string }>(`/ideas/${ideaId}/implementation`, {
      ownerId: ownerId || undefined, title, objective: objective || undefined, startDate: start, targetEndDate: end, budgetPlanned: budget ? Number(budget) : undefined,
      milestones: milestones.filter((m) => m.title.trim()).map((m) => ({ title: m.title, dueDate: m.dueDate || undefined, weight: m.weight })),
      metrics: metrics.map((m) => ({ ...m, baselineValue: m.baselineValue === '' ? undefined : Number(m.baselineValue), plannedValue: Number(m.plannedValue), targetDate: m.targetDate || undefined, sourceSuggestionId: m.sourceSuggestionId ?? undefined })),
    }),
    onSuccess: (r) => { toast('success', 'Project created'); nav(`/implementation/${r.id}`); },
    onError: (e) => setError(errorText(e)),
  });
  if (!ideaId) return <ErrorState error={{ message: 'Open this page from an approved idea.' }} />;
  if (idea.isLoading) return <LoadingBlock rows={6} />;
  if (idea.error) return <ErrorState error={idea.error} />;
  const setM = (i: number, patch: Partial<Metric>) => setMetrics((ms) => ms.map((m, k) => (k === i ? { ...m, ...patch } : m)));
  const ready = milestones.some((m) => m.title.trim()) && metrics.length > 0;
  return (
    <>
      <PageHeader title="Create project" subtitle={`${idea.data!.referenceCode} · ${idea.data!.title}`} />
      <div className="flex flex-col gap-4">
        {error && <Banner tone="danger" title={error} />}
        <Panel title="Project">
          <div className="grid gap-4 md:grid-cols-2">
            <TextField label="Title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            <Select label="Owner" required placeholder="Choose an implementation owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} options={(owners.data ?? []).map((o) => ({ value: o.id, label: `${o.fullName} · ${o.department.name}` }))} />
            <TextField label="Start date" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
            <TextField label="Target end date" type="date" required value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            <TextField label="Planned budget (INR)" type="number" min={0} value={budget} onChange={(e) => setBudget(e.target.value)} />
            <div className="md:col-span-2"><TextArea label="Objective" rows={2} value={objective} onChange={(e) => setObjective(e.target.value)} /></div>
          </div>
        </Panel>
        <Panel title="Milestones" actions={<Button size="sm" icon={<Plus size={14} />} disabled={milestones.length >= 20} onClick={() => setMilestones((m) => [...m, { title: '', dueDate: '', weight: 1 }])}>Add milestone</Button>}>
          <p className="mb-3 text-small text-ink-muted">Progress = done weight ÷ total weight of milestones that are not cancelled.</p>
          <div className="flex flex-col gap-3">{milestones.map((m, i) => (
            <div key={i} className="grid items-end gap-3 md:grid-cols-[1fr_160px_100px_auto]">
              <TextField label={`Milestone ${i + 1}`} value={m.title} onChange={(e) => setMilestones((ms) => ms.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} />
              <TextField label="Due" type="date" value={m.dueDate} min={start} onChange={(e) => setMilestones((ms) => ms.map((x, k) => (k === i ? { ...x, dueDate: e.target.value } : x)))} />
              <TextField label="Weight" type="number" min={1} max={10} value={m.weight} onChange={(e) => setMilestones((ms) => ms.map((x, k) => (k === i ? { ...x, weight: Number(e.target.value) } : x)))} />
              <Button variant="ghost" aria-label={`Remove milestone ${i + 1}`} icon={<Trash2 size={14} />} onClick={() => setMilestones((ms) => ms.filter((_, k) => k !== i))} />
            </div>
          ))}</div>
        </Panel>
        <Panel title="Planned impact metrics" actions={<Button size="sm" icon={<Plus size={14} />} disabled={metrics.length >= 10} onClick={() => setMetrics((m) => [...m, blankMetric()])}>Add metric</Button>}>
          <p className="mb-3 text-small text-ink-muted">Planned values are targets, not results. Realised values come from measurements recorded later.</p>
          {metrics.length === 0 && <p className="text-ui text-ink-muted">No metrics yet. The project stays planned until it has at least one milestone and one metric.</p>}
          <div className="flex flex-col gap-4">{metrics.map((m, i) => (
            <div key={i} className="rounded-panel border border-line p-3">
              {m.sourceSuggestionId && <div className="mb-2"><AiMark method="From an accepted suggestion" /></div>}
              <div className="grid gap-3 md:grid-cols-3">
                <TextField label="Name" required value={m.name} onChange={(e) => setM(i, { name: e.target.value })} />
                <Select label="Type" value={m.metricType} onChange={(e) => setM(i, { metricType: e.target.value })} options={TYPES} />
                <TextField label="Unit" required placeholder="hours/week" value={m.unit} onChange={(e) => setM(i, { unit: e.target.value })} />
                <Select label="Good direction" value={m.direction} onChange={(e) => setM(i, { direction: e.target.value as Metric['direction'] })} options={[{ value: 'DECREASE', label: 'Lower is better' }, { value: 'INCREASE', label: 'Higher is better' }]} />
                <Select label="Realised value" value={m.aggregation} onChange={(e) => setM(i, { aggregation: e.target.value as Metric['aggregation'] })} options={[{ value: 'LATEST', label: 'Latest measurement' }, { value: 'SUM', label: 'Sum of measurements' }]} />
                <TextField label="Target date" type="date" value={m.targetDate} onChange={(e) => setM(i, { targetDate: e.target.value })} />
                <TextField label="Baseline" type="number" required={m.aggregation === 'LATEST'} value={m.baselineValue} onChange={(e) => setM(i, { baselineValue: e.target.value })} />
                <TextField label="Planned value" type="number" required value={m.plannedValue} onChange={(e) => setM(i, { plannedValue: e.target.value })} />
                <TextField label="How it is measured" required value={m.measurementMethod} onChange={(e) => setM(i, { measurementMethod: e.target.value })} />
              </div>
              <div className="mt-2 text-right"><Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setMetrics((ms) => ms.filter((_, k) => k !== i))}>Remove metric</Button></div>
            </div>
          ))}</div>
        </Panel>
        <div className="flex items-center justify-end gap-3">
          {!ready && <span className="text-small text-ink-muted">Without a milestone and a metric the project starts as planned.</span>}
          <Button onClick={() => nav(-1)}>Cancel</Button>
          <Button variant="primary" disabled={!title || !start || !end} loading={create.isPending} onClick={() => create.mutate()}>Create project</Button>
        </div>
      </div>
    </>
  );
}
