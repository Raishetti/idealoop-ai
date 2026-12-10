import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartPanel, GRID, SERIES } from '@/components/ui/chart';
import { Badge, Button, ErrorState, PageHeader, Panel, Select, Stat, TextField } from '@/components/ui/primitives';
import { STATUS, type IdeaStatus } from '@/components/ui/status';
import { useToast } from '@/components/ui/toast';
import { api, errorText } from '@/lib/api';
import { fmtDate, fmtPct, titleCase } from '@/lib/format';
import { useDepartments } from '@/lib/queries';

interface Summary { submissions: number; approvalRate: number | null; underReview: number; inImplementation: number; completed: number; averageScore: number | null; scoredIdeas: number; definitions: Record<string, string> }
interface ImpactRow { metricType: string; unit: string; metrics: number; measured: number; averageAttainmentPct: number | null; notMeasured: number; overdueWithoutMeasurement: number }
interface ImpactMetric { id: string; name: string; unit: string; ideaReference: string; projectTitle: string; baselineValue: number | null; plannedValue: number; realisedValue: number | null; attainmentPct: number | null; status: string; isDemoData: boolean }

function useAnalytics<T>(path: string, filters: Record<string, unknown>) {
  return useQuery({ queryKey: ['analytics', path, filters], queryFn: () => api.withMeta<T>(`/analytics/${path}`, filters as never) });
}

const tooltipStyle = { contentStyle: { borderRadius: 8, border: '1px solid #DCE1E7', fontSize: 13 } };

