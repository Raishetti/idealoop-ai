import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useState } from 'react';
import { Banner } from '@/components/ui/ai';
import { Badge, Button, Checkbox, ErrorState, LoadingBlock, Modal, PageHeader, Panel, Select, Tabs, TextArea, TextField } from '@/components/ui/primitives';
import { Pager, Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fmtDate, fmtDateTime, titleCase } from '@/lib/format';
import { useDepartments } from '@/lib/queries';

const ROLES = ['EMPLOYEE', 'REVIEWER', 'COMMITTEE', 'IMPLEMENTATION_OWNER', 'ADMIN'];

// ───────────── Users and roles (S-25, S-26) ─────────────
interface User { id: string; email: string; fullName: string; jobTitle: string | null; isActive: boolean; lastLoginAt: string | null; department: { id: string; name: string }; roles: string[] }

export function UsersPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  return (
    <>
      <PageHeader title="Users and roles" subtitle="Accounts, role assignments and what each role may do." />
      {can('admin:roles') && <div className="mb-4"><Tabs label="Admin sections" value={tab} onChange={setTab} items={[{ id: 'users', label: 'Users' }, { id: 'roles', label: 'Role permissions' }]} /></div>}
      {tab === 'users' ? <UsersTable /> : <RoleMatrix />}
    </>
  );
}

function UsersTable() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<User | null>(null);
  const [creating, setCreating] = useState(false);
  const users = useQuery({ queryKey: ['users', q, page], queryFn: () => api.page<User>('/users', { q: q || undefined, page, pageSize: 20 }) });
  const status = useMutation({ mutationFn: (u: User) => api.patch(`/users/${u.id}/status`, { isActive: !u.isActive }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['users'] }), onError: (e) => toast('error', errorText(e)) });
  return (
    <>
      <div className="mb-3 flex items-end justify-between gap-3"><div className="w-72"><TextField label="Search" placeholder="Name or email" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div><Button variant="primary" onClick={() => setCreating(true)}>Add user</Button></div>
      <Table<User> caption="Users" rowKey={(u) => u.id} rows={users.data?.items} loading={users.isLoading} error={users.error}
        columns={[
          { key: 'name', header: 'Name', cell: (u) => <span><span className="font-medium">{u.fullName}</span>{!u.isActive && <Badge className="ml-2">Inactive</Badge>}<span className="block text-small text-ink-muted">{u.email}</span></span> },
          { key: 'dept', header: 'Department', cell: (u) => u.department.name },
          { key: 'roles', header: 'Roles', cell: (u) => <span className="flex flex-wrap gap-1">{u.roles.filter((r) => r !== 'EMPLOYEE').map((r) => <Badge key={r} tone="pine">{titleCase(r)}</Badge>)}</span> },
          { key: 'login', header: 'Last sign-in', cell: (u) => fmtDate(u.lastLoginAt) },
          { key: 'act', header: '', cell: (u) => <span className="flex gap-2"><Button size="sm" onClick={() => setEditing(u)}>Roles</Button><Button size="sm" variant="ghost" onClick={() => status.mutate(u)}>{u.isActive ? 'Deactivate' : 'Activate'}</Button></span> },
        ]} />
      <Pager meta={users.data?.meta} onPage={setPage} />
      {editing && <RolesDialog user={editing} onClose={() => setEditing(null)} />}
      {creating && <CreateUserDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function RolesDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [roles, setRoles] = useState<string[]>(user.roles);
  const m = useMutation({ mutationFn: () => api.put(`/users/${user.id}/roles`, { roles }), onSuccess: () => { toast('success', 'Roles saved'); void qc.invalidateQueries({ queryKey: ['users'] }); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title={`Roles for ${user.fullName}`} size="sm" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Save roles</Button></>}>
      <div className="flex flex-col gap-2">{ROLES.map((r) => <Checkbox key={r} label={titleCase(r)} checked={roles.includes(r)} disabled={r === 'EMPLOYEE'} onChange={(e) => setRoles((x) => (e.target.checked ? [...x, r] : x.filter((y) => y !== r)))} />)}</div>
      <p className="mt-3 text-small text-ink-muted">Administrators cannot record committee decisions (separation of duties). The last active administrator cannot lose the role.</p>
    </Modal>
  );
}

function CreateUserDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const depts = useDepartments();
  const [f, setF] = useState({ email: '', fullName: '', jobTitle: '', departmentId: '', password: '' });
  const m = useMutation({ mutationFn: () => api.post('/users', { ...f, jobTitle: f.jobTitle || undefined, roles: ['EMPLOYEE'] }), onSuccess: () => { toast('success', 'User added'); void qc.invalidateQueries({ queryKey: ['users'] }); onClose(); }, onError: (e) => toast('error', errorText(e)) });
  return (
    <Modal open onClose={onClose} title="Add user" busy={m.isPending} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={m.isPending} disabled={!f.email || !f.fullName || !f.departmentId || f.password.length < 10} onClick={() => m.mutate()}>Add user</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Full name" required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        <TextField label="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <TextField label="Job title" value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} />
        <Select label="Department" required placeholder="Choose…" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })} options={(depts.data ?? []).map((d) => ({ value: d.id, label: d.name }))} />
        <div className="sm:col-span-2"><TextField label="Temporary password" type="password" required helper="10–128 characters with a letter and a digit. Share it securely; the user should change it." value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

