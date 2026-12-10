import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { AiMark } from '@/components/ui/ai';
import { Badge, ErrorState, LoadingBlock, PageHeader, Panel } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { api } from '@/lib/api';

interface Side { id: string; referenceCode: string; title: string; description: string; problemStatement: string | null; proposedSolution: string | null; expectedImpact: string | null; targetUsers: string | null; status: string; department: string; submitter: string; evaluation: { overallScore: number | null; reportStatus: string; summary: string } | null }
interface Compare { a: Side; b: Side; similarity: { similarity: number; relationship: string; overlapSummary?: string; sharedConcepts?: string[] } | null }

const FIELDS: [keyof Side, string][] = [['description', 'Description'], ['expectedImpact', 'Expected impact'], ['problemStatement', 'Problem'], ['proposedSolution', 'Solution'], ['targetUsers', 'Who benefits']];

export function ComparePage() {
  const [p] = useSearchParams();
  const q = useQuery({ queryKey: ['compare', p.get('a'), p.get('b')], queryFn: () => api.get<Compare>('/ideas/compare', { a: p.get('a'), b: p.get('b') }), enabled: !!p.get('a') && !!p.get('b') });
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const { a, b, similarity } = q.data!;
  return (
    <>
      <PageHeader title="Compare ideas" subtitle="Side by side, aligned by field." />
      {similarity && (
        <Panel variant="ai" className="mb-4" title={<span className="font-semibold">{Math.round(similarity.similarity * 100)}% similar · {similarity.relationship === 'POTENTIAL_DUPLICATE' ? 'potential duplicate' : 'related'}</span>} actions={<AiMark />}>
          {similarity.overlapSummary && <p className="text-body">{similarity.overlapSummary}</p>}
          {!!similarity.sharedConcepts?.length && <div className="mt-2 flex flex-wrap gap-1">{similarity.sharedConcepts.map((c) => <Badge key={c} tone="ai">{c}</Badge>)}</div>}
        </Panel>
      )}
      <div className="overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full table-fixed text-ui">
          <thead><tr>{[a, b].map((s) => <th key={s.id} className="border-b border-line p-3 text-left align-top"><Link to={`/ideas/${s.id}`} className="hover:text-pine"><span className="block text-small text-ink-muted tnum">{s.referenceCode} · {s.department} · {s.submitter}</span><span className="text-h3 font-semibold">{s.title}</span></Link><div className="mt-1"><StatusBadge status={s.status as IdeaStatus} /></div></th>)}</tr></thead>
          <tbody>
            {FIELDS.filter(([k]) => a[k] || b[k]).map(([k, label]) => (
              <tr key={k} className="border-b border-line align-top">{[a, b].map((s) => <td key={s.id} className={`p-3 ${a[k] !== b[k] ? 'bg-canvas/60' : ''}`}><p className="text-small font-semibold text-ink-muted">{label}</p><p className="mt-1 whitespace-pre-line text-body">{(s[k] as string) || '—'}</p></td>)}</tr>
            ))}
            <tr className="align-top">{[a, b].map((s) => <td key={s.id} className="p-3"><p className="text-small font-semibold text-ink-muted">AI evaluation</p>{s.evaluation ? <p className="mt-1 text-ui"><span className="font-semibold tnum">{s.evaluation.overallScore === null ? '—' : Math.round(s.evaluation.overallScore)}</span>{s.evaluation.reportStatus === 'HEURISTIC' ? ' (heuristic estimate)' : ''} · {s.evaluation.summary}</p> : <p className="mt-1 text-ui text-ink-muted">Not evaluated</p>}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
