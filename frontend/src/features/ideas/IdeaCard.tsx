import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/primitives';
import { StatusBadge, type IdeaStatus } from '@/components/ui/status';
import { relative } from '@/lib/format';

export function IdeaCard({ idea, nextStep }: { idea: { id: string; referenceCode: string; title: string; status: string; latestOverallScore: number | null; updatedAt: string; reportStatus?: string | null; needsClarification?: boolean }; nextStep?: string }) {
  return (
    <Link to={`/ideas/${idea.id}`} className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-3 hover:border-pine">
      <div className="flex items-center justify-between gap-2"><span className="text-small text-ink-muted tnum">{idea.referenceCode}</span><StatusBadge status={idea.status as IdeaStatus} /></div>
      <p className="font-medium leading-snug">{idea.title}</p>
      <div className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
        {idea.latestOverallScore !== null && <Badge tone="ai" title={idea.reportStatus === 'HEURISTIC' ? 'Heuristic estimate' : 'AI score (advisory)'}>AI {Math.round(Number(idea.latestOverallScore))}{idea.reportStatus === 'HEURISTIC' ? ' est.' : ''}</Badge>}
        {idea.needsClarification && <Badge tone="warning">Needs details</Badge>}
        <span>Updated {relative(idea.updatedAt)}</span>
      </div>
      {nextStep && <p className="text-small text-pine">{nextStep}</p>}
    </Link>
  );
}

export const NEXT_STEP: Partial<Record<IdeaStatus, string>> = {
  DRAFT: 'Finish and submit it',
  SUBMITTED: 'AI specialists are evaluating it',
  AI_EVALUATED: 'Review the evaluation, then send it to review',
  UNDER_REVIEW: 'Waiting for reviewers',
  NEEDS_REVISION: 'Revise it with the requested changes',
  COMMITTEE_REVIEW: 'Waiting for the committee',
  APPROVED: 'Waiting for an implementation project',
  IN_IMPLEMENTATION: 'Being delivered',
};
