import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { AiMark, Banner } from '@/components/ui/ai';
import { Badge, Button, ErrorState, LoadingBlock, PageHeader, Panel, Select, TextArea, TextField } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCategories, useDepartments } from '@/lib/queries';
import type { IdeaDetail } from './types';

const schema = z.object({
  title: z.string().trim().min(5, 'Use at least 5 characters.').max(150),
  description: z.string().trim().max(5000),
  problemStatement: z.string().trim().max(2000).optional(),
  proposedSolution: z.string().trim().max(3000).optional(),
  expectedImpact: z.string().trim().max(1000).optional(),
  targetUsers: z.string().trim().max(500).optional(),
  estimatedEffort: z.enum(['', 'S', 'M', 'L', 'XL']).optional(),
  departmentId: z.string().optional(),
  categoryHints: z.array(z.string()).max(3).optional(),
  changeSummary: z.string().trim().max(500).optional(),
});
type Form = z.infer<typeof schema>;

interface SimilarMatch { ideaId: string; referenceCode: string; title: string | null; status: string; similarity: number; relationship: string }

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function SimilarIdeasHint({ title, description, excludeId }: { title: string; description: string; excludeId?: string }) {
  const t = useDebounced(title, 700);
  const d = useDebounced(description, 700);
  const enabled = t.trim().length >= 5 && d.trim().length >= 30;
  const q = useQuery({ queryKey: ['similar-check', t, d, excludeId], queryFn: () => api.post<{ method: string; matches: SimilarMatch[] }>('/ideas/similar-check', { title: t, description: d, excludeIdeaId: excludeId }), enabled, staleTime: 60_000 });
  if (!enabled || !q.data?.matches.length) return null;
  return (
    <Panel variant="ai" title={<span className="flex items-center gap-2 font-semibold">{q.data.matches.length} similar idea{q.data.matches.length === 1 ? '' : 's'} already exist</span>} actions={<AiMark method={q.data.method === 'EMBEDDING' ? 'Semantic similarity' : 'Text match (lower confidence)'} />}>
      <p className="mb-2 text-small text-ink-muted">You can still submit. Linking related ideas helps reviewers combine efforts.</p>
      <ul className="flex flex-col gap-1.5">
        {q.data.matches.map((m) => (
          <li key={m.ideaId} className="flex items-center justify-between gap-2 text-ui">
            <span><span className="text-ink-muted tnum">{m.referenceCode}</span> {m.title ?? 'A similar idea exists in another team'} <StatusBadge status={m.status as IdeaStatus} /></span>
            <span className="flex items-center gap-2"><Badge tone={m.relationship === 'POTENTIAL_DUPLICATE' ? 'warning' : 'neutral'}>{m.relationship === 'POTENTIAL_DUPLICATE' ? 'Potential duplicate' : m.relationship === 'RELATED' ? 'Related' : 'Possibly related'}</Badge><span className="text-small tnum">{Math.round(m.similarity * 100)}%</span></span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function IdeaFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const depts = useDepartments();
  const cats = useCategories();
  const existing = useQuery({ queryKey: ['idea', id], queryFn: () => api.get<IdeaDetail>(`/ideas/${id}`), enabled: editing });
  const revisions = useQuery({ queryKey: ['idea', id, 'comments'], queryFn: () => api.get<{ commentType: string; body: string; createdAt: string }[]>(`/ideas/${id}/comments`), enabled: editing && existing.data?.status === 'NEEDS_REVISION' });
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, reset, control, setValue, formState: { errors, isSubmitting, isDirty } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { description: '', categoryHints: [] } });

  useEffect(() => {
    if (existing.data) {
      const i = existing.data;
      reset({ title: i.title, description: i.description, problemStatement: i.problemStatement ?? '', proposedSolution: i.proposedSolution ?? '', expectedImpact: i.expectedImpact ?? '',
        targetUsers: i.targetUsers ?? '', estimatedEffort: (i.estimatedEffort ?? '') as Form['estimatedEffort'], departmentId: i.department.id, categoryHints: i.categoryHints ?? [] });
    }
  }, [existing.data, reset]);

  const title = useWatch({ control, name: 'title' }) ?? '';
  const description = useWatch({ control, name: 'description' }) ?? '';
  const hints = useWatch({ control, name: 'categoryHints' }) ?? [];
  const lengths = useWatch({ control }) as Partial<Record<keyof Form, string>>;

  const save = useMutation({
    mutationFn: async ({ f, submit }: { f: Form; submit: boolean }) => {
      const payload = { ...f, estimatedEffort: f.estimatedEffort || undefined, departmentId: f.departmentId || undefined, changeSummary: undefined };
      let ideaId = id;
      if (editing) {
        if (isDirty) await api.patch(`/ideas/${id}`, { ...payload, rowVersion: existing.data!.rowVersion, changeSummary: f.changeSummary || undefined });
      } else {
        ideaId = (await api.post<IdeaDetail>('/ideas', payload)).id;
      }
      if (submit) await api.post(`/ideas/${ideaId}/submit`, { changeSummary: f.changeSummary || undefined });
      return ideaId!;
    },
    onSuccess: (ideaId, { submit }) => {
      void qc.invalidateQueries({ queryKey: ['ideas'] });
      void qc.invalidateQueries({ queryKey: ['idea', ideaId] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast('success', submit ? 'Idea submitted' : 'Draft saved');
      nav(submit ? `/ideas/${ideaId}?run=live` : `/ideas/${ideaId}`);
    },
    onError: (e) => setFormError(e instanceof ApiError && e.code === 'CONCURRENT_MODIFICATION' ? 'This idea changed since you opened it. Reload to see the latest version.' : errorText(e)),
  });

  if (editing && existing.isLoading) return <LoadingBlock rows={6} />;
  if (editing && existing.error) return <ErrorState error={existing.error} />;
  const status = existing.data?.status;
  const canSubmit = !editing || ['DRAFT', 'AI_EVALUATED', 'NEEDS_REVISION'].includes(status ?? '');
  const requests = (revisions.data ?? []).filter((c) => c.commentType === 'SYSTEM' || c.commentType === 'DECISION_NOTE').slice(-1)[0];
  const toggleHint = (cid: string) => setValue('categoryHints', hints.includes(cid) ? hints.filter((x) => x !== cid) : hints.length < 3 ? [...hints, cid] : hints, { shouldDirty: true });

  return (
    <form onSubmit={handleSubmit((f) => save.mutate({ f, submit: true }))} noValidate>
      <PageHeader title={editing ? `Edit ${existing.data?.referenceCode}` : 'Submit an idea'} subtitle={editing ? 'Saving creates a new version. Submitting runs the AI evaluation again.' : 'Describe the problem and what you would change. The AI specialists respond in about a minute.'} />
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          {formError && <Banner tone="danger" title={formError} />}
          {status === 'NEEDS_REVISION' && requests && <Banner tone="warning" title="Requested changes"><p className="whitespace-pre-line">{requests.body}</p></Banner>}
          <Panel>
            <div className="flex flex-col gap-4">
              <TextField label="Title" required counter={{ value: lengths.title?.length ?? 0, max: 150 }} error={errors.title?.message} placeholder="A short name people will recognise" {...register('title')} />
              <TextArea label="Description" required rows={6} counter={{ value: lengths.description?.length ?? 0, max: 5000 }} error={errors.description?.message}
                helper="What happens today, what you would change, and who benefits." {...register('description')} />
              <SimilarIdeasHint title={title} description={description} excludeId={id} />
              <TextArea label="Expected impact" rows={2} counter={{ value: lengths.expectedImpact?.length ?? 0, max: 1000 }} helper="Numbers help: hours saved, errors avoided, cost reduced." {...register('expectedImpact')} />
            </div>
          </Panel>
          <Panel title="More detail (optional)">
            <p className="mb-3 text-small text-ink-muted">These fields give the specialists more to work with and usually raise the confidence of the evaluation.</p>
            <div className="flex flex-col gap-4">
              <TextArea label="Problem statement" rows={3} counter={{ value: lengths.problemStatement?.length ?? 0, max: 2000 }} {...register('problemStatement')} />
              <TextArea label="Proposed solution" rows={3} counter={{ value: lengths.proposedSolution?.length ?? 0, max: 3000 }} {...register('proposedSolution')} />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Who benefits" {...register('targetUsers')} />
                <Select label="Rough effort" placeholder="Not sure" options={[{ value: 'S', label: 'Small (days)' }, { value: 'M', label: 'Medium (weeks)' }, { value: 'L', label: 'Large (1–3 months)' }, { value: 'XL', label: 'Very large (quarter+)' }]} {...register('estimatedEffort')} />
              </div>
            </div>
          </Panel>
        </div>
        <div className="flex flex-col gap-4 lg:col-span-4">
          <Panel title="Where it belongs">
            <div className="flex flex-col gap-4">
              <Select label="Department" helper={`Defaults to yours (${user?.department.name}).`} placeholder="My department" options={(depts.data ?? []).map((d) => ({ value: d.id, label: d.name }))} {...register('departmentId')} />
              <fieldset>
                <legend className="text-ui font-medium">Category hints</legend>
                <p className="mb-2 text-small text-ink-muted">Optional, up to 3. The AI classifies the idea anyway.</p>
                <div className="flex flex-wrap gap-1.5">
                  {(cats.data ?? []).map((c) => (
                    <button key={c.id} type="button" aria-pressed={hints.includes(c.id)} onClick={() => toggleHint(c.id)} title={c.description}
                      className={`rounded-control border px-2 py-1 text-small ${hints.includes(c.id) ? 'border-pine bg-pine-tint text-pine' : 'border-line-strong hover:bg-canvas'}`}>{c.name}</button>
                  ))}
                </div>
              </fieldset>
              {editing && <TextField label="What changed" placeholder="e.g. Defined how idle is detected" {...register('changeSummary')} />}
            </div>
          </Panel>
        </div>
      </div>
      <div className="sticky bottom-0 -mx-4 mt-6 flex justify-end gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:-mx-6 lg:px-6">
        {editing ? <Link to={`/ideas/${id}`}><Button type="button">Cancel</Button></Link> : null}
        {(!editing || status === 'DRAFT') && <Button type="button" loading={save.isPending && !save.variables?.submit} onClick={handleSubmit((f) => save.mutate({ f, submit: false }))}>Save draft</Button>}
        {editing && status !== 'DRAFT' && <Button type="button" disabled={!isDirty} loading={save.isPending && !save.variables?.submit} onClick={handleSubmit((f) => save.mutate({ f, submit: false }))}>Save changes</Button>}
        {canSubmit && <Button variant="primary" type="submit" loading={isSubmitting || (save.isPending && save.variables?.submit)}>{status && status !== 'DRAFT' ? 'Resubmit idea' : 'Submit idea'}</Button>}
      </div>
    </form>
  );
}
