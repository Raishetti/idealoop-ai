import { useQuery } from '@tanstack/react-query';
import { ArrowRight, PlusCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AiMark } from '@/components/ui/ai';
import { Badge, Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, Stat, Tabs } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtPct, relative, titleCase } from '@/lib/format';
import { useDashboard } from '@/lib/queries';
import { IdeaCard, NEXT_STEP } from '../ideas/IdeaCard';

type HomeTab = 'admin' | 'committee' | 'reviewer' | 'owner' | 'employee';

export function HomePage() {
  const { user, hasRole } = useAuth();
  // Highest-responsibility home first (screen-inventory §2), others as tabs.
  const tabs: { id: HomeTab; label: string }[] = [
    ...(hasRole('ADMIN') ? [{ id: 'admin' as const, label: 'Administration' }] : []),
    ...(hasRole('COMMITTEE') ? [{ id: 'committee' as const, label: 'Committee' }] : []),
    ...(hasRole('REVIEWER') ? [{ id: 'reviewer' as const, label: 'Reviewing' }] : []),
    ...(hasRole('IMPLEMENTATION_OWNER') ? [{ id: 'owner' as const, label: 'My projects' }] : []),
    { id: 'employee' as const, label: 'My ideas' },
  ];
  const [tab, setTab] = useState<HomeTab>(tabs[0]!.id);
  return (
    <>
      <PageHeader title={`Hello, ${user?.fullName.split(' ')[0]}`} subtitle={`${user?.jobTitle ?? ''}${user?.jobTitle ? ' · ' : ''}${user?.department.name}`}
        actions={<Link to="/ideas/new"><Button variant="primary" icon={<PlusCircle size={16} />}>Submit an idea</Button></Link>} />
      {tabs.length > 1 && <div className="mb-5"><Tabs label="Dashboard views" items={tabs} value={tab} onChange={setTab} /></div>}
      {tab === 'employee' && <EmployeeHome />}
      {tab === 'reviewer' && <ReviewerHome />}
      {tab === 'committee' && <CommitteeHome />}
      {tab === 'owner' && <OwnerHome />}
      {tab === 'admin' && <AdminHome />}
    </>
  );
}