function RoleMatrix() {
  const qc = useQueryClient();
  const toast = useToast();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api.get<{ id: string; code: string; name: string; permissions: string[] }[]>('/roles') });
  const perms = useQuery({ queryKey: ['permissions'], queryFn: () => api.get<{ code: string; module: string; description: string }[]>('/permissions') });
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  useEffect(() => { if (roles.data) setDraft(Object.fromEntries(roles.data.map((r) => [r.id, r.permissions]))); }, [roles.data]);
  const save = useMutation({ mutationFn: (id: string) => api.put(`/roles/${id}/permissions`, { permissions: draft[id] }), onSuccess: () => { toast('success', 'Permissions saved'); void qc.invalidateQueries({ queryKey: ['roles'] }); }, onError: (e) => toast('error', errorText(e)) });
  if (roles.isLoading || perms.isLoading) return <LoadingBlock rows={8} />;
  if (roles.error) return <ErrorState error={roles.error} />;
  const modules = [...new Set(perms.data!.map((p) => p.module))];
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="w-full text-ui">
        <thead><tr><th className="sticky left-0 bg-surface p-2 text-left text-small text-ink-muted">Permission</th>{roles.data!.map((r) => <th key={r.id} className="p-2 text-center text-small">{r.name}</th>)}</tr></thead>
        <tbody>
          {modules.map((mod) => (
            <Fragment key={mod}>
              <tr><td colSpan={roles.data!.length + 1} className="bg-canvas px-2 py-1 text-small font-semibold">{titleCase(mod)}</td></tr>
              {perms.data!.filter((p) => p.module === mod).map((p) => (
                <tr key={p.code} className="border-t border-line">
                  <td className="sticky left-0 bg-surface p-2"><span className="block">{p.description}</span><span className="text-micro text-ink-muted">{p.code}</span></td>
                  {roles.data!.map((r) => <td key={r.id} className="p-2 text-center"><input type="checkbox" aria-label={`${r.name}: ${p.description}`} className="accent-pine" disabled={r.code === 'ADMIN' && p.code === 'decisions:make'} checked={draft[r.id]?.includes(p.code) ?? false} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.checked ? [...(d[r.id] ?? []), p.code] : (d[r.id] ?? []).filter((x) => x !== p.code) }))} /></td>)}
                </tr>
              ))}
            </Fragment>
          ))}
          <tr className="border-t border-line"><td className="sticky left-0 bg-surface p-2 text-small text-ink-muted">Changes apply at the next sign-in.</td>{roles.data!.map((r) => <td key={r.id} className="p-2 text-center"><Button size="sm" loading={save.isPending && save.variables === r.id} onClick={() => save.mutate(r.id)}>Save</Button></td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

// ───────────── Departments (S-27) ─────────────
export function DepartmentsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: ['departments', 'all'], queryFn: () => api.get<{ id: string; code: string; name: string; description: string | null; isActive: boolean; activeUsers: number }[]>('/departments', { includeInactive: 'true' }) });
  const [f, setF] = useState({ code: '', name: '', description: '' });
  const create = useMutation({ mutationFn: () => api.post('/departments', { ...f, description: f.description || undefined }), onSuccess: () => { toast('success', 'Department added'); setF({ code: '', name: '', description: '' }); void qc.invalidateQueries({ queryKey: ['departments'] }); }, onError: (e) => toast('error', errorText(e)) });
  const toggle = useMutation({ mutationFn: (d: { id: string; isActive: boolean }) => api.patch(`/departments/${d.id}`, { isActive: !d.isActive }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['departments'] }), onError: (e) => toast('error', errorText(e)) });
  return (
    <>
      <PageHeader title="Departments" />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Table caption="Departments" rowKey={(d) => d.id} rows={list.data} loading={list.isLoading} error={list.error} columns={[
            { key: 'code', header: 'Code', cell: (d) => <span className="tnum">{d.code}</span> },
            { key: 'name', header: 'Name', cell: (d) => <span>{d.name}{!d.isActive && <Badge className="ml-2">Inactive</Badge>}<span className="block text-small text-ink-muted">{d.description}</span></span> },
            { key: 'users', header: 'Active users', align: 'right', cell: (d) => d.activeUsers },
            { key: 'act', header: '', cell: (d) => <Button size="sm" variant="ghost" onClick={() => toggle.mutate(d)}>{d.isActive ? 'Deactivate' : 'Activate'}</Button> },
          ]} />
        </div>
        <div className="lg:col-span-4">
          <Panel title="Add department">
            <div className="flex flex-col gap-3">
              <TextField label="Code" required placeholder="e.g. SALES" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
              <TextField label="Name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <TextArea label="Description" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} helper="Used as context by the department-aware specialists." />
              <Button variant="primary" disabled={!f.code || f.name.length < 2} loading={create.isPending} onClick={() => create.mutate()}>Add department</Button>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}

