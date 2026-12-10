import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Pencil, Send, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { HealthBadge, Progress } from '@/features/home/HomePage';
import { AiMark, Banner } from '@/components/ui/ai';
import { Avatar, Badge, Button, DemoBadge, ErrorState, LoadingBlock, Modal, Panel, Select, Tabs, TextArea, TextField } from '@/components/ui/primitives';
import { LoopRail, STATUS, StatusBadge } from '@/components/ui/status';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, titleCase } from '@/lib/format';
import { EvaluationTab } from './EvaluationTab';
import { AssignReviewersDialog, DiscussionTab, HistoryTab, ReviewsTab, SimilarTab, SuggestionsTab } from './IdeaTabs';
import type { HistoryRow, IdeaDetail } from './types';

type Tab = 'overview' | 'evaluation' | 'similar' | 'suggestions' | 'discussion' | 'reviews' | 'history';

export function IdeaDetailPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, can } = useAuth();
  const live = params.get('run') === 'live';
  const idea = useQuery({ queryKey: ['idea', id], queryFn: () => api.get<IdeaDetail>(`/ideas/${id}`), refetchInterval: (q) => (q.state.data?.status === 'SUBMITTED' ? 3000 : false) });
  const history = useQuery({ queryKey: ['idea', id, 'history'], queryFn: () => api.get<HistoryRow[]>(`/ideas/${id}/history`), enabled: !!idea.data });
  const defaultTab: Tab = live || ['SUBMITTED', 'AI_EVALUATED'].includes(idea.data?.status ?? '') ? 'evaluation' : 'overview';
  const tab = (params.get('tab') as Tab) ?? defaultTab;
  const setTab = (t: Tab) => { const n = new URLSearchParams(params); n.set('tab', t); n.delete('run'); setParams(n, { replace: true }); };
  const onLiveDone = useCallback(() => { const n = new URLSearchParams(params); if (n.has('run')) { n.delete('run'); n.set('tab', 'evaluation'); setParams(n, { replace: true }); } }, [params, setParams]);

  if (idea.isLoading) return <LoadingBlock rows={8} />;
  if (idea.error) return idea.error instanceof ApiError && idea.error.status === 404 ? <NotVisible /> : <ErrorState error={idea.error} retry={() => void idea.refetch()} />;
  const i = idea.data!;
  const isReviewer = i.reviewers.some((r) => r.reviewer.id === user?.id);
  const showReviews = can('reviews:perform') || can('reviews:assign') || can('decisions:make') || (i.submitter.id === user?.id && i.status !== 'DRAFT');
  const showSuggestions = i.submitter.id === user?.id || can('reviews:perform') || can('decisions:make') || can('ideas:read_all');
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    ...(i.status !== 'DRAFT' ? [{ id: 'evaluation' as const, label: 'Evaluation' }, { id: 'similar' as const, label: 'Similar ideas', count: i.counts.openSimilarities }] : []),
    ...(i.status !== 'DRAFT' && showSuggestions ? [{ id: 'suggestions' as const, label: 'Suggestions', count: i.counts.proposedSuggestions }] : []),
    ...(i.status !== 'DRAFT' ? [{ id: 'discussion' as const, label: 'Discussion', count: i.counts.comments }] : []),
    ...(showReviews && i.status !== 'DRAFT' ? [{ id: 'reviews' as const, label: 'Reviews' }] : []),
    { id: 'history', label: 'History' },
  ];
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex flex-wrap items-center gap-2 text-small text-ink-muted"><span className="tnum">{i.referenceCode}</span>· {i.department.name} · {i.submitter.fullName}{i.submittedAt && ` · submitted ${fmtDate(i.submittedAt)}`}{i.source === 'SAMPLE_DATASET' && <DemoBadge />}</p>
            <h1 className="mt-1 text-h1 font-semibold">{i.title}</h1>
          </div>
          <div className="flex items-center gap-2">{isReviewer && <Badge tone="info">You review this idea</Badge>}<StatusBadge status={i.status} /></div>
        </div>
        <LoopRail status={i.status} history={history.data ?? []} revisionCount={i.revisionCount} />
      </header>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <Tabs label="Idea sections" items={tabs} value={tabs.some((t) => t.id === tab) ? tab : 'overview'} onChange={setTab} />
          {tab === 'overview' && <Overview idea={i} />}
          {tab === 'evaluation' && <EvaluationTab idea={i} live={live} onLiveDone={onLiveDone} />}
          {tab === 'similar' && <SimilarTab idea={i} />}
          {tab === 'suggestions' && <SuggestionsTab idea={i} />}
          {tab === 'discussion' && <DiscussionTab idea={i} />}
          {tab === 'reviews' && <ReviewsTab idea={i} />}
          {tab === 'history' && <HistoryTab idea={i} history={history.data ?? []} />}
        </div>
        <aside className="lg:col-span-4"><DecisionColumn idea={i} onTab={setTab} /></aside>
      </div>
    </div>
  );
}