function PendingActions({ kinds }: { kinds?: string[] }) {
  const dash = useDashboard();
  const items = (dash.data?.pendingActions ?? []).filter((a) => !kinds || kinds.some((k) => a.kind.startsWith(k)));
  return (
    <Panel title="Needs your attention">
      {dash.isLoading ? <LoadingBlock /> : items.length === 0 ? <p className="text-ui text-ink-muted">Nothing is waiting for you.</p> : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((a) => (
            <li key={a.kind}><Link to={a.link} className="flex items-center justify-between gap-3 py-2.5 hover:text-pine"><span><span className="font-semibold tnum">{a.count}</span> {a.label}</span><ArrowRight size={16} aria-hidden /></Link></li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function EmployeeHome() {
  const dash = useDashboard();
  if (dash.error) return <ErrorState error={dash.error} retry={() => void dash.refetch()} />;
  const by = (s: string[]) => (dash.data?.myIdeasByStatus ?? []).filter((x) => s.includes(x.status)).reduce((n, x) => n + x.count, 0);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Submitted" value={by(['SUBMITTED', 'AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW', 'APPROVED', 'REJECTED', 'PARKED', 'IN_IMPLEMENTATION', 'COMPLETED', 'MERGED'])} />
        <Stat label="In progress" value={by(['SUBMITTED', 'AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW'])} />
        <Stat label="Approved" value={by(['APPROVED', 'IN_IMPLEMENTATION', 'COMPLETED'])} />
        <Stat label="Implemented" value={by(['COMPLETED'])} />
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <div className="flex items-center justify-between"><h2 className="text-h2 font-semibold">My ideas</h2><Link to="/ideas?view=mine" className="text-small font-medium text-pine hover:underline">See all</Link></div>
          {dash.isLoading ? <LoadingBlock rows={4} /> : dash.data!.recentIdeas.length === 0 ? (
            <Panel><EmptyState title="No ideas yet" body="Your first idea takes about five minutes. The AI specialists give you feedback straight away." action={<Link to="/ideas/new"><Button variant="primary">Submit an idea</Button></Link>} /></Panel>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">{dash.data!.recentIdeas.map((i) => <IdeaCard key={i.id} idea={i} nextStep={NEXT_STEP[i.status as IdeaStatus]} />)}</div>
          )}
        </div>
        <div className="flex flex-col gap-4 lg:col-span-4">
          <PendingActions kinds={['SEND_TO_REVIEW', 'REVISE', 'DRAFTS']} />
          <Activity />
        </div>
      </div>
    </div>
  );
}

function Activity() {
  const dash = useDashboard();
  return (
    <Panel title="Recent activity">
      {dash.isLoading ? <LoadingBlock /> : (dash.data?.recentActivity.length ?? 0) === 0 ? <p className="text-ui text-ink-muted">No activity yet.</p> : (
        <ul className="flex flex-col gap-3">
          {dash.data!.recentActivity.map((a, i) => (
            <li key={i} className="text-ui">
              <Link to={`/ideas/${a.ideaId}`} className="font-medium hover:text-pine">{a.referenceCode}</Link> <StatusBadge status={a.to as IdeaStatus} />
              <p className="text-small text-ink-muted">{a.by ? `${a.by} · ` : ''}{relative(a.at)}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

interface QueueItem { id: string; stage: string; status: string; dueAt: string; overdue: boolean; idea: { id: string; referenceCode: string; title: string; status: string; latestOverallScore: number | null } }

function ReviewerHome() {
  const q = useQuery({ queryKey: ['reviews', 'queue', 'OPEN'], queryFn: () => api.page<QueueItem>('/reviews/queue', { status: 'OPEN', pageSize: 10 }) });
  const overdue = q.data?.items.filter((r) => r.overdue).length ?? 0;
  const soon = q.data?.items.filter((r) => !r.overdue && new Date(r.dueAt).getTime() - Date.now() < 2 * 86_400_000).length ?? 0;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Assigned to me" value={q.data?.meta.total ?? '—'} />
        <Stat label="Due within 2 days" value={soon} />
        <Stat label="Overdue" value={overdue} />
      </div>
      <Panel title="My review queue" actions={<Link to="/reviews" className="text-small font-medium text-pine hover:underline">Open queue</Link>}>
        {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorState error={q.error} /> : !q.data!.items.length ? <EmptyState title="No reviews assigned" body="New assignments appear here and in your notifications." /> : (
          <ul className="divide-y divide-line">
            {q.data!.items.map((r) => (
              <li key={r.id}><Link to={`/ideas/${r.idea.id}?tab=reviews`} className="flex items-center justify-between gap-3 py-2.5 hover:text-pine">
                <span><span className="text-small text-ink-muted tnum">{r.idea.referenceCode}</span> <span className="font-medium">{r.idea.title}</span></span>
                <span className="flex items-center gap-2">{r.overdue ? <Badge tone="danger">Overdue</Badge> : <span className="text-small text-ink-muted">Due {fmtDate(r.dueAt)}</span>}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

interface CommitteeQueue { awaitingDecision: { id: string; referenceCode: string; title: string; aiScore: number | null; reportStatus: string | null; inStatusSince: string }[]; parkedDueForRevisit: unknown[]; staleRevisions: unknown[] }

function CommitteeHome() {
  const q = useQuery({ queryKey: ['committee', 'queue'], queryFn: () => api.get<CommitteeQueue>('/committee/queue') });
  const approved = useQuery({ queryKey: ['ideas', 'approved-no-project'], queryFn: () => api.page<{ id: string }>('/ideas', { status: 'APPROVED', pageSize: 1 }) });
  const summary = useQuery({ queryKey: ['analytics', 'summary', {}], queryFn: () => api.withMeta<{ submissions: number; approvalRate: number | null; inImplementation: number; completed: number }>('/analytics/summary') });
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Awaiting decision" value={q.data?.awaitingDecision.length ?? '—'} />
        <Stat label="Parked, due for revisit" value={q.data?.parkedDueForRevisit.length ?? '—'} />
        <Stat label="Approved without project" value={approved.data?.meta.total ?? '—'} />
        <Stat label="Approval rate" value={fmtPct(summary.data?.data.approvalRate)} demo={!!summary.data?.meta.includesDemoData} hint="Approved ÷ all decided" />
      </div>
      <Panel title="Awaiting decision" actions={<Link to="/committee" className="text-small font-medium text-pine hover:underline">Open committee queue</Link>}>
        {q.isLoading ? <LoadingBlock /> : !q.data?.awaitingDecision.length ? <EmptyState title="No ideas are waiting for a decision" /> : (
          <ul className="divide-y divide-line">
            {q.data.awaitingDecision.map((i) => (
              <li key={i.id}><Link to={`/ideas/${i.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-pine">
                <span><span className="text-small text-ink-muted tnum">{i.referenceCode}</span> <span className="font-medium">{i.title}</span></span>
                <span className="flex items-center gap-2 text-small text-ink-muted">{i.aiScore !== null && <Badge tone="ai">AI {Math.round(i.aiScore)}{i.reportStatus === 'HEURISTIC' ? ' est.' : ''}</Badge>}waiting {relative(i.inStatusSince).replace(' ago', '')}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

interface ProjectItem { id: string; title: string; status: string; health: string; progressPct: number; targetEndDate: string | null; overdueMilestones: number; idea: { referenceCode: string } }

function OwnerHome() {
  const q = useQuery({ queryKey: ['projects', 'mine'], queryFn: () => api.page<ProjectItem>('/implementation/projects', { mine: true }) });
  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <Panel title="My projects">
          {q.isLoading ? <LoadingBlock /> : !q.data?.items.length ? <EmptyState title="No projects assigned to you" body="When the committee approves an idea with you as owner, the project appears here." /> : (
            <ul className="divide-y divide-line">
              {q.data.items.map((p) => (
                <li key={p.id}><Link to={`/implementation/${p.id}`} className="flex flex-col gap-2 py-3 hover:text-pine sm:flex-row sm:items-center sm:justify-between">
                  <span><span className="text-small text-ink-muted tnum">{p.idea.referenceCode}</span> <span className="font-medium">{p.title}</span></span>
                  <span className="flex items-center gap-3"><HealthBadge health={p.health} status={p.status} /><Progress value={p.progressPct} />{p.overdueMilestones > 0 && <Badge tone="warning">{p.overdueMilestones} overdue</Badge>}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="lg:col-span-4"><PendingActions kinds={['MILESTONES']} /></div>
    </div>
  );
}

export function HealthBadge({ health, status }: { health: string; status?: string }) {
  if (status && ['COMPLETED', 'CANCELLED'].includes(status)) return <Badge tone={status === 'COMPLETED' ? 'success' : 'neutral'}>{titleCase(status)}</Badge>;
  const tone = health === 'ON_TRACK' ? 'success' : health === 'AT_RISK' ? 'warning' : 'danger';
  return <Badge tone={tone}>{health === 'ON_TRACK' ? '● On track' : health === 'AT_RISK' ? '▲ At risk' : '■ Off track'}</Badge>;
}

export function Progress({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label={`${Math.round(value)}% complete`}>
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-line"><span className="block h-full bg-pine" style={{ width: `${Math.min(100, value)}%` }} /></span>
      <span className="text-small tnum">{Math.round(value)}%</span>
    </span>
  );
}

interface AiHealth { llm: string; embeddings: { available: boolean; note: string | null }; last24h: { succeeded: number; failed: number }; providers: { displayName: string; credentialConfigured: boolean; isEnabled: boolean; isTestOnly: boolean; models: { displayName: string; status: string; availability: string; breaker: string }[] }[] }
interface AiDash { agents: { total: number; active: number; inactive: number; draft: number }; categories: { active: number; covered: number }; executions: { executions: number; failureRate: number | null; avgLatencyMs: number | null } }

function AdminHome() {
  const { can } = useAuth();
  const health = useQuery({ queryKey: ['admin', 'ai-health'], queryFn: () => api.get<AiHealth>('/admin/ai/health'), enabled: can('admin:config') || can('admin:ai_models') });
  const dash = useQuery({ queryKey: ['admin', 'ai-dashboard', {}], queryFn: () => api.get<AiDash>('/admin/ai/dashboard'), enabled: can('admin:ai_agents') });
  const users = useQuery({ queryKey: ['users', 'count'], queryFn: () => api.page<unknown>('/users', { pageSize: 1 }), enabled: can('admin:users') });
  const cats = useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<{ name: string; isActive: boolean; coverageGaps: string[] }[]>('/admin/ai/categories'), enabled: can('admin:ai_categories') });
  const gaps = (cats.data ?? []).filter((c) => c.isActive && c.coverageGaps.length);
  return (
    <div className="flex flex-col gap-6">
      {health.data && health.data.llm !== 'up' && (
        <div className="rounded-panel border border-info/40 bg-info-tint p-3 text-ui"><strong>No AI model can run evaluations right now.</strong> New submissions get a labelled heuristic estimate until a provider is configured. <Link to="/admin/ai/models" className="font-medium text-pine hover:underline">Check models</Link></div>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Users" value={users.data?.meta.total ?? '—'} />
        <Stat label="Active agents" value={dash.data ? `${dash.data.agents.active} of ${dash.data.agents.total}` : '—'} />
        <Stat label="Agent failure rate (30 days)" value={fmtPct(dash.data?.executions.failureRate === null || dash.data?.executions.failureRate === undefined ? null : dash.data.executions.failureRate * 100)} hint={`${dash.data?.executions.executions ?? 0} evaluations`} />
        <Stat label="Categories covered" value={dash.data ? `${dash.data.categories.covered} of ${dash.data.categories.active}` : '—'} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="AI providers and models" variant="ai" actions={<AiMark />}>
          {health.isLoading ? <LoadingBlock /> : (
            <ul className="flex flex-col gap-3">
              {health.data?.providers.map((p) => (
                <li key={p.displayName}>
                  <p className="font-medium">{p.displayName} {p.isTestOnly && <Badge>Test only</Badge>} {!p.credentialConfigured && <Badge tone="warning">No credential</Badge>} {!p.isEnabled && <Badge>Disabled</Badge>}</p>
                  <ul className="mt-1 flex flex-wrap gap-2">{p.models.map((m) => <li key={m.displayName}><Badge tone={m.availability === 'UP' ? 'success' : m.availability === 'DOWN' ? 'danger' : 'neutral'}>{m.displayName} · {m.availability.toLowerCase()}{m.breaker === 'OPEN' ? ' · paused' : ''}</Badge></li>)}</ul>
                </li>
              ))}
              <li className="text-small text-ink-muted">Embeddings: {health.data?.embeddings.available ? 'available' : `unavailable (${health.data?.embeddings.note ?? 'not configured'}); duplicate checks use text matching`}</li>
            </ul>
          )}
        </Panel>
        <Panel title="Configuration warnings">
          {cats.isLoading ? <LoadingBlock /> : gaps.length === 0 ? <p className="text-ui text-ink-muted">No coverage gaps in active categories.</p> : (
            <ul className="flex flex-col gap-2">{gaps.map((g) => <li key={g.name} className="text-ui"><Link to="/admin/ai/categories" className="font-medium text-pine hover:underline">{g.name}</Link>: no active specialist covers {g.coverageGaps.join(', ')}</li>)}</ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
