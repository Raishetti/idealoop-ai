import { useQuery } from '@tanstack/react-query';
import { PlusCircle } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, Button, EmptyState, PageHeader, Select, Tabs, TextField } from '@/components/ui/primitives';
import { STATUS, StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { Pager, Table } from '@/components/ui/table';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import { useDepartments } from '@/lib/queries';
import type { IdeaListItem } from './types';

export function IdeasListPage() {
  const [params, setParams] = useSearchParams();
  const { can, hasRole } = useAuth();
  const nav = useNavigate();
  const depts = useDepartments();
  const canSeeAll = can('ideas:read_all') || hasRole('REVIEWER');
  const view = params.get('view') === 'mine' || !canSeeAll ? 'mine' : 'visible';
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const query = {
    scope: view, q: params.get('q') ?? undefined, status: params.getAll('status'), departmentId: params.get('dept') ?? undefined,
    sort: params.get('sort') ?? '-updatedAt', page: Number(params.get('page') ?? 1), pageSize: 20,
  };
  const q = useQuery({ queryKey: ['ideas', query], queryFn: () => api.page<IdeaListItem>('/ideas', query) });
  return (
    <>
      <PageHeader title={view === 'mine' ? 'My ideas' : 'All visible ideas'} subtitle={view === 'mine' ? 'Ideas you submitted or co-authored.' : 'Every idea you can see under the visibility policy.'}
        actions={can('ideas:create') && <Link to="/ideas/new"><Button variant="primary" icon={<PlusCircle size={16} />}>Submit an idea</Button></Link>} />
      {canSeeAll && <div className="mb-4"><Tabs label="Idea views" value={view} onChange={(v) => set('view', v === 'mine' ? 'mine' : null)} items={[{ id: 'mine', label: 'My ideas' }, { id: 'visible', label: 'All visible' }]} /></div>}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TextField label="Search" placeholder="Title, description or IDEA-…" defaultValue={query.q} onKeyDown={(e) => e.key === 'Enter' && set('q', (e.target as HTMLInputElement).value || null)} onBlur={(e) => set('q', e.target.value || null)} />
        <Select label="Status" value={query.status[0] ?? ''} placeholder="Any status" onChange={(e) => set('status', e.target.value || null)} options={Object.entries(STATUS).map(([k, s]) => ({ value: k, label: s.label }))} />
        <Select label="Department" value={query.departmentId ?? ''} placeholder="Any department" onChange={(e) => set('dept', e.target.value || null)} options={(depts.data ?? []).map((d) => ({ value: d.id, label: d.name }))} />
        <Select label="Sort by" value={query.sort} onChange={(e) => set('sort', e.target.value)} options={[
          { value: '-updatedAt', label: 'Recently updated' }, { value: '-submittedAt', label: 'Recently submitted' }, { value: '-latestOverallScore', label: 'Highest AI score' }, { value: 'referenceCode', label: 'Reference' },
        ]} />
      </div>
      <Table<IdeaListItem>
        caption="Ideas" rowKey={(r) => r.id} rows={q.data?.items} loading={q.isLoading} error={q.error} retry={() => void q.refetch()} onRowClick={(r) => nav(`/ideas/${r.id}`)}
        empty={<EmptyState title={query.q || query.status.length ? 'No ideas match these filters' : 'No ideas yet'} body={query.q || query.status.length ? 'Try fewer filters.' : 'Your first idea takes about five minutes.'} action={can('ideas:create') && !query.q ? <Link to="/ideas/new"><Button variant="primary">Submit an idea</Button></Link> : undefined} />}
        columns={[
          { key: 'ref', header: 'Reference', cell: (r) => <span className="text-ink-muted tnum">{r.referenceCode}</span> },
          { key: 'title', header: 'Title', cell: (r) => <Link to={`/ideas/${r.id}`} className="font-medium hover:text-pine" onClick={(e) => e.stopPropagation()}>{r.title}</Link> },
          { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status as IdeaStatus} /> },
          { key: 'dept', header: 'Department', cell: (r) => r.department.name },
          { key: 'cats', header: 'Categories', cell: (r) => <span className="flex flex-wrap gap-1">{r.categories.slice(0, 2).map((c) => <Badge key={c.code}>{c.name}</Badge>)}</span> },
          { key: 'score', header: 'AI score', align: 'right', cell: (r) => r.latestOverallScore === null ? '—' : <span title={r.reportStatus === 'HEURISTIC' ? 'Heuristic estimate' : 'Advisory AI score'}>{Math.round(Number(r.latestOverallScore))}{r.reportStatus === 'HEURISTIC' ? '*' : ''}</span> },
          { key: 'submitted', header: 'Submitted', cell: (r) => fmtDate(r.submittedAt) },
          ...(view === 'visible' ? [{ key: 'by', header: 'Submitter', cell: (r: IdeaListItem) => r.submitter.fullName }] : []),
        ]}
      />
      {q.data?.items.some((r) => r.reportStatus === 'HEURISTIC') && <p className="mt-2 text-small text-ink-muted">* Heuristic estimate: AI specialists were unavailable when this idea was evaluated.</p>}
      <Pager meta={q.data?.meta} onPage={(p) => set('page', String(p))} />
    </>
  );
}