function NotVisible() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-h1 font-semibold">Idea not found</h1>
      <p className="mt-2 text-ui text-ink-muted">It may not exist, or you may not have access to it.</p>
      <Link to="/ideas"><Button className="mt-4">Back to ideas</Button></Link>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return <div><h3 className="text-ui font-semibold">{label}</h3><p className="mt-1 max-w-read whitespace-pre-line text-body">{value}</p></div>;
}

function Overview({ idea }: { idea: IdeaDetail }) {
  const links = useQuery({ queryKey: ['idea', idea.id, 'links'], queryFn: () => api.get<{ id: string; linkType: string; direction: string; otherIdea: { id: string; referenceCode: string; title: string | null; status: string; restricted: boolean } }[]>(`/ideas/${idea.id}/links`) });
  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <div className="flex flex-col gap-4">
          <Field label="Description" value={idea.description} />
          <Field label="Expected impact" value={idea.expectedImpact} />
          <Field label="Problem statement" value={idea.problemStatement} />
          <Field label="Proposed solution" value={idea.proposedSolution} />
          <Field label="Who benefits" value={idea.targetUsers} />
          {idea.estimatedEffort && <Field label="Rough effort" value={{ S: 'Small (days)', M: 'Medium (weeks)', L: 'Large (1–3 months)', XL: 'Very large (quarter+)' }[idea.estimatedEffort] ?? idea.estimatedEffort} />}
          {!idea.problemStatement && !idea.proposedSolution && idea.status !== 'DRAFT' && <p className="text-small text-ink-muted">Only the title, description and expected impact were provided.</p>}
        </div>
      </Panel>
      {idea.categories.length > 0 && (
        <Panel title="Categories" actions={<AiMark />}>
          <div className="flex flex-wrap gap-2">{idea.categories.map((c) => <span key={c.id} title={c.rationale}><Badge tone={c.primary ? 'pine' : 'neutral'}>{c.source === 'MANUAL' ? '👤 ' : ''}{c.name}{c.primary ? ' · primary' : ''}</Badge></span>)}</div>
        </Panel>
      )}
      {!!links.data?.length && (
        <Panel title="Linked ideas">
          <ul className="flex flex-col gap-2">{links.data.map((l) => (
            <li key={l.id} className="flex items-center gap-2 text-ui">
              <Badge>{titleCase(l.linkType)}</Badge>
              {l.otherIdea.restricted ? <span><span className="tnum text-ink-muted">{l.otherIdea.referenceCode}</span> {l.otherIdea.title ?? 'An idea in another team'}</span> : <Link to={`/ideas/${l.otherIdea.id}`} className="font-medium hover:text-pine"><span className="tnum text-ink-muted">{l.otherIdea.referenceCode}</span> {l.otherIdea.title}</Link>}
              <StatusBadge status={l.otherIdea.status as IdeaDetail['status']} />
            </li>
          ))}</ul>
        </Panel>
      )}
    </div>
  );
}

