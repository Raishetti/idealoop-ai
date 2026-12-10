import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { CornerDownRight, Link2, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AiMark, Banner, methodLabel, RatingBar } from '@/components/ui/ai';
import { Avatar, Badge, Button, Checkbox, DemoBadge, EmptyState, ErrorState, LoadingBlock, Modal, Panel, Select, TextArea } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, relative, titleCase } from '@/lib/format';
import { RunHistory } from './EvaluationTab';
import type { HistoryRow, IdeaDetail } from './types';

// ───────────── Similar ideas (S-15) ─────────────
interface Similarity {
  id: string; similarity: number; relationship: string; status: string; lowerConfidence: boolean; restricted: boolean; verdict?: string;
  otherIdea: { id: string; referenceCode: string; title: string | null; status: string; department: string };
  overlapSummary?: string; sharedConcepts?: string[]; differences?: { aspect: string; thisIdea: string; otherIdea: string }[]; recommendedAction?: string; recommendationRationale?: string; provenance?: { method: string };
}

export function SimilarTab({ idea }: { idea: IdeaDetail }) {
  const q = useQuery({ queryKey: ['idea', idea.id, 'similar'], queryFn: () => api.get<Similarity[]>(`/ideas/${idea.id}/similarities`) });
  const qc = useQueryClient();
  const toast = useToast();
  const [dismiss, setDismiss] = useState<Similarity | null>(null);
  const [reason, setReason] = useState('');
  const link = useMutation({
    mutationFn: (s: Similarity) => api.post(`/ideas/${idea.id}/links`, { targetIdeaId: s.otherIdea.id, linkType: 'RELATED', similarityId: s.id }),
    onSuccess: () => { toast('success', 'Ideas linked'); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); },
    onError: (e) => toast('error', errorText(e)),
  });
  const dismissM = useMutation({
    mutationFn: () => api.patch(`/similarities/${dismiss!.id}`, { status: 'DISMISSED', reason }),
    onSuccess: () => { toast('success', 'Similarity dismissed'); setDismiss(null); setReason(''); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); },
    onError: (e) => toast('error', errorText(e)),
  });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  if (!q.data!.length) return <Panel><EmptyState title="No similar ideas found" body="Nothing above the similarity threshold. Linking stays possible from any idea page." /></Panel>;
  const canAct = idea.allowedActions.includes('link');
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-ink-muted">Nothing is linked or merged automatically. Similarity shows overlap, not a decision.</p>
      {q.data!.map((s) => (
        <Panel key={s.id} variant={s.restricted ? 'default' : 'ai'}
          title={<span className="flex flex-wrap items-center gap-2"><span className="text-small text-ink-muted tnum">{s.otherIdea.referenceCode}</span><span className="font-semibold">{s.otherIdea.title ?? 'A similar idea in another team'}</span><StatusBadge status={s.otherIdea.status as IdeaStatus} /></span>}
          actions={<span className="flex items-center gap-2"><Badge tone={s.relationship === 'POTENTIAL_DUPLICATE' ? 'warning' : 'neutral'}>{s.relationship === 'POTENTIAL_DUPLICATE' ? 'Potential duplicate' : s.lowerConfidence ? 'Possibly related (lower confidence)' : 'Related'}</Badge><span className="text-small tnum">{Math.round(s.similarity * 100)}% similar</span>{s.status !== 'OPEN' && <Badge>{titleCase(s.status)}</Badge>}</span>}>
          {s.restricted ? (
            <p className="text-ui text-ink-muted">{s.otherIdea.department}. You cannot open this idea; a reviewer will assess the overlap.</p>
          ) : (
            <div className="flex flex-col gap-3">
              <AiMark method={methodLabel(s.provenance?.method)} />
              {s.overlapSummary && <p className="text-body">{s.overlapSummary}</p>}
              {!!s.sharedConcepts?.length && <div className="flex flex-wrap gap-1">{s.sharedConcepts.map((c) => <Badge key={c} tone="ai">{c}</Badge>)}</div>}
              {!!s.differences?.length && (
                <table className="w-full text-ui"><thead><tr className="text-left text-small text-ink-muted"><th className="py-1">Aspect</th><th>This idea</th><th>{s.otherIdea.referenceCode}</th></tr></thead>
                  <tbody>{s.differences.map((d) => <tr key={d.aspect} className="border-t border-line align-top"><td className="py-1.5 pr-3 font-medium">{d.aspect}</td><td className="pr-3">{d.thisIdea}</td><td>{d.otherIdea}</td></tr>)}</tbody></table>
              )}
              {s.recommendedAction && <p className="text-small text-marigold-ink">Suggested: {titleCase(s.recommendedAction)}{s.recommendationRationale ? `. ${s.recommendationRationale}` : ''}</p>}
              <div className="flex flex-wrap gap-2">
                <Link to={`/ideas/compare?a=${idea.id}&b=${s.otherIdea.id}`}><Button size="sm">Compare</Button></Link>
                {canAct && s.status === 'OPEN' && <Button size="sm" icon={<Link2 size={14} />} loading={link.isPending && link.variables?.id === s.id} onClick={() => link.mutate(s)}>Link as related</Button>}
                {canAct && s.status === 'OPEN' && <Button size="sm" variant="ghost" onClick={() => setDismiss(s)}>Dismiss</Button>}
              </div>
            </div>
          )}
        </Panel>
      ))}
      <Modal open={!!dismiss} onClose={() => setDismiss(null)} title="Dismiss similarity" busy={dismissM.isPending} size="sm"
        footer={<><Button onClick={() => setDismiss(null)}>Cancel</Button><Button variant="primary" disabled={reason.trim().length < 10} loading={dismissM.isPending} onClick={() => dismissM.mutate()}>Dismiss similarity</Button></>}>
        <TextArea label="Why are these different?" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} helper="At least 10 characters." />
      </Modal>
    </div>
  );
}

