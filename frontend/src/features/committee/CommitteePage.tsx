import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Badge, EmptyState, ErrorState, LoadingBlock, PageHeader, Panel } from '@/components/ui/primitives';
import { Table } from '@/components/ui/table';
import { api } from '@/lib/api';
import { fmtDate, relative, titleCase } from '@/lib/format';

interface Item {
  id: string; referenceCode: string; title: string; department: string; submitter: string; revisionCount: number; inStatusSince: string | null; aiScore: number | null; aiScoreLow: number | null; aiScoreHigh: number | null;
  reportStatus: string | null; aiConfidence: string | null; advisorySummary: Record<string, number> | null; reviewerRecommendations: Record<string, number>; openPotentialDuplicates: number; openSimilarities: number; revisitOn: string | null; needsClarification: boolean;
}
interface Queue { awaitingDecision: Item[]; parkedDueForRevisit: Item[]; staleRevisions: Item[] }

const recText = (r: Record<string, number>) => Object.entries(r).map(([k, v]) => `${v} ${titleCase(k).toLowerCase()}`).join(', ') || '—';

export function CommitteePage() {
  const q = useQuery({ queryKey: ['committee', 'queue'], queryFn: () => api.get<Queue>('/committee/queue') });
  const nav = useNavigate();
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const d = q.data!;
  const columns = [
    { key: 'idea', header: 'Idea', cell: (r: Item) => <span><span className="text-ink-muted tnum">{r.referenceCode}</span> <span className="font-medium">{r.title}</span><span className="block text-small text-ink-muted">{r.department} · {r.submitter}{r.revisionCount ? ` · revised ${r.revisionCount}×` : ''}</span></span> },
    { key: 'ai', header: 'AI score (advisory)', align: 'right' as const, cell: (r: Item) => r.aiScore === null ? '—' : <span title={r.reportStatus === 'HEURISTIC' ? 'Heuristic estimate' : `${titleCase(r.aiConfidence ?? '')} confidence`}>{Math.round(r.aiScore)}{r.aiScoreLow !== null ? <span className="text-small text-ink-muted"> ({Math.round(r.aiScoreLow)}–{Math.round(r.aiScoreHigh!)})</span> : ''}{r.reportStatus === 'HEURISTIC' ? ' est.' : ''}</span> },
    { key: 'reviews', header: 'Reviewer recommendations', cell: (r: Item) => recText(r.reviewerRecommendations) },
    { key: 'flags', header: 'Flags', cell: (r: Item) => <span className="flex flex-wrap gap-1">{r.openPotentialDuplicates > 0 && <Badge tone="warning">Potential duplicate</Badge>}{r.openSimilarities > 0 && !r.openPotentialDuplicates && <Badge>{r.openSimilarities} similar</Badge>}{r.reportStatus === 'PARTIAL' && <Badge tone="warning">Partial AI</Badge>}{r.needsClarification && <Badge tone="warning">Needs details</Badge>}</span> },
    { key: 'age', header: 'Waiting', cell: (r: Item) => (r.inStatusSince ? relative(r.inStatusSince).replace(' ago', '') : '—') },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Committee" subtitle="Ideas waiting for a decision. AI scores are context; reviewers and the committee decide." />
      <section><h2 className="mb-2 text-h2 font-semibold">Awaiting decision</h2>
        <Table<Item> caption="Awaiting decision" rows={d.awaitingDecision} rowKey={(r) => r.id} onRowClick={(r) => nav(`/ideas/${r.id}`)} columns={columns} empty={<EmptyState title="No ideas are waiting for a decision" />} />
      </section>
      <section><h2 className="mb-2 text-h2 font-semibold">Parked ideas due for revisit</h2>
        {d.parkedDueForRevisit.length === 0 ? <Panel><p className="text-ui text-ink-muted">None due.</p></Panel> : <Table<Item> caption="Parked due" rows={d.parkedDueForRevisit} rowKey={(r) => r.id} onRowClick={(r) => nav(`/ideas/${r.id}`)} columns={[...columns.slice(0, 2), { key: 'revisit', header: 'Revisit on', cell: (r: Item) => fmtDate(r.revisitOn) }]} />}
      </section>
      <section><h2 className="mb-2 text-h2 font-semibold">Revisions waiting more than 30 days</h2>
        {d.staleRevisions.length === 0 ? <Panel><p className="text-ui text-ink-muted">None.</p></Panel> : <Table<Item> caption="Stale revisions" rows={d.staleRevisions} rowKey={(r) => r.id} onRowClick={(r) => nav(`/ideas/${r.id}`)} columns={[columns[0]!, columns[4]!]} />}
      </section>
    </div>
  );
}