const NEXT: Partial<Record<IdeaDetail['status'], string>> = {
  DRAFT: 'Only you can see this draft. Submit it to get feedback from the AI specialists.',
  SUBMITTED: 'The AI specialists are evaluating the idea. This usually takes about a minute.',
  AI_EVALUATED: 'The owner can refine the idea using the evaluation, then send it to review.',
  UNDER_REVIEW: 'Assigned reviewers are writing their reviews. When all are in, it moves to the committee or back for revision.',
  NEEDS_REVISION: 'The owner revises the idea with the requested changes and resubmits it.',
  COMMITTEE_REVIEW: 'The innovation committee decides: approve, reject, park or ask for revision.',
  APPROVED: 'Waiting for an implementation project with an owner, milestones and impact targets.',
  PARKED: 'On hold. It returns to the committee on its revisit date.',
  IN_IMPLEMENTATION: 'The project owner is delivering it and recording impact.',
  COMPLETED: 'Delivered. Impact measurements can still be added.',
};

function DecisionColumn({ idea, onTab }: { idea: IdeaDetail; onTab: (t: Tab) => void }) {
  const a = (x: string) => idea.allowedActions.includes(x);
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<'decide' | 'withdraw' | 'reopen' | 'assign' | 'delete' | 'merge' | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }); void qc.invalidateQueries({ queryKey: ['ideas'] }); };
  const send = useMutation({ mutationFn: () => api.post(`/ideas/${idea.id}/send-to-review`), onSuccess: () => { toast('success', 'Sent to review'); refresh(); onTab('reviews'); }, onError: (e) => toast('error', errorText(e)) });
  const submit = useMutation({ mutationFn: () => api.post(`/ideas/${idea.id}/submit`), onSuccess: () => { toast('success', 'Idea submitted'); refresh(); nav(`/ideas/${idea.id}?run=live`); }, onError: (e) => toast('error', errorText(e)) });
  const del = useMutation({ mutationFn: () => api.del(`/ideas/${idea.id}`), onSuccess: () => { toast('success', 'Draft deleted'); refresh(); nav('/ideas?view=mine'); }, onError: (e) => toast('error', errorText(e)) });
  const ev = idea.currentEvaluation;
  const warnings = [
    ev?.clarityStatus === 'NEEDS_CLARIFICATION' && 'The evaluation asks for more detail.',
    ev?.reportStatus === 'PARTIAL' && 'The evaluation is partial.',
    idea.counts.openSimilarities > 0 && `${idea.counts.openSimilarities} similar idea${idea.counts.openSimilarities === 1 ? ' is' : 's are'} still open.`,
  ].filter(Boolean) as string[];
  return (
    <div className="flex flex-col gap-4 lg:sticky lg:top-4">
      <Panel title="What happens next">
        <p className="text-ui">{NEXT[idea.status] ?? STATUS[idea.status].meaning}</p>
        {a('sendToReview') && warnings.length > 0 && <div className="mt-3"><Banner tone="warning" title="Before you send it">{warnings.join(' ')} You can still send it.</Banner></div>}
        <div className="mt-4 flex flex-col gap-2">
          {a('decide') && <Button variant="primary" onClick={() => setDialog('decide')}>Record decision</Button>}
          {a('review') && <Button variant="primary" onClick={() => onTab('reviews')}>Write your review</Button>}
          {a('sendToReview') && <Button variant="primary" icon={<Send size={16} />} loading={send.isPending} onClick={() => send.mutate()}>Send to review</Button>}
          {idea.status === 'DRAFT' && a('submit') && <Button variant="primary" loading={submit.isPending} onClick={() => submit.mutate()}>Submit idea</Button>}
          {a('createProject') && <Link to={`/implementation/new?idea=${idea.id}`}><Button variant="primary" className="w-full">Create project</Button></Link>}
          {a('edit') && <Link to={`/ideas/${idea.id}/edit`}><Button className="w-full" icon={<Pencil size={16} />}>{idea.status === 'NEEDS_REVISION' ? 'Revise idea' : 'Edit idea'}</Button></Link>}
          {a('reopen') && <Button onClick={() => setDialog('reopen')}>Return to committee</Button>}
          {a('assignReviewers') && <Button onClick={() => setDialog('assign')}>Assign reviewer</Button>}
          {a('merge') && idea.counts.openSimilarities > 0 && <Button onClick={() => setDialog('merge')}>Merge into another idea</Button>}
          {a('withdraw') && <Button variant="ghost" onClick={() => setDialog('withdraw')}>Withdraw idea</Button>}
          {a('delete') && <Button variant="ghost" icon={<Trash2 size={16} />} onClick={() => setDialog('delete')}>Delete draft</Button>}
        </div>
      </Panel>
      {ev && (
        <Panel title="AI evaluation" variant={ev.reportStatus === 'COMPLETE' ? 'ai' : 'provisional'} actions={<AiMark />}>
          <button onClick={() => onTab('evaluation')} className="flex w-full items-center justify-between text-left">
            <span><span className="text-h1 font-bold tnum">{ev.overallScore === null ? '—' : Math.round(Number(ev.overallScore))}</span><span className="text-small text-ink-muted"> / 100{ev.scoreLow !== null && ev.scoreHigh !== null && Math.round(Number(ev.scoreLow)) !== Math.round(Number(ev.scoreHigh)) ? ` · likely ${Math.round(Number(ev.scoreLow))}–${Math.round(Number(ev.scoreHigh))}` : ''}</span>
              <span className="block text-small text-ink-muted">{ev.reportStatus === 'HEURISTIC' ? 'Heuristic estimate' : `${titleCase(ev.confidence)} confidence`}{ev.reportStatus === 'PARTIAL' ? ' · partial' : ''}</span></span>
            <ArrowRight size={16} aria-hidden />
          </button>
          <p className="mt-2 text-small text-ink-muted">Advisory only. People make the decision.</p>
        </Panel>
      )}
      {idea.reviewers.length > 0 && (
        <Panel title="Reviewers">
          <ul className="flex flex-col gap-2">{idea.reviewers.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-ui"><Avatar name={r.reviewer.fullName} size={24} /><span className="flex-1">{r.reviewer.fullName}{r.stage === 'COMMITTEE' ? ' (committee)' : ''}</span><span className="text-small text-ink-muted">{r.status === 'SUBMITTED' ? 'Submitted' : `Due ${fmtDate(r.dueAt)}`}</span></li>
          ))}</ul>
        </Panel>
      )}
      {idea.project && (
        <Panel title="Implementation">
          <Link to={`/implementation/${idea.project.id}`} className="flex flex-col gap-2 hover:text-pine">
            <span className="flex items-center gap-2"><HealthBadge health={idea.project.health} status={idea.project.status} /><Progress value={Number(idea.project.progressPct)} /></span>
            <span className="text-small text-ink-muted">Owner: {idea.project.owner.fullName}</span>
          </Link>
        </Panel>
      )}
      {dialog === 'decide' && <DecisionDialog idea={idea} onClose={() => setDialog(null)} onDone={refresh} />}
      {dialog === 'withdraw' && <ReasonDialog title="Withdraw idea" label="Why are you withdrawing it?" confirm="Withdraw idea" path={`/ideas/${idea.id}/withdraw`} min={10} onClose={() => setDialog(null)} onDone={() => { toast('success', 'Idea withdrawn'); refresh(); }} />}
      {dialog === 'reopen' && <ReasonDialog title="Return to committee review" label="Why now?" confirm="Return to committee" path={`/ideas/${idea.id}/reopen`} min={10} onClose={() => setDialog(null)} onDone={() => { toast('success', 'Returned to committee review'); refresh(); }} />}
      {dialog === 'assign' && <AssignReviewersDialog idea={idea} onClose={() => setDialog(null)} />}
      {dialog === 'merge' && <MergeDialog idea={idea} onClose={() => setDialog(null)} onDone={refresh} />}
      <Modal open={dialog === 'delete'} onClose={() => setDialog(null)} title="Delete draft" size="sm" busy={del.isPending}
        footer={<><Button onClick={() => setDialog(null)}>Cancel</Button><Button variant="danger" loading={del.isPending} onClick={() => del.mutate()}>Delete draft</Button></>}>
        <p className="text-ui">This draft will be removed permanently.</p>
      </Modal>
    </div>
  );
}

