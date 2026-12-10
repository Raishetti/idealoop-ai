import { ReactNode, useState } from 'react';
import { DemoBadge, Panel } from './primitives';

/**
 * Chart colours validated with the dataviz palette checker (lightness, chroma, CVD and contrast all pass on white).
 * They replace the Phase 3 six-colour categorical list, which failed the chroma and normal-vision checks.
 * Charts never need more than two categorical series; single-series charts use SERIES[0].
 */
export const SERIES = ['#008a6e', '#6a4ce2'] as const;
export const AXIS = { tick: { fontSize: 12, fill: '#5B6675' }, stroke: '#7D8796' };
export const GRID = '#DCE1E7';

/** Every chart has a table alternative (design-system §10) and a one-sentence summary for screen readers. */
export function ChartPanel({ title, summary, demo, table, children, actions }: { title: string; summary: string; demo?: boolean; table: { headers: string[]; rows: (string | number | null)[][] }; children: ReactNode; actions?: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel title={title} actions={<>{demo && <DemoBadge />}{actions}<button className="text-small font-medium text-pine hover:underline" onClick={() => setAsTable((t) => !t)} aria-pressed={asTable}>{asTable ? 'Show chart' : 'Show table'}</button></>}>
      <p className="sr-only">{summary}</p>
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-ui">
            <thead><tr>{table.headers.map((h, i) => <th key={h} className={`border-b border-line py-1.5 text-small font-semibold text-ink-muted ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, k) => <tr key={k} className="border-b border-line last:border-0">{r.map((c, i) => <td key={i} className={`py-1.5 ${i ? 'text-right tnum' : ''}`}>{c ?? '—'}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : <div className="h-64" role="img" aria-label={summary}>{children}</div>}
    </Panel>
  );
}
