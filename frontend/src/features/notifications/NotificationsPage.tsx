import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingBlock, PageHeader, Panel, Tabs } from '@/components/ui/primitives';
import { Pager } from '@/components/ui/table';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';

interface N { id: string; type: string; title: string; body: string | null; linkPath: string | null; readAt: string | null; createdAt: string }

export function NotificationsPage() {
  const [unread, setUnread] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['notifications', 'page', unread, page], queryFn: () => api.page<N>('/notifications', { unreadOnly: unread === 'unread' || undefined, page, pageSize: 20 }) });
  const open = async (n: N) => { if (!n.readAt) await api.patch(`/notifications/${n.id}/read`, {}); void qc.invalidateQueries({ queryKey: ['notifications'] }); if (n.linkPath) nav(n.linkPath); };
  return (
    <>
      <PageHeader title="Notifications" actions={<Button onClick={async () => { await api.post('/notifications/read-all'); void qc.invalidateQueries({ queryKey: ['notifications'] }); }}>Mark all as read</Button>} />
      <div className="mb-4"><Tabs label="Filter" value={unread} onChange={(v) => { setUnread(v); setPage(1); }} items={[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread' }]} /></div>
      <Panel>
        {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorState error={q.error} /> : !q.data!.items.length ? <EmptyState title="You're all caught up" /> : (
          <ul className="divide-y divide-line">{q.data!.items.map((n) => (
            <li key={n.id}><button onClick={() => void open(n)} className={clsx('flex w-full items-start gap-3 px-1 py-3 text-left hover:bg-canvas', !n.readAt && 'font-medium')}>
              <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-pine')} aria-label={n.readAt ? undefined : 'Unread'} />
              <span className="flex-1"><span className="block text-ui">{n.title}</span>{n.body && <span className="block text-small font-normal text-ink-muted">{n.body}</span>}</span>
              <span className="text-small font-normal text-ink-muted">{fmtDateTime(n.createdAt)}</span>
            </button></li>
          ))}</ul>
        )}
      </Panel>
      <Pager meta={q.data?.meta} onPage={setPage} />
    </>
  );
}
