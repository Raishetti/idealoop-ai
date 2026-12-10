import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  Bell, BarChart3, Bot, Boxes, ClipboardCheck, Cpu, FileClock, Gavel, Home, Layers, Lightbulb, LogOut, Menu, PlusCircle, Search, Settings2, Tags, Users, Building2, Gauge, ListChecks,
} from 'lucide-react';
import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { relative } from '@/lib/format';
import { useDashboard, useDemoMode, useUnreadCount } from '@/lib/queries';
import { Avatar, Button, LoadingBlock } from '../ui/primitives';

interface NavItem { to: string; label: string; icon: ReactNode; show: boolean; count?: number; end?: boolean }

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { can, hasRole, user, logout } = useAuth();
  const dash = useDashboard();
  const count = (kind: string) => dash.data?.pendingActions.filter((a) => a.kind.startsWith(kind)).reduce((n, a) => n + a.count, 0);
  const mine = (dash.data?.pendingActions ?? []).filter((a) => ['SEND_TO_REVIEW', 'REVISE'].includes(a.kind)).reduce((n, a) => n + a.count, 0);
  const sections: { title?: string; items: NavItem[] }[] = [
    { items: [
      { to: '/', label: 'Home', icon: <Home size={18} />, show: true, end: true },
      { to: '/ideas?view=mine', label: 'My ideas', icon: <Lightbulb size={18} />, show: true, count: mine || undefined },
      { to: '/ideas/new', label: 'Submit an idea', icon: <PlusCircle size={18} />, show: can('ideas:create') },
      { to: '/ideas', label: 'All ideas', icon: <Layers size={18} />, show: can('ideas:read_all') || hasRole('REVIEWER'), end: true },
    ] },
    { title: 'Review', items: [
      { to: '/reviews', label: 'Reviews', icon: <ClipboardCheck size={18} />, show: can('reviews:perform') || can('reviews:assign'), count: count('REVIEWS') },
      { to: '/committee', label: 'Committee', icon: <Gavel size={18} />, show: can('decisions:make'), count: count('DECISIONS') },
    ] },
    { title: 'Delivery', items: [
      { to: '/implementation', label: 'Projects', icon: <Boxes size={18} />, show: can('implementation:manage') || can('implementation:assign') || can('analytics:view'), count: count('MILESTONES') },
      { to: '/analytics', label: 'Analytics', icon: <BarChart3 size={18} />, show: can('analytics:view') },
    ] },
    { title: 'Admin', items: [
      { to: '/admin/users', label: 'Users and roles', icon: <Users size={18} />, show: can('admin:users') },
      { to: '/admin/departments', label: 'Departments', icon: <Building2 size={18} />, show: can('admin:departments') },
      { to: '/admin/evaluation', label: 'Evaluation settings', icon: <Settings2 size={18} />, show: can('admin:config') },
      { to: '/admin/ai', label: 'AI agents', icon: <Bot size={18} />, show: can('admin:ai_agents') || can('ai:execution_details'), end: true },
      { to: '/admin/ai/models', label: 'Models', icon: <Cpu size={18} />, show: can('admin:ai_models') },
      { to: '/admin/ai/categories', label: 'Categories', icon: <Tags size={18} />, show: can('admin:ai_categories') },
      { to: '/admin/ai/usage', label: 'AI usage', icon: <Gauge size={18} />, show: can('admin:ai_models') },
      { to: '/admin/audit', label: 'Audit log', icon: <FileClock size={18} />, show: can('audit:read') },
    ] },
  ];
  const loc = useLocation();
  const isActive = (to: string, end?: boolean) => {
    const [path, qs] = to.split('?');
    if (qs) return loc.pathname === path && loc.search.includes(qs);
    return end ? loc.pathname === path && !loc.search.includes('view=mine') : loc.pathname.startsWith(path!);
  };
  return (
    <nav aria-label="Main" className={clsx('flex h-full flex-col bg-ink text-white transition-[width] duration-200', collapsed ? 'w-16' : 'w-60')}>
      <div className="flex h-14 items-center gap-2 px-4">
        <button onClick={onToggle} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} className="rounded-control p-1 hover:bg-white/10"><Menu size={18} /></button>
        {!collapsed && <Link to="/" className="flex items-center gap-2 font-semibold"><LoopLogo />IdeaLoop AI</Link>}
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {sections.map((s, si) => {
          const items = s.items.filter((i) => i.show);
          if (!items.length) return null;
          return (
            <div key={si} className="mt-3">
              {s.title && !collapsed && <p className="px-3 pb-1 text-micro text-white/60">{s.title}</p>}
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} title={collapsed ? i.label : undefined}
                  className={() => clsx('relative flex items-center gap-3 rounded-control px-3 py-2 text-ui', isActive(i.to, i.end) ? 'bg-pine-tint font-medium text-pine before:absolute before:left-0 before:top-1 before:h-6 before:w-[3px] before:rounded-full before:bg-pine' : 'text-white/85 hover:bg-white/10')}>
                  <span aria-hidden>{i.icon}</span>
                  {!collapsed && <span className="flex-1">{i.label}</span>}
                  {!collapsed && !!i.count && <span className="rounded-full bg-marigold px-1.5 text-micro font-semibold text-ink tnum" aria-label={`${i.count} waiting`}>{i.count}</span>}
                </NavLink>
              ))}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2 border-t border-white/10 p-3">
        <Avatar name={user?.fullName} size={32} />
        {!collapsed && <div className="min-w-0 flex-1"><p className="truncate text-ui font-medium">{user?.fullName}</p><p className="truncate text-micro text-white/60">{user?.department.name}</p></div>}
        <button onClick={() => void logout()} aria-label="Sign out" title="Sign out" className="rounded-control p-1.5 text-white/80 hover:bg-white/10"><LogOut size={16} /></button>
      </div>
    </nav>
  );
}