// ───────────── Suggestions (S-16) ─────────────
interface Suggestion { id: string; category: string; title: string; body: string; details: Record<string, unknown> | null; priority: string; status: string; sourceAgents: string[]; method: string; appliedInVersion: number | null }

export function SuggestionsTab({ idea }: { idea: IdeaDetail }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['idea', idea.id, 'suggestions'], queryFn: () => api.get<Suggestion[]>(`/ideas/${idea.id}/suggestions`) });
  const [showDismissed, setShowDismissed] = useState(false); // AC-20.2: dismissed are hidden by default
  const respond = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACCEPTED' | 'DISMISSED' }) => api.patch(`/suggestions/${id}`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['idea', idea.id] }),
    onError: (e) => toast('error', errorText(e)),
  });
  const apply = useMutation({
    mutationFn: () => api.post(`/ideas/${idea.id}/apply-suggestions`),
    onSuccess: () => { toast('success', 'Suggestions applied; the idea was resubmitted'); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); },
    onError: (e) => toast('error', errorText(e)),
  });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} />;
  const owner = idea.submitter.id === user?.id;
  const accepted = q.data!.filter((s) => s.status === 'ACCEPTED').length;
  if (!q.data!.length) return <Panel><EmptyState title="No suggestions" body="Suggestions appear after the AI evaluation." /></Panel>;
  const dismissedCount = q.data!.filter((s) => s.status === 'DISMISSED').length;
  const visible = q.data!.filter((s) => showDismissed || s.status !== 'DISMISSED');
  return (
    <div className="flex flex-col gap-3">
      {dismissedCount > 0 && <div className="flex justify-end"><Checkbox label={`Show dismissed (${dismissedCount})`} checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} /></div>}
      {owner && idea.allowedActions.includes('applySuggestions') && accepted > 0 && (
        <Banner tone="info" title={`${accepted} accepted suggestion${accepted === 1 ? '' : 's'} ready to apply`} action={<Button size="sm" variant="primary" loading={apply.isPending} onClick={() => apply.mutate()}>Apply and resubmit</Button>}>
          Applying creates a new version and runs the evaluation again, so you can see the score change.
        </Banner>
      )}
      {visible.map((s) => (
        <Panel key={s.id} variant="ai" title={<span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{s.title}</span><Badge tone="ai">{titleCase(s.category)}</Badge><Badge tone={s.priority === 'HIGH' ? 'warning' : 'neutral'}>{s.priority.toLowerCase()}</Badge></span>}
          actions={s.status !== 'PROPOSED' ? <Badge tone={s.status === 'DISMISSED' ? 'neutral' : 'success'}>{titleCase(s.status)}{s.appliedInVersion ? ` in v${s.appliedInVersion}` : ''}</Badge> : <AiMark method={methodLabel(s.method)} />}>
          <p className="whitespace-pre-line text-body">{s.body}</p>
          {s.sourceAgents.length > 0 && <p className="mt-2 text-small text-ink-muted">From: {s.sourceAgents.map(titleCase).join(', ')}</p>}
          {owner && s.status === 'PROPOSED' && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" loading={respond.isPending && respond.variables?.id === s.id && respond.variables.status === 'ACCEPTED'} onClick={() => respond.mutate({ id: s.id, status: 'ACCEPTED' })}>Accept</Button>
              <Button size="sm" variant="ghost" onClick={() => respond.mutate({ id: s.id, status: 'DISMISSED' })}>Dismiss</Button>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

// ───────────── Discussion ─────────────
interface Comment { id: string; body: string | null; commentType: string; visibility: string; isEdited: boolean; isDemoData: boolean; createdAt: string; deletedAt: string | null; author: { id: string; fullName: string } | null; canEdit: boolean; canDelete: boolean; replies?: Comment[] }

function CommentBody({ text }: { text: string }) {
  const parts = text.split(/(@\[[^\]]+\]\([0-9a-f-]{36}\))/gi);
  return <p className="whitespace-pre-line text-body">{parts.map((p, i) => { const m = /@\[([^\]]+)\]/.exec(p); return m ? <span key={i} className="font-medium text-pine">@{m[1]}</span> : p; })}</p>;
}

export function DiscussionTab({ idea }: { idea: IdeaDetail }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['idea', idea.id, 'comments'], queryFn: () => api.get<Comment[]>(`/ideas/${idea.id}/comments`) });
  const [body, setBody] = useState('');
  const [reviewersOnly, setReviewersOnly] = useState(false);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['idea', idea.id, 'comments'] });
  const post = useMutation({
    mutationFn: () => api.post<{ droppedMentions: string[]; note?: string }>(`/ideas/${idea.id}/comments`, { body, parentId: replyTo?.id, visibility: replyTo?.visibility === 'REVIEWERS_ONLY' || reviewersOnly ? 'REVIEWERS_ONLY' : 'PUBLIC' }),
    onSuccess: (r) => { setBody(''); setReplyTo(null); refresh(); if (r.note) toast('warning', r.note); },
    onError: (e) => toast('error', errorText(e)),
  });
  const edit = useMutation({ mutationFn: () => api.patch(`/comments/${editing!.id}`, { body: editing!.body }), onSuccess: () => { setEditing(null); refresh(); }, onError: (e) => toast('error', errorText(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/comments/${id}`), onSuccess: refresh, onError: (e) => toast('error', errorText(e)) });
  const canPost = idea.allowedActions.includes('comment');

  const render = (c: Comment, reply = false) => (
    <li key={c.id} id={`comment-${c.id}`} className={clsx('flex gap-3', reply && 'ml-10 mt-3')}>
      {c.author ? <Avatar name={c.author.fullName} size={32} /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-canvas text-ink-muted"><MessageSquare size={14} /></span>}
      <div className={clsx('flex-1 rounded-panel border p-3', c.commentType === 'DECISION_NOTE' ? 'border-pine/40 bg-pine-tint/40' : c.commentType === 'SYSTEM' ? 'border-line bg-canvas' : c.visibility === 'REVIEWERS_ONLY' ? 'border-dashed border-line-strong' : 'border-line bg-surface')}>
        <div className="mb-1 flex flex-wrap items-center gap-2 text-small">
          <span className="font-semibold">{c.author?.fullName ?? 'IdeaLoop'}</span>
          {c.commentType === 'DECISION_NOTE' && <Badge tone="pine">Committee decision</Badge>}
          {c.commentType === 'QUESTION' && <Badge tone="info">Question</Badge>}
          {c.visibility === 'REVIEWERS_ONLY' && <Badge>Reviewers only</Badge>}
          {c.isDemoData && <DemoBadge />}
          <span className="text-ink-muted">{relative(c.createdAt)}{c.isEdited ? ' · edited' : ''}</span>
        </div>
        {c.deletedAt ? <p className="text-ui italic text-ink-muted">Comment removed.</p> : editing?.id === c.id ? (
          <div className="flex flex-col gap-2"><TextArea label="Edit comment" rows={3} value={editing.body} onChange={(e) => setEditing({ id: c.id, body: e.target.value })} /><div className="flex gap-2"><Button size="sm" variant="primary" loading={edit.isPending} onClick={() => edit.mutate()}>Save comment</Button><Button size="sm" onClick={() => setEditing(null)}>Cancel</Button></div></div>
        ) : <CommentBody text={c.body ?? ''} />}
        {!c.deletedAt && editing?.id !== c.id && (
          <div className="mt-2 flex gap-3 text-small">
            {!reply && canPost && c.commentType !== 'SYSTEM' && <button className="font-medium text-pine hover:underline" onClick={() => setReplyTo(c)}>Reply</button>}
            {c.canEdit && <button className="font-medium text-pine hover:underline" onClick={() => setEditing({ id: c.id, body: c.body ?? '' })}>Edit</button>}
            {c.canDelete && <button className="font-medium text-danger hover:underline" onClick={() => window.confirm('Remove this comment?') && del.mutate(c.id)}>Remove</button>}
          </div>
        )}
        {c.replies?.length ? <ul>{c.replies.map((r) => render(r, true))}</ul> : null}
      </div>
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      {canPost && (
        <Panel>
          {replyTo && <p className="mb-2 flex items-center gap-2 text-small text-ink-muted"><CornerDownRight size={14} />Replying to {replyTo.author?.fullName}<button className="font-medium text-pine" onClick={() => setReplyTo(null)}>Cancel</button></p>}
          <TextArea label={replyTo ? 'Reply' : 'Add a comment'} rows={3} value={body} onChange={(e) => setBody(e.target.value)} counter={{ value: body.length, max: 5000 }} helper="Mention someone with @[Full Name](user id) — only people who can see this idea are notified." />
          <div className="mt-2 flex items-center justify-between">
            {can('comments:reviewers_only') && !replyTo ? <Checkbox label="Reviewers and committee only" checked={reviewersOnly} onChange={(e) => setReviewersOnly(e.target.checked)} /> : <span />}
            <Button variant="primary" size="sm" disabled={!body.trim()} loading={post.isPending} onClick={() => post.mutate()}>Post comment</Button>
          </div>
        </Panel>
      )}
      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorState error={q.error} /> : q.data!.length === 0 ? <Panel><EmptyState title="No comments yet" body="Questions and feedback appear here." /></Panel> : <ul className="flex flex-col gap-4">{q.data!.map((c) => render(c))}</ul>}
    </div>
  );
}

// ───────────── Reviews (S-18) ─────────────
interface Review { id: string; ideaVersion: number; stage: string; status: string; dueAt: string; submittedAt: string | null; recommendation: string | null; feedback: string | null; criterionRatings: { code: string; rating: number; comment?: string }[] | null; revisionRequests: string[]; committeeNote?: string; declineReason?: string; overdue: boolean; isDemoData?: boolean; reviewer: { id: string; fullName: string; department: string } }
interface ReviewsView { visibility: string; items: Review[]; hiddenCount?: number; note?: string }
const RECS = [{ value: 'APPROVE', label: 'Approve' }, { value: 'NEEDS_REVISION', label: 'Needs revision' }, { value: 'PARK', label: 'Park' }, { value: 'REJECT', label: 'Reject' }];

function ReviewForm({ review, ideaId }: { review: Review; ideaId: string }) {
  // Loaded only inside the form (reviewers hold analytics:view); a failure is shown, not swallowed (D-08).
  const criteriaQ = useQuery({ queryKey: ['criteria'], queryFn: () => api.get<{ items: { code: string; name: string; isActive: boolean }[] }>('/admin/evaluation-criteria').then((r) => r.items.filter((c) => c.isActive)), staleTime: 300_000 });
  const criteria = criteriaQ.data ?? [];
  const qc = useQueryClient();
  const toast = useToast();
  const [rec, setRec] = useState(review.recommendation ?? '');
  const [feedback, setFeedback] = useState(review.feedback ?? '');
  const [requests, setRequests] = useState((review.revisionRequests ?? []).join('\n'));
  const [note, setNote] = useState(review.committeeNote ?? '');
  const [ratings, setRatings] = useState<Record<string, number>>(() => Object.fromEntries((review.criterionRatings ?? []).map((r) => [r.code, r.rating])));
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const payload = () => ({
    recommendation: rec || undefined, feedback: feedback || undefined, committeeNote: note || undefined,
    revisionRequests: rec === 'NEEDS_REVISION' ? requests.split('\n').map((x) => x.trim()).filter(Boolean) : undefined,
    criterionRatings: Object.entries(ratings).map(([code, rating]) => ({ code, rating })),
  });
  const done = () => { void qc.invalidateQueries({ queryKey: ['idea', ideaId] }); void qc.invalidateQueries({ queryKey: ['reviews'] }); void qc.invalidateQueries({ queryKey: ['dashboard'] }); };
  const save = useMutation({ mutationFn: () => api.patch(`/reviews/${review.id}`, payload()), onSuccess: () => { toast('success', 'Draft review saved'); done(); }, onError: (e) => toast('error', errorText(e)) });
  const submit = useMutation({
    mutationFn: () => api.post<{ transitioned: string | null }>(`/reviews/${review.id}/submit`, payload()),
    onSuccess: (r) => { toast('success', r.transitioned === 'NEEDS_REVISION' ? 'Review submitted; the owner was asked to revise' : r.transitioned === 'COMMITTEE_REVIEW' ? 'Review submitted; the idea moved to the committee' : 'Review submitted'); done(); },
    onError: (e) => toast('error', errorText(e)),
  });
  const decline = useMutation({ mutationFn: () => api.post(`/reviews/${review.id}/decline`, { reason: declineReason }), onSuccess: () => { toast('success', 'Review declined; another reviewer was assigned'); setDeclining(false); done(); }, onError: (e) => toast('error', errorText(e)) });
  const reqCount = requests.split('\n').filter((x) => x.trim()).length;
  const valid = rec && feedback.trim().length >= 20 && (rec !== 'NEEDS_REVISION' || reqCount >= 1);
  return (
    <Panel title="Your review" actions={<span className={clsx('text-small', review.overdue ? 'text-danger' : 'text-ink-muted')}>{review.overdue ? 'Overdue · ' : ''}Due {fmtDate(review.dueAt)}</span>}>
      <div className="flex flex-col gap-4">
        <fieldset><legend className="mb-1 text-ui font-medium">Recommendation <span className="text-danger" aria-hidden>*</span></legend>
          <div className="flex flex-wrap gap-2">{RECS.map((r) => <label key={r.value} className={clsx('cursor-pointer rounded-control border px-3 py-1.5 text-ui', rec === r.value ? 'border-pine bg-pine-tint text-pine' : 'border-line-strong')}><input type="radio" name="rec" className="sr-only" checked={rec === r.value} onChange={() => setRec(r.value)} />{r.label}</label>)}</div>
        </fieldset>
        <TextArea label="Feedback for the owner" required rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} counter={{ value: feedback.length, max: 5000 }} helper="At least 20 characters. The owner sees this after you submit." />
        {rec === 'NEEDS_REVISION' && <TextArea label="Specific changes (one per line)" required rows={3} value={requests} onChange={(e) => setRequests(e.target.value)} helper="Each line becomes a request the owner works through." />}
        <div><p className="mb-1 text-ui font-medium">Criterion ratings (optional)</p>
          {criteriaQ.isError && <p role="alert" className="mb-1 text-small text-ink-muted">Criterion ratings could not be loaded ({errorText(criteriaQ.error)}). You can still submit your recommendation and feedback.</p>}
          <div className="grid gap-2 sm:grid-cols-2">{criteria.map((c) => (
            <label key={c.code} className="flex items-center justify-between gap-2 text-ui">{c.name}
              <select aria-label={`${c.name} rating`} className="h-8 rounded-control border border-line-strong px-2" value={ratings[c.code] ?? ''} onChange={(e) => setRatings((r) => { const n = { ...r }; if (e.target.value) n[c.code] = Number(e.target.value); else delete n[c.code]; return n; })}>
                <option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          ))}</div>
        </div>
        <TextArea label="Note for the committee (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} helper="Only the committee and administrators see this." />
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="ghost" onClick={() => setDeclining(true)}>Decline review</Button>
          <div className="flex gap-2"><Button loading={save.isPending} onClick={() => save.mutate()}>Save draft</Button><Button variant="primary" disabled={!valid} loading={submit.isPending} onClick={() => submit.mutate()}>Submit review</Button></div>
        </div>
      </div>
      <Modal open={declining} onClose={() => setDeclining(false)} title="Decline this review" size="sm" busy={decline.isPending}
        footer={<><Button onClick={() => setDeclining(false)}>Cancel</Button><Button variant="danger" disabled={declineReason.trim().length < 10} loading={decline.isPending} onClick={() => decline.mutate()}>Decline review</Button></>}>
        <TextArea label="Reason" required rows={3} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} helper="For example a conflict of interest. Another reviewer is assigned automatically." />
      </Modal>
    </Panel>
  );
}

export function ReviewsTab({ idea }: { idea: IdeaDetail }) {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['idea', idea.id, 'reviews'], queryFn: () => api.get<ReviewsView>(`/ideas/${idea.id}/reviews`), retry: false });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorState error={q.error} />;
  const v = q.data!;
  const mine = v.items.find((r) => r.reviewer.id === user?.id && ['ASSIGNED', 'IN_PROGRESS'].includes(r.status) && r.ideaVersion === idea.currentVersion);
  const others = v.items.filter((r) => r !== mine);
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className={clsx('flex flex-col gap-3', mine ? 'lg:col-span-7' : 'lg:col-span-12')}>
        {v.visibility === 'BLIND' && <Banner tone="info" title="Blind review">{v.note} {v.hiddenCount ? `${v.hiddenCount} other review${v.hiddenCount === 1 ? ' is' : 's are'} hidden.` : ''}</Banner>}
        {others.length === 0 && !mine && <Panel><EmptyState title="No reviews yet" body="Submitted reviews appear here." /></Panel>}
        {others.map((r) => (
          <Panel key={r.id} title={<span className="flex flex-wrap items-center gap-2"><Avatar name={r.reviewer.fullName} size={24} /><span className="font-semibold">{r.reviewer.fullName}</span><span className="text-small text-ink-muted">{r.reviewer.department} · version {r.ideaVersion}{r.stage === 'COMMITTEE' ? ' · committee advisory' : ''}</span>{r.isDemoData && <DemoBadge />}</span>}
            actions={r.status === 'SUBMITTED' ? <Badge tone={r.recommendation === 'APPROVE' ? 'success' : r.recommendation === 'REJECT' ? 'danger' : 'warning'}>{titleCase(r.recommendation ?? '')}</Badge> : <Badge>{titleCase(r.status)}{r.status !== 'DECLINED' ? ` · due ${fmtDate(r.dueAt)}` : ''}</Badge>}>
            {r.status === 'SUBMITTED' ? (
              <div className="flex flex-col gap-2">
                <p className="whitespace-pre-line text-body">{r.feedback}</p>
                {r.revisionRequests?.length > 0 && <div><p className="text-ui font-semibold">Requested changes</p><ul className="list-disc pl-5 text-ui">{r.revisionRequests.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                {r.criterionRatings?.length ? <div className="flex flex-wrap gap-3">{r.criterionRatings.map((c) => <span key={c.code} className="text-small">{titleCase(c.code)} <RatingBar rating={c.rating} /></span>)}</div> : null}
                {r.committeeNote && <p className="rounded-control bg-canvas p-2 text-small"><span className="font-semibold">Note for the committee:</span> {r.committeeNote}</p>}
                <p className="text-small text-ink-muted">Submitted {fmtDateTime(r.submittedAt)}</p>
              </div>
            ) : r.status === 'DECLINED' ? <p className="text-ui text-ink-muted">Declined{r.declineReason ? `: ${r.declineReason}` : ''}</p> : <p className="text-ui text-ink-muted">Not submitted yet.</p>}
          </Panel>
        ))}
      </div>
      {mine && <div className="lg:col-span-5"><ReviewForm review={mine} ideaId={idea.id} /></div>}
    </div>
  );
}

// ───────────── History ─────────────
interface Version { versionNumber: number; title: string; changeSummary: string | null; createdAt: string; overallScore: number | null }

export function HistoryTab({ idea, history }: { idea: IdeaDetail; history: HistoryRow[] }) {
  const versions = useQuery({ queryKey: ['idea', idea.id, 'versions'], queryFn: () => api.get<Version[]>(`/ideas/${idea.id}/versions`) });
  const decisions = useQuery({ queryKey: ['idea', idea.id, 'decisions'], queryFn: () => api.get<{ id: string; decision: string; rationale: string; conditions: string | null; revisitOn: string | null; decidedAt: string; isDemoData: boolean; decidedBy: { fullName: string }; voteSummary: { for: number; against: number; abstain: number } | null }[]>(`/ideas/${idea.id}/decisions`) });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2"><RunHistory ideaId={idea.id} /></div>
      <Panel title="Status history">
        <ol className="relative flex flex-col gap-4 border-l border-line pl-5">
          {history.map((h) => (
            <li key={h.id} className="relative">
              <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-pine" aria-hidden />
              <div className="flex flex-wrap items-center gap-2"><StatusBadge status={h.toStatus} />{h.metadata?.seed === true && <DemoBadge />}<span className="text-small text-ink-muted">{fmtDateTime(h.createdAt)}{h.changedBy ? ` · ${h.changedBy.fullName}` : ' · system'}</span></div>
              {h.reason && <p className="mt-1 text-ui">{h.reason}</p>}
            </li>
          ))}
        </ol>
      </Panel>
      <div className="flex flex-col gap-4">
        {!!decisions.data?.length && (
          <Panel title="Committee decisions">
            <ul className="flex flex-col gap-3">{decisions.data.map((d) => (
              <li key={d.id}><p className="font-semibold">{titleCase(d.decision)} <span className="text-small font-normal text-ink-muted">by {d.decidedBy.fullName} · {fmtDate(d.decidedAt)}</span> {d.isDemoData && <DemoBadge />}</p>
                <p className="text-ui">{d.rationale}</p>
                {d.conditions && <p className="text-small">Conditions: {d.conditions}</p>}
                {d.revisitOn && <p className="text-small">Revisit on {fmtDate(d.revisitOn)}</p>}
                {d.voteSummary && <p className="text-small text-ink-muted tnum">Votes: {d.voteSummary.for} for, {d.voteSummary.against} against, {d.voteSummary.abstain} abstain</p>}
              </li>
            ))}</ul>
          </Panel>
        )}
        <Panel title="Versions">
          {versions.isLoading ? <LoadingBlock /> : (
            <ul className="flex flex-col divide-y divide-line">{versions.data?.map((v, i, arr) => {
              const prev = arr[i + 1]?.overallScore;
              const delta = v.overallScore !== null && prev !== null && prev !== undefined ? Math.round(Number(v.overallScore) - Number(prev)) : null;
              return (
                <li key={v.versionNumber} className="flex items-start justify-between gap-3 py-2">
                  <span><span className="font-medium">Version {v.versionNumber}</span><span className="block text-small text-ink-muted">{v.changeSummary ?? (v.versionNumber === 1 ? 'First submission' : 'No summary')} · {fmtDate(v.createdAt)}</span></span>
                  {v.overallScore !== null && <span className="text-small tnum">AI {Math.round(Number(v.overallScore))}{delta !== null && delta !== 0 ? <span className={delta > 0 ? 'text-success' : 'text-warning'}> ({delta > 0 ? '+' : ''}{delta})</span> : ''}</span>}
                </li>
              );
            })}</ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ───────────── Assign reviewers ─────────────
export function AssignReviewersDialog({ idea, onClose }: { idea: IdeaDetail; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const stage = idea.status === 'COMMITTEE_REVIEW' ? 'COMMITTEE' : 'REVIEW';
  const people = useQuery({ queryKey: ['lookup', stage], queryFn: () => api.get<{ id: string; fullName: string; department: { name: string } }[]>('/users/lookup', { q: '', role: stage === 'REVIEW' ? 'REVIEWER' : 'COMMITTEE' }) });
  const [picked, setPicked] = useState('');
  const m = useMutation({
    mutationFn: () => api.post(`/ideas/${idea.id}/reviews/assign`, { reviewerIds: [picked], stage }),
    onSuccess: () => { toast('success', 'Reviewer assigned'); void qc.invalidateQueries({ queryKey: ['idea', idea.id] }); onClose(); },
    onError: (e) => toast('error', errorText(e)),
  });
  return (
    <Modal open onClose={onClose} title={stage === 'REVIEW' ? 'Assign a reviewer' : 'Ask a committee member for an advisory review'} size="sm" busy={m.isPending}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!picked} loading={m.isPending} onClick={() => m.mutate()}>Assign reviewer</Button></>}>
      <Select label="Person" placeholder="Choose…" value={picked} onChange={(e) => setPicked(e.target.value)} options={(people.data ?? []).filter((p) => p.id !== idea.submitter.id).map((p) => ({ value: p.id, label: `${p.fullName} · ${p.department.name}` }))} />
      <p className="mt-2 text-small text-ink-muted">The submitter and co-authors cannot review their own idea.</p>
    </Modal>
  );
}