// ───────────── Evaluation settings (S-28) ─────────────
interface Criterion { code: string; name: string; description: string; weight: number; isActive: boolean; higherIsBetter: boolean; coverageAgentName: string | null; rubric: Record<string, string> }
interface Settings { values: Record<string, unknown>; meta: { key: string; default: unknown }[]; warnings: { code: string; message: string }[] }

const SETTING_GROUPS: { title: string; keys: [string, string][] }[] = [
  { title: 'Review and workflow', keys: [['review.required_reviewers', 'Reviewers per idea'], ['review.sla_days', 'Review deadline (days)'], ['review.auto_assign', 'Assign reviewers automatically'], ['review.blind', 'Blind review'], ['workflow.max_revisions', 'Maximum revisions'], ['park.default_revisit_days', 'Default revisit after parking (days)'], ['ideas.employee_visibility', 'Employees can see']] },
  { title: 'Specialist selection', keys: [['selection.max_agents', 'Agent limit (automatic)'], ['selection.max_agents_manual', 'Agent limit (adjusted or manual)'], ['selection.hybrid_autostart_hours', 'Auto-start an unconfirmed run after (hours)'], ['rerun.max_per_reviewer_per_idea_per_day', 'Re-runs per reviewer per idea per day']] },
  { title: 'Classification and duplicates', keys: [['classification.include_threshold', 'Category inclusion threshold'], ['classification.max_categories', 'Maximum categories'], ['duplicate.related_threshold', 'Related idea threshold (semantic)'], ['duplicate.potential_duplicate_threshold', 'Potential duplicate threshold'], ['duplicate.lexical_related_threshold', 'Related idea threshold (text match)']] },
];

export function EvaluationSettingsPage() {
  const [tab, setTab] = useState<'criteria' | 'settings' | 'themes'>('criteria');
  return (
    <>
      <PageHeader title="Evaluation settings" subtitle="How ideas are scored, reviewed and routed." />
      <div className="mb-4"><Tabs label="Settings sections" value={tab} onChange={setTab} items={[{ id: 'criteria', label: 'Criteria and weights' }, { id: 'settings', label: 'Workflow and AI settings' }, { id: 'themes', label: 'Strategic themes' }]} /></div>
      {tab === 'criteria' && <CriteriaEditor />}
      {tab === 'settings' && <SettingsEditor />}
      {tab === 'themes' && <ThemesEditor />}
    </>
  );
}