export function AnalyticsPage() {
  const depts = useDepartments();
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [dept, setDept] = useState('');
  const [interval, setInterval] = useState<'week' | 'month'>('week');
  const f = { from: from || undefined, to: to ? `${to}T23:59:59Z` : undefined, departmentId: dept ? [dept] : undefined };
  const summary = useAnalytics<Summary>('summary', f);
  const trend = useAnalytics<{ series: { period: string; submissions: number; decisions: number }[] }>('submission-trend', { ...f, interval });
  const status = useAnalytics<{ status: string; count: number }[]>('status-distribution', f);
  const departments = useAnalytics<{ name: string; submissions: number; approvals: number; approvalRate: number | null; averageScore: number | null }[]>('department-distribution', f);
  const scores = useAnalytics<{ histogram: { range: string; count: number }[]; criteria: { code: string; name: string; averageRating: number; ideas: number }[]; note: string }>('score-distribution', f);
  const progress = useAnalytics<{ projects: number; averageProgress: number | null; byHealth: { health: string; count: number }[]; overdueMilestones: { id: string; title: string; dueDate: string; ideaReference: string; projectTitle: string }[] }>('implementation-progress', f);
  const impact = useAnalytics<{ byType: ImpactRow[]; metrics: ImpactMetric[]; note: string }>('impact', f);
  const demo = !!summary.data?.meta.includesDemoData;
  const s = summary.data?.data;
  const exportCsv = (type: 'ideas' | 'impact') => api.download('/analytics/export', { type, ...f } as never).catch((e) => toast('error', errorText(e)));
  const statusRows = (status.data?.data ?? []).map((r) => ({ name: STATUS[r.status as IdeaStatus]?.label ?? r.status, count: r.count }));
  const measured = (impact.data?.data.metrics ?? []).filter((m) => m.realisedValue !== null);
  return (
    <>
      <PageHeader title="Analytics" subtitle="Submission, decision and delivery figures for the ideas in scope."
        actions={<><Button icon={<Download size={16} />} onClick={() => void exportCsv('ideas')}>Export ideas</Button><Button icon={<Download size={16} />} onClick={() => void exportCsv('impact')}>Export impact</Button></>} />
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-panel border border-line bg-surface p-3">
        <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <div className="min-w-[200px]"><Select label="Department" placeholder="All departments" value={dept} onChange={(e) => setDept(e.target.value)} options={(depts.data ?? []).map((d) => ({ value: d.id, label: d.name }))} /></div>
        {(from || to || dept) && <Button variant="ghost" onClick={() => { setFrom(''); setTo(''); setDept(''); }}>Clear filters</Button>}
        {demo && <p className="ml-auto text-small text-ink-muted"><Badge>Demo data</Badge> Includes the fictional sample dataset.</p>}
      </div>
      {summary.error ? <ErrorState error={summary.error} retry={() => void summary.refetch()} /> : (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Stat label="Submissions" value={s?.submissions ?? '—'} demo={demo} />
          <Stat label="Approval rate" value={fmtPct(s?.approvalRate)} hint="Approved ÷ all decided" />
          <Stat label="Under review" value={s?.underReview ?? '—'} hint="Reviewers or committee" />
          <Stat label="In implementation" value={s?.inImplementation ?? '—'} hint={`${s?.completed ?? 0} completed`} />
          <Stat label="Average AI score" value={s?.averageScore ?? '—'} hint={`${s?.scoredIdeas ?? 0} ideas scored by agents`} />
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartPanel title="Submissions and decisions" demo={demo} summary={`Submissions and decisions per ${interval}.`}
          actions={<select aria-label="Interval" value={interval} onChange={(e) => setInterval(e.target.value as 'week' | 'month')} className="h-7 rounded-control border border-line-strong px-1 text-small"><option value="week">Weekly</option><option value="month">Monthly</option></select>}
          table={{ headers: ['Period', 'Submissions', 'Decisions'], rows: (trend.data?.data.series ?? []).map((r) => [fmtDate(r.period), r.submissions, r.decisions]) }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend.data?.data.series ?? []} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="period" tickFormatter={(d) => fmtDate(d).replace(/ \d{4}$/, '')} {...AXIS} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip labelFormatter={(d) => fmtDate(d as string)} {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="linear" dataKey="submissions" name="Submissions" stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 5 }} />
              <Line type="linear" dataKey="decisions" name="Decisions" stroke={SERIES[1]} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 4 }} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="Ideas by status" demo={demo} summary="Number of ideas in each status." table={{ headers: ['Status', 'Ideas'], rows: statusRows.map((r) => [r.name, r.count]) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statusRows} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 40 }}>
              <CartesianGrid stroke={GRID} horizontal={false} />
              <XAxis type="number" allowDecimals={false} {...AXIS} />
              <YAxis type="category" dataKey="name" width={110} {...AXIS} />
              <Tooltip cursor={{ fill: '#F3F5F7' }} {...tooltipStyle} />
              <Bar dataKey="count" name="Ideas" fill={SERIES[0]} radius={[0, 4, 4, 0]} barSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="By department" demo={demo} summary="Submissions and approvals per department."
          table={{ headers: ['Department', 'Submissions', 'Approvals', 'Approval rate', 'Avg AI score'], rows: (departments.data?.data ?? []).map((d) => [d.name, d.submissions, d.approvals, fmtPct(d.approvalRate), d.averageScore]) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={departments.data?.data ?? []} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barGap={2}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="name" {...AXIS} interval={0} tick={{ ...AXIS.tick, fontSize: 11 }} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip cursor={{ fill: '#F3F5F7' }} {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="submissions" name="Submissions" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
              <Bar dataKey="approvals" name="Approvals" fill={SERIES[1]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
        <ChartPanel title="AI score distribution" demo={demo} summary="Number of ideas per 10-point AI score band. Heuristic estimates are excluded."
          table={{ headers: ['Score band', 'Ideas'], rows: (scores.data?.data.histogram ?? []).map((h) => [h.range, h.count]) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={scores.data?.data.histogram ?? []} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="range" {...AXIS} interval={0} tick={{ ...AXIS.tick, fontSize: 11 }} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip cursor={{ fill: '#F3F5F7' }} {...tooltipStyle} />
              <Bar dataKey="count" name="Ideas" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>
      {scores.data && <p className="mt-2 text-small text-ink-muted">{scores.data.data.note} {scores.data.data.criteria.length ? `Average ratings: ${scores.data.data.criteria.map((c) => `${c.name} ${c.averageRating}`).join(' · ')}.` : ''}</p>}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Implementation">
          <p className="text-ui"><span className="font-semibold tnum">{progress.data?.data.projects ?? '—'}</span> projects · average progress <span className="font-semibold tnum">{fmtPct(progress.data?.data.averageProgress)}</span></p>
          <div className="mt-2 flex flex-wrap gap-2">{progress.data?.data.byHealth.map((h) => <Badge key={h.health} tone={h.health === 'ON_TRACK' ? 'success' : h.health === 'AT_RISK' ? 'warning' : 'danger'}>{titleCase(h.health)} {h.count}</Badge>)}</div>
          <h4 className="mt-4 text-ui font-semibold">Overdue milestones</h4>
          {progress.data?.data.overdueMilestones.length ? <ul className="mt-1 text-ui">{progress.data.data.overdueMilestones.map((m) => <li key={m.id}>{m.ideaReference} · {m.title} (due {fmtDate(m.dueDate)})</li>)}</ul> : <p className="text-small text-ink-muted">None.</p>}
        </Panel>
        <ChartPanel title="Impact: planned and realised" demo={demo} summary="Baseline, planned and realised value for each measured impact metric. Planned values are targets, not results."
          table={{ headers: ['Metric', 'Baseline', 'Planned', 'Realised', 'Attainment'], rows: (impact.data?.data.metrics ?? []).map((m) => [`${m.ideaReference} ${m.name} (${m.unit})`, m.baselineValue, m.plannedValue, m.realisedValue, fmtPct(m.attainmentPct)]) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={measured.map((m) => ({ name: `${m.ideaReference}: ${m.name.slice(0, 18)}`, Baseline: m.baselineValue, Planned: m.plannedValue, Realised: m.realisedValue }))} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barGap={2}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="name" {...AXIS} interval={0} tick={{ ...AXIS.tick, fontSize: 10 }} />
              <YAxis {...AXIS} />
              <Tooltip cursor={{ fill: '#F3F5F7' }} {...tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Baseline" fill="#DCE1E7" stroke="#7D8796" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Planned" fill="#FFFFFF" stroke="#5B6675" strokeDasharray="4 2" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Realised" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartPanel>
      </div>
      {impact.data && (
        <Panel title="Impact by metric type" className="mt-5">
          <table className="w-full text-ui">
            <thead><tr className="text-left text-small text-ink-muted"><th className="py-1">Type</th><th>Unit</th><th className="text-right">Metrics</th><th className="text-right">Measured</th><th className="text-right">Average attainment</th><th className="text-right">Overdue, no measurement</th></tr></thead>
            <tbody>{impact.data.data.byType.map((r) => <tr key={r.metricType + r.unit} className="border-t border-line"><td className="py-1.5">{titleCase(r.metricType)}</td><td>{r.unit}</td><td className="text-right tnum">{r.metrics}</td><td className="text-right tnum">{r.measured}</td><td className="text-right tnum">{fmtPct(r.averageAttainmentPct)}</td><td className="text-right tnum">{r.overdueWithoutMeasurement}</td></tr>)}</tbody>
          </table>
          <p className="mt-2 text-small text-ink-muted">{impact.data.data.note} Planned values are never added up as impact achieved.</p>
        </Panel>
      )}
    </>
  );
}
