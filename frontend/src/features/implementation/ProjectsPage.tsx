import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, DemoBadge, EmptyState, PageHeader, Tabs } from '@/components/ui/primitives';
import { Pager, Table } from '@/components/ui/table';
import { HealthBadge, Progress } from '@/features/home/HomePage';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate } from '@/lib/format';
import type { IdeaListItem } from '../ideas/types';

interface Project { id: string; title: string; status: string; health: string; progressPct: number; targetEndDate: string | null; overdueMilestones: number; metricCount: number; hasDemoData: boolean; idea: { id: string; referenceCode: string; title: string }; owner: { fullName: string } }
type View = 'approved' | 'active' | 'completed' | 'mine';

export function ProjectsPage() {
  const { can } = useAuth();
  const [p, setP] = useSearchParams();
  const nav = useNavigate();
  const canAssign = can('implementation:assign');
  const view = (p.get('view') as View) ?? (p.get('mine') ? 'mine' : canAssign ? 'approved' : 'active');
  const page = Number(p.get('page') ?? 1);
  const approved = useQuery({ queryKey: ['ideas', 'APPROVED'], queryFn: () => api.page<IdeaListItem>('/ideas', { status: ['APPROVED'], scope: 'visible', pageSize: 50 }), enabled: view === 'approved' });
  const query = { status: view === 'completed' ? 'COMPLETED' : undefined, mine: view === 'mine' || undefined, page, pageSize: 20 };
  const projects = useQuery({ queryKey: ['projects', query], queryFn: () => api.page<Project>('/implementation/projects', query), enabled: view !== 'approved' });
  const rows = view === 'active' ? projects.data?.items.filter((x) => ['PLANNED', 'ACTIVE', 'ON_HOLD'].includes(x.status)) : projects.data?.items;
  return (
    <>
      <PageHeader title="Projects" subtitle="Approved ideas and how their delivery is going." />
      <div className="mb-4"><Tabs label="Project views" value={view} onChange={(v) => setP({ view: v })} items={[
        ...(canAssign ? [{ id: 'approved' as const, label: 'Approved, awaiting project' }] : []),
        { id: 'active', label: 'Active' }, { id: 'completed', label: 'Completed' }, ...(can('implementation:manage') ? [{ id: 'mine' as const, label: 'Mine' }] : []),
      ]} /></div>
      {view === 'approved' ? (
        <Table<IdeaListItem> caption="Approved ideas" rowKey={(r) => r.id} rows={approved.data?.items} loading={approved.isLoading} error={approved.error}
          empty={<EmptyState title="Every approved idea has a project" />}
          columns={[
            { key: 'idea', header: 'Idea', cell: (r) => <Link to={`/ideas/${r.id}`} className="hover:text-pine"><span className="text-ink-muted tnum">{r.referenceCode}</span> <span className="font-medium">{r.title}</span></Link> },
            { key: 'dept', header: 'Department', cell: (r) => r.department.name },
            { key: 'action', header: '', cell: (r) => <Link to={`/implementation/new?idea=${r.id}`}><Button size="sm" variant="primary">Create project</Button></Link> },
          ]} />
      ) : (
        <>
          <Table<Project> caption="Projects" rowKey={(r) => r.id} rows={rows} loading={projects.isLoading} error={projects.error} onRowClick={(r) => nav(`/implementation/${r.id}`)}
            empty={<EmptyState title="No projects here" />}
            columns={[
              { key: 'title', header: 'Project', cell: (r) => <span><span className="font-medium">{r.title}</span> {r.hasDemoData && <DemoBadge />}<span className="block text-small text-ink-muted tnum">{r.idea.referenceCode} {r.idea.title}</span></span> },
              { key: 'owner', header: 'Owner', cell: (r) => r.owner.fullName },
              { key: 'health', header: 'Health', cell: (r) => <HealthBadge health={r.health} status={r.status} /> },
              { key: 'progress', header: 'Progress', cell: (r) => <Progress value={r.progressPct} /> },
              { key: 'end', header: 'Target end', cell: (r) => <span>{fmtDate(r.targetEndDate)}{r.overdueMilestones > 0 && <span className="block text-small text-warning">{r.overdueMilestones} milestone{r.overdueMilestones === 1 ? '' : 's'} overdue</span>}</span> },
            ]} />
          <Pager meta={projects.data?.meta} onPage={(n) => setP({ view, page: String(n) })} />
        </>
      )}
    </>
  );
}