function CriteriaEditor() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['criteria-admin'], queryFn: () => api.get<{ items: Criterion[] }>('/admin/evaluation-criteria') });
  const [w, setW] = useState<Record<string, number>>({});
  useEffect(() => { if (q.data) setW(Object.fromEntries(q.data.items.map((c) => [c.code, c.weight]))); }, [q.data]);
  const save = useMutation({ mutationFn: () => api.put('/admin/evaluation-criteria', { criteria: Object.entries(w).map(([code, weight]) => ({ code, weight })) }), onSuccess: () => { toast('success', 'Weights saved. Existing evaluations keep their weights.'); void qc.invalidateQueries({ queryKey: ['criteria-admin'] }); }, onError: (e) => toast('error', errorText(e)) });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const total = q.data!.items.filter((c) => c.isActive).reduce((n, c) => n + (w[c.code] ?? 0), 0);
  return (
    <Panel title="Criteria" actions={<span className={`text-ui font-semibold tnum ${Math.abs(total - 100) < 0.01 ? 'text-success' : 'text-danger'}`}>Total {total} / 100</span>}>
      <ul className="flex flex-col divide-y divide-line">{q.data!.items.map((c) => (
        <li key={c.code} className="flex flex-wrap items-start gap-4 py-3">
          <div className="min-w-0 flex-1"><p className="font-semibold">{c.name} {!c.higherIsBetter && <span className="text-small font-normal text-ink-muted">(lower is better)</span>}</p><p className="text-small text-ink-muted">{c.description}</p>{c.coverageAgentName && <p className="text-small text-ink-muted">Coverage specialist: {c.coverageAgentName}</p>}
            <details className="mt-1 text-small"><summary className="cursor-pointer text-pine">Rubric</summary><ol className="mt-1 list-decimal pl-5">{Object.entries(c.rubric).map(([k, v]) => <li key={k} value={Number(k)}>{v}</li>)}</ol></details></div>
          <div className="w-28"><TextField label="Weight" type="number" min={0} max={100} value={w[c.code] ?? 0} onChange={(e) => setW((x) => ({ ...x, [c.code]: Number(e.target.value) }))} /></div>
        </li>
      ))}</ul>
      <div className="mt-3 flex items-center justify-end gap-3"><span className="text-small text-ink-muted">Changing weights does not rescore existing ideas; start a re-run to rescore.</span><Button variant="primary" disabled={Math.abs(total - 100) > 0.01} loading={save.isPending} onClick={() => save.mutate()}>Save weights</Button></div>
    </Panel>
  );
}

function SettingsEditor() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['settings-admin'], queryFn: () => api.get<Settings>('/admin/settings') });
  const [v, setV] = useState<Record<string, unknown>>({});
  useEffect(() => { if (q.data) setV(q.data.values); }, [q.data]);
  const changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => q.data && q.data.values[k] !== x));
  const save = useMutation({ mutationFn: () => api.patch('/admin/settings', { values: changed }), onSuccess: () => { toast('success', 'Settings saved'); void qc.invalidateQueries({ queryKey: ['settings-admin'] }); }, onError: (e) => toast('error', errorText(e)) });
  if (q.isLoading) return <LoadingBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const input = (key: string, label: string) => {
    const val = v[key];
    if (typeof val === 'boolean') return <Checkbox key={key} label={label} checked={val} onChange={(e) => setV({ ...v, [key]: e.target.checked })} />;
    if (key === 'ideas.employee_visibility') return <Select key={key} label={label} value={String(val)} onChange={(e) => setV({ ...v, [key]: e.target.value })} options={[{ value: 'OWN', label: 'Only their own ideas' }, { value: 'DEPARTMENT', label: 'Ideas from their department' }, { value: 'ALL', label: 'All submitted ideas' }]} />;
    return <TextField key={key} label={label} type="number" step="any" value={String(val ?? '')} onChange={(e) => setV({ ...v, [key]: e.target.value === '' ? '' : Number(e.target.value) })} />;
  };
  return (
    <div className="flex flex-col gap-4">
      {q.data!.warnings.map((w) => <Banner key={w.message} tone="warning" title={w.message} />)}
      {SETTING_GROUPS.map((g) => <Panel key={g.title} title={g.title}><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{g.keys.map(([k, l]) => input(k, l))}</div></Panel>)}
      <div className="flex justify-end"><Button variant="primary" disabled={!Object.keys(changed).length} loading={save.isPending} onClick={() => save.mutate()}>Save settings</Button></div>
    </div>
  );
}