function ReasonDialog({ title, label, confirm, path, min, onClose, onDone }: { title: string; label: string; confirm: string; path: string; min: number; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const toast = useToast();
  const m = useMutation({ mutationFn: () => api.post(path, { reason }), onSuccess: () => { onDone(); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title={title} size="sm" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={reason.trim().length < min} loading={m.isPending} onClick={() => m.mutate()}>{confirm}</Button></>}>
      <TextArea label={label} required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} helper={`At least ${min} characters.`} />
    </Modal>
  );
}

function MergeDialog({ idea, onClose, onDone }: { idea: IdeaDetail; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const sims = useQuery({ queryKey: ['idea', idea.id, 'similar'], queryFn: () => api.get<{ id: string; restricted: boolean; otherIdea: { id: string; referenceCode: string; title: string | null } }[]>(`/ideas/${idea.id}/similarities`) });
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const options = (sims.data ?? []).filter((s) => !s.restricted).map((s) => ({ value: `${s.otherIdea.id}|${s.id}`, label: `${s.otherIdea.referenceCode} ${s.otherIdea.title}` }));
  const m = useMutation({
    mutationFn: () => { const [targetIdeaId, similarityId] = target.split('|'); return api.post(`/ideas/${idea.id}/merge-into`, { targetIdeaId, similarityId, reason }); },
    onSuccess: () => { toast('success', 'Ideas merged'); onDone(); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const chosen = options.find((o) => o.value === target);
  return (
    <Modal open onClose={onClose} title="Merge into another idea" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="danger" disabled={!target || reason.trim().length < 10} loading={m.isPending} onClick={() => m.mutate()}>Merge ideas</Button></>}>
      <div className="flex flex-col gap-3">
        <Select label="Surviving idea" placeholder="Choose…" value={target} onChange={(e) => setTarget(e.target.value)} options={options} />
        {chosen && <Banner tone="warning" title="What happens">{idea.referenceCode} will be marked merged. {idea.submitter.fullName} is credited as a contributor on {chosen.label.split(' ')[0]}.</Banner>}
        <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} helper="At least 10 characters." />
      </div>
    </Modal>
  );
}

/** S-20: the form never pre-selects an outcome from AI output (BR-CD06). */
function DecisionDialog({ idea, onClose, onDone }: { idea: IdeaDetail; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const owners = useQuery({ queryKey: ['lookup', 'IMPLEMENTATION_OWNER'], queryFn: () => api.get<{ id: string; fullName: string; department: { name: string } }[]>('/users/lookup', { q: '', role: 'IMPLEMENTATION_OWNER' }) });
  const reviews = useQuery({ queryKey: ['idea', idea.id, 'reviews'], queryFn: () => api.get<{ items: { status: string; recommendation: string | null; reviewer: { fullName: string }; feedback: string | null; committeeNote?: string; ideaVersion: number }[] }>(`/ideas/${idea.id}/reviews`) });
  const [decision, setDecision] = useState('');
  const [rationale, setRationale] = useState('');
  const [conditions, setConditions] = useState('');
  const [owner, setOwner] = useState('');
  const [revisit, setRevisit] = useState(() => new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10));
  const [requests, setRequests] = useState('');
  const [votes, setVotes] = useState({ for: '', against: '', abstain: '' });
  const m = useMutation({
    mutationFn: () => api.post(`/ideas/${idea.id}/decision`, {
      decision, rationale, conditions: decision === 'APPROVED' && conditions ? conditions : undefined, implementationOwnerId: decision === 'APPROVED' && owner ? owner : undefined,
      revisitOn: decision === 'PARKED' ? revisit : undefined, revisionRequests: decision === 'NEEDS_REVISION' ? requests.split('\n').map((x) => x.trim()).filter(Boolean) : undefined,
      voteSummary: votes.for !== '' || votes.against !== '' || votes.abstain !== '' ? { for: Number(votes.for || 0), against: Number(votes.against || 0), abstain: Number(votes.abstain || 0) } : undefined,
    }),
    onSuccess: () => { toast('success', 'Decision recorded'); onDone(); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const submitted = (reviews.data?.items ?? []).filter((r) => r.status === 'SUBMITTED' && r.ideaVersion === idea.currentVersion);
  const ev = idea.currentEvaluation;
  const valid = decision && rationale.trim().length >= 20;
  return (
    <Modal open onClose={onClose} title={`Decision on ${idea.referenceCode}`} size="lg" busy={m.isPending}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!valid} loading={m.isPending} onClick={() => m.mutate()}>Record decision</Button></>}>
      <div className="grid gap-5 md:grid-cols-5">
        <div className="flex flex-col gap-3 md:col-span-2">
          <h3 className="text-h3 font-semibold">Reviews</h3>
          {submitted.length === 0 ? <p className="text-small text-ink-muted">No reviews on this version.</p> : submitted.map((r, k) => (
            <div key={k} className="rounded-panel border border-line p-2 text-small"><p className="font-semibold">{r.reviewer.fullName}: {titleCase(r.recommendation ?? '')}</p><p className="line-clamp-4">{r.feedback}</p>{r.committeeNote && <p className="mt-1 text-ink-muted">Note: {r.committeeNote}</p>}</div>
          ))}
          {ev && <div className="ai-rule rounded-panel bg-marigold-tint/50 p-2 text-small"><AiMark /> <span className="ml-1">Score {ev.overallScore === null ? 'not available' : Math.round(Number(ev.overallScore))}{ev.reportStatus === 'HEURISTIC' ? ' (heuristic estimate)' : ''}. The AI advises; the committee decides.</span></div>}
        </div>
        <div className="flex flex-col gap-4 md:col-span-3">
          <fieldset><legend className="mb-1 text-ui font-medium">Decision <span className="text-danger" aria-hidden>*</span></legend>
            <div className="grid grid-cols-2 gap-2">{[['APPROVED', 'Approve'], ['REJECTED', 'Reject'], ['PARKED', 'Park'], ['NEEDS_REVISION', 'Ask for revision']].map(([v, l]) => (
              <label key={v} className={`cursor-pointer rounded-control border px-3 py-2 text-ui ${decision === v ? 'border-pine bg-pine-tint text-pine' : 'border-line-strong'}`}><input type="radio" name="decision" className="sr-only" checked={decision === v} onChange={() => setDecision(v!)} />{l}</label>
            ))}</div>
          </fieldset>
          <TextArea label="Rationale" required rows={4} value={rationale} onChange={(e) => setRationale(e.target.value)} counter={{ value: rationale.length, max: 3000 }} helper="At least 20 characters. Shared with the owner and reviewers." />
          {decision === 'APPROVED' && (<>
            <Select label="Implementation owner" helper="Can also be set when the project is created." placeholder="Decide later" value={owner} onChange={(e) => setOwner(e.target.value)} options={(owners.data ?? []).map((o) => ({ value: o.id, label: `${o.fullName} · ${o.department.name}` }))} />
            <TextArea label="Conditions (optional)" rows={2} value={conditions} onChange={(e) => setConditions(e.target.value)} />
          </>)}
          {decision === 'PARKED' && <TextField label="Revisit on" type="date" required value={revisit} min={new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)} onChange={(e) => setRevisit(e.target.value)} />}
          {decision === 'NEEDS_REVISION' && <TextArea label="Requested changes (one per line, optional)" rows={3} value={requests} onChange={(e) => setRequests(e.target.value)} />}
          <fieldset><legend className="mb-1 text-ui font-medium">Vote summary (optional)</legend>
            <div className="grid grid-cols-3 gap-2">{(['for', 'against', 'abstain'] as const).map((k) => <TextField key={k} label={titleCase(k)} type="number" min={0} max={50} value={votes[k]} onChange={(e) => setVotes((v) => ({ ...v, [k]: e.target.value }))} />)}</div>
          </fieldset>
        </div>
      </div>
    </Modal>
  );
}
