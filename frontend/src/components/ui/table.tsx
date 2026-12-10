import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ReactNode } from 'react';
import { Page } from '@/lib/api';
import { Button, EmptyState, ErrorState, Skeleton } from './primitives';

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
}

export function Table<T>({ columns, rows, loading, error, retry, empty, rowKey, onRowClick, caption }: {
  columns: Column<T>[]; rows?: T[]; loading?: boolean; error?: unknown; retry?: () => void; empty?: ReactNode; rowKey: (r: T) => string; onRowClick?: (r: T) => void; caption?: string;
}) {
  if (error) return <ErrorState error={error} retry={retry} />;
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="w-full border-collapse text-ui">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="sticky top-0 bg-canvas/80">
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={clsx('whitespace-nowrap border-b border-line px-3 py-2 text-small font-semibold text-ink-muted', c.align === 'right' ? 'text-right' : 'text-left')}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 5 }, (_, i) => <tr key={i}>{columns.map((c) => <td key={c.key} className="border-b border-line px-3 py-3"><Skeleton className="h-4 w-full" /></td>)}</tr>)}
          {!loading && rows?.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={clsx('border-b border-line last:border-0', onRowClick && 'cursor-pointer hover:bg-pine-tint/50')}>
              {columns.map((c) => <td key={c.key} className={clsx('px-3 py-2.5 align-top', c.align === 'right' && 'text-right tnum', c.className)}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {!loading && rows && rows.length === 0 && (empty ?? <EmptyState title="Nothing here yet" />)}
    </div>
  );
}

export function Pager({ meta, onPage }: { meta?: Page<unknown>['meta']; onPage: (p: number) => void }) {
  if (!meta || meta.total <= meta.pageSize) return null;
  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.total, meta.page * meta.pageSize);
  return (
    <div className="mt-3 flex items-center justify-between text-small text-ink-muted">
      <span className="tnum">{from}–{to} of {meta.total}</span>
      <div className="flex gap-2">
        <Button size="sm" icon={<ChevronLeft size={14} />} disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Previous</Button>
        <Button size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Next<ChevronRight size={14} /></Button>
      </div>
    </div>
  );
}
