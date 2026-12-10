import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, EmptyState, PageHeader, Tabs } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { Pager, Table } from '@/components/ui/table';
import { api } from '@/lib/api';
import { fmtDate, titleCase } from '@/lib/format';

interface Row { id: string; stage: string; status: string; dueAt: string; submittedAt: string | null; recommendation: string | null; overdue: boolean; ideaVersion: number; idea: { id: string; referenceCode: string; title: string; status: string; latestOverallScore: number | null; needsClarification: boolean; reportStatus: string | null; department: string } }
type View = 'OPEN' | 'OVERDUE' | 'SUBMITTED' | 'ALL';

export function ReviewQueuePage() {
  const [p, setP] = useSearchParams();
  const nav = useNavigate();
  const view = (p.get('view') as View) ?? 'OPEN';
  const page = Number(p.get('page') ?? 1);
  const query = { status: view === 'OVERDUE' ? 'OPEN' : view, overdue: view === 'OVERDUE' || undefined, page, pageSize: 20 };
  const q = useQuery({ queryKey: ['reviews', 'queue', query], queryFn: () => api.page<Row>('/reviews/queue', query) });
  return (
    <>
      <PageHeader title="Reviews" subtitle="Ideas assigned to you for review." />
      <div className="mb-4"><Tabs label="Review views" value={view} onChange={(v) => setP({ view: v })} items={[{ id: 'OPEN', label: 'Assigned to me' }, { id: 'OVERDUE', label: 'Overdue' }, { id: 'SUBMITTED', label: 'Submitted' }, { id: 'ALL', label: 'All' }]} /></div>
      <Table<Row> caption="Review queue" rowKey={(r) => r.id} rows={q.data?.items} loading={q.isLoading} error={q.error} retry={() => void q.refetch()} onRowClick={(r) => nav(`/ideas/${r.idea.id}?tab=reviews`)}
        empty={<EmptyState title={view === 'OPEN' ? 'No reviews assigned' : 'Nothing here'} body={view === 'OPEN' ? 'New assignments appear here and in your notifications.' : undefined} />}
        columns={[
          { key: 'ref', header: 'Idea', cell: (r) => <span><span className="text-ink-muted tnum">{r.idea.referenceCode}</span> <span className="font-medium">{r.idea.title}</span>{r.idea.needsClarification && <Badge tone="warning" className="ml-2">Needs details</Badge>}</span> },
          { key: 'dept', header: 'Department', cell: (r) => r.idea.department },
          { key: 'status', header: 'Idea status', cell: (r) => <StatusBadge status={r.idea.status as IdeaStatus} /> },
          { key: 'score', header: 'AI score', align: 'right', cell: (r) => <span className="inline-flex items-center gap-2">{r.idea.latestOverallScore === null ? '—' : Math.round(Number(r.idea.latestOverallScore))}{r.idea.reportStatus && r.idea.reportStatus !== 'COMPLETE' && <Badge tone="warning">{titleCase(r.idea.reportStatus)}</Badge>}</span> },
          { key: 'review', header: 'My review', cell: (r) => (r.status === 'SUBMITTED' ? <Badge tone="success">{titleCase(r.recommendation ?? 'Submitted')}</Badge> : <Badge tone={r.status === 'IN_PROGRESS' ? 'info' : 'neutral'}>{titleCase(r.status)}</Badge>) },
          { key: 'due', header: 'Due', cell: (r) => (r.overdue ? <Badge tone="danger">Overdue · {fmtDate(r.dueAt)}</Badge> : r.status === 'SUBMITTED' ? `Submitted ${fmtDate(r.submittedAt)}` : fmtDate(r.dueAt)) },
        ]} />
      <Pager meta={q.data?.meta} onPage={(n) => setP({ view, page: String(n) })} />
    </>
  );
}