export function LoopLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="4" opacity=".9" /><circle cx="27" cy="16" r="3.5" fill="#E0A21B" /></svg>
  );
}

interface Notification { id: string; type: string; title: string; body: string | null; linkPath: string | null; readAt: string | null; createdAt: string }

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const qc = useQueryClient();
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const list = useQuery({ queryKey: ['notifications', 'recent'], queryFn: () => api.page<Notification>('/notifications', { pageSize: 15 }), enabled: open });
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const go = async (n: Notification) => {
    // Navigation must not be blocked by a failed read receipt; the notification then stays visibly unread.
    if (!n.readAt) await api.patch(`/notifications/${n.id}/read`, {}).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    setOpen(false);
    if (n.linkPath) nav(n.linkPath);
  };
  const readAll = async () => {
    await api.post('/notifications/read-all');
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };
  const c = unread.data?.count ?? 0;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Notifications${c ? `, ${c} unread` : ''}`} className="relative rounded-control p-2 text-ink-muted hover:bg-canvas">
        <Bell size={18} />
        {c > 0 && <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-semibold leading-[18px] text-white tnum">{c > 99 ? '99+' : c}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-[400px] max-w-[calc(100vw-2rem)] rounded-panel border border-line bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <p className="font-semibold">Notifications</p>
            {c > 0 && <button className="text-small font-medium text-pine hover:underline" onClick={readAll}>Mark all as read</button>}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {list.isLoading && <div className="p-4"><LoadingBlock /></div>}
            {list.data?.items.length === 0 && <p className="p-6 text-center text-ui text-ink-muted">You're all caught up.</p>}
            {list.data?.items.map((n) => (
              <button key={n.id} onClick={() => void go(n)} className={clsx('flex w-full gap-3 border-b border-line px-4 py-3 text-left last:border-0 hover:bg-canvas', !n.readAt && 'bg-pine-tint/40')}>
                <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-pine')} aria-hidden />
                <span className="flex-1"><span className="block text-ui">{n.title}</span>{n.body && <span className="block truncate text-small text-ink-muted">{n.body}</span>}<span className="text-micro text-ink-muted">{relative(n.createdAt)}</span></span>
              </button>
            ))}
          </div>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-small font-medium text-pine hover:bg-canvas">See all notifications</Link>
        </div>
      )}
    </div>
  );
}

function TopBar() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) { e.preventDefault(); ref.current?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) nav(`/ideas?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <header className="flex h-14 items-center gap-4 border-b border-line bg-surface px-6">
      <form role="search" onSubmit={submit} className="mx-auto flex w-full max-w-md items-center gap-2 rounded-control border border-line-strong px-3">
        <Search size={16} className="text-ink-muted" aria-hidden />
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search ideas" placeholder="Search ideas" className="h-9 flex-1 bg-transparent text-ui outline-none" />
        <kbd className="rounded border border-line px-1.5 text-micro text-ink-muted">/</kbd>
      </form>
      <NotificationBell />
    </header>
  );
}

export function AppLayout() {
  const { user, ready } = useAuth();
  const demo = useDemoMode();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('nav-collapsed') === '1' || window.innerWidth < 1280; } catch { return false; }
  });
  const toggle = () => setCollapsed((c) => { try { localStorage.setItem('nav-collapsed', c ? '0' : '1'); } catch { /* storage unavailable */ } return !c; });
  if (!ready) return <div className="p-10"><LoadingBlock /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return (
    <div className="flex h-screen overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {demo.data && <div className="border-b border-marigold/40 bg-marigold-tint px-6 py-1.5 text-small text-marigold-ink">Demo environment with fictional data. Northwind Labs and everyone in it are invented.</div>}
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto focus:outline-none">
          <div className="mx-auto max-w-content px-4 py-6 lg:px-6"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}

/** Direct URL to a screen the user cannot use shows the same page as a missing resource (S-39). */
export function RequirePermission({ any, children }: { any: string[]; children: ReactNode }) {
  const { can } = useAuth();
  return any.some((p) => can(p)) ? <>{children}</> : <NotFound />;
}

export function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <ListChecks size={32} className="mx-auto text-ink-muted" aria-hidden />
      <h1 className="mt-3 text-h1 font-semibold">Page not found</h1>
      <p className="mt-2 text-ui text-ink-muted">It may not exist, or you may not have access to it.</p>
      <Link to="/"><Button variant="primary" className="mt-4">Go to home</Button></Link>
    </div>
  );
}