function ThemesEditor() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['themes'], queryFn: () => api.get<{ id: string; name: string; description: string; isActive: boolean }[]>('/admin/strategic-themes') });
  const [f, setF] = useState({ name: '', description: '' });
  const create = useMutation({ mutationFn: () => api.post('/admin/strategic-themes', f), onSuccess: () => { toast('success', 'Theme added'); setF({ name: '', description: '' }); void qc.invalidateQueries({ queryKey: ['themes'] }); }, onError: (e) => toast('error', errorText(e)) });
  const toggle = useMutation({ mutationFn: (t: { id: string; isActive: boolean }) => api.patch(`/admin/strategic-themes/${t.id}`, { isActive: !t.isActive }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['themes'] }) });
  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="lg:col-span-8"><Panel title="Themes used for strategic alignment">
        {q.isLoading ? <LoadingBlock /> : <ul className="divide-y divide-line">{q.data?.map((t) => <li key={t.id} className="flex items-start justify-between gap-3 py-2.5"><span><span className="font-medium">{t.name}</span>{!t.isActive && <Badge className="ml-2">Inactive</Badge>}<span className="block text-small text-ink-muted">{t.description}</span></span><Button size="sm" variant="ghost" onClick={() => toggle.mutate(t)}>{t.isActive ? 'Deactivate' : 'Activate'}</Button></li>)}</ul>}
      </Panel></div>
      <div className="lg:col-span-4"><Panel title="Add theme"><div className="flex flex-col gap-3">
        <TextField label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <TextArea label="Description" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <Button variant="primary" disabled={f.name.length < 3 || f.description.length < 10} loading={create.isPending} onClick={() => create.mutate()}>Add theme</Button>
      </div></Panel></div>
    </div>
  );
}

// ───────────── Audit log (S-29) ─────────────
interface AuditRow { id: string; action: string; entityType: string; entityId: string; before: unknown; after: unknown; createdAt: string; actor: { fullName: string } | null }

export function AuditPage() {
  const [f, setF] = useState({ entityType: '', action: '' });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditRow | null>(null);
  const q = useQuery({ queryKey: ['audit', f, page], queryFn: () => api.page<AuditRow>('/admin/audit-logs', { entityType: f.entityType || undefined, action: f.action || undefined, page, pageSize: 25 }) });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every configuration and workflow change, with before and after values. Secrets are never recorded." />
      <div className="mb-3 grid max-w-xl grid-cols-2 gap-3">
        <TextField label="Entity type" placeholder="idea, ai_agent, system_settings…" value={f.entityType} onChange={(e) => { setF({ ...f, entityType: e.target.value }); setPage(1); }} />
        <TextField label="Action contains" value={f.action} onChange={(e) => { setF({ ...f, action: e.target.value }); setPage(1); }} />
      </div>
      <Table<AuditRow> caption="Audit log" rowKey={(r) => r.id} rows={q.data?.items} loading={q.isLoading} error={q.error} onRowClick={setOpen} columns={[
        { key: 'at', header: 'When', cell: (r) => fmtDateTime(r.createdAt) },
        { key: 'who', header: 'Who', cell: (r) => r.actor?.fullName ?? 'System' },
        { key: 'action', header: 'Action', cell: (r) => <span className="font-medium">{r.action}</span> },
        { key: 'entity', header: 'Entity', cell: (r) => <span className="text-small">{r.entityType} · <span className="tnum text-ink-muted">{r.entityId.slice(0, 8)}</span></span> },
      ]} />
      <Pager meta={q.data?.meta} onPage={setPage} />
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.action ?? ''} size="lg">
        {open && <div className="grid gap-3 md:grid-cols-2">{(['before', 'after'] as const).map((k) => <div key={k}><p className="mb-1 text-small font-semibold">{titleCase(k)}</p><pre className="max-h-96 overflow-auto rounded-control bg-canvas p-2 text-small">{open[k] ? JSON.stringify(open[k], null, 2) : '—'}</pre></div>)}</div>}
      </Modal>
    </>
  );
}
