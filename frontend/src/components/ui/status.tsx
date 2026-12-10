import { clsx } from 'clsx';
import { daysBetween } from '@/lib/format';

export type IdeaStatus = 'DRAFT' | 'SUBMITTED' | 'AI_EVALUATED' | 'UNDER_REVIEW' | 'NEEDS_REVISION' | 'COMMITTEE_REVIEW' | 'APPROVED' | 'REJECTED' | 'PARKED' | 'IN_IMPLEMENTATION' | 'COMPLETED' | 'MERGED' | 'WITHDRAWN';

/** design-system §2.3: glyph + label + tint, so colour never carries the meaning alone. */
export const STATUS: Record<IdeaStatus, { label: string; glyph: string; fg: string; bg: string; meaning: string }> = {
  DRAFT: { label: 'Draft', glyph: '○', fg: '#5B6675', bg: '#EEF1F4', meaning: 'Only the author can see it.' },
  SUBMITTED: { label: 'Submitted', glyph: '◔', fg: '#2F6599', bg: '#E3ECF6', meaning: 'The AI specialists are evaluating it.' },
  AI_EVALUATED: { label: 'AI evaluated', glyph: '◑', fg: '#7A5300', bg: '#FDF4DC', meaning: 'Evaluation ready; the owner can refine it or send it to review.' },
  UNDER_REVIEW: { label: 'Under review', glyph: '◕', fg: '#5A3F9E', bg: '#EEE8F8', meaning: 'Assigned reviewers are assessing it.' },
  NEEDS_REVISION: { label: 'Needs revision', glyph: '↺', fg: '#9A4A0C', bg: '#FBEBDD', meaning: 'The owner was asked for specific changes.' },
  COMMITTEE_REVIEW: { label: 'Committee review', glyph: '◉', fg: '#3F4C8A', bg: '#E6E9F5', meaning: 'Waiting for the innovation committee to decide.' },
  APPROVED: { label: 'Approved', glyph: '✓', fg: '#276B43', bg: '#E6F2EA', meaning: 'Approved; waiting for an implementation project.' },
  REJECTED: { label: 'Rejected', glyph: '✕', fg: '#B3261E', bg: '#F9E3E1', meaning: 'The committee decided not to pursue it.' },
  PARKED: { label: 'Parked', glyph: '‖', fg: '#5B6675', bg: '#EEF1F4', meaning: 'On hold until its revisit date.' },
  IN_IMPLEMENTATION: { label: 'In implementation', glyph: '▶', fg: '#155E52', bg: '#E3F0ED', meaning: 'Being delivered by its project owner.' },
  COMPLETED: { label: 'Completed', glyph: '★', fg: '#1F5C3A', bg: '#DDEFE3', meaning: 'Delivered; impact is being measured.' },
  MERGED: { label: 'Merged', glyph: '⇢', fg: '#5B6675', bg: '#EEF1F4', meaning: 'Combined into another idea.' },
  WITHDRAWN: { label: 'Withdrawn', glyph: '–', fg: '#5B6675', bg: '#EEF1F4', meaning: 'Withdrawn by its author.' },
};

export function StatusBadge({ status }: { status: IdeaStatus }) {
  const s = STATUS[status] ?? STATUS.DRAFT;
  return (
    <span title={s.meaning} className="inline-flex items-center gap-1 whitespace-nowrap rounded-control px-2 py-0.5 text-micro font-medium" style={{ color: s.fg, background: s.bg }}>
      <span aria-hidden>{s.glyph}</span>{s.label}
    </span>
  );
}

interface HistoryRow { toStatus: IdeaStatus; createdAt: string }

const STAGES = [
  { key: 'DRAFT', label: 'Draft' },
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'AI_EVALUATED', label: 'AI evaluated' },
  { key: 'UNDER_REVIEW', label: 'Under review' },
  { key: 'COMMITTEE_REVIEW', label: 'Committee' },
  { key: 'APPROVED', label: 'Decision' },
  { key: 'IN_IMPLEMENTATION', label: 'Implementation' },
  { key: 'COMPLETED', label: 'Completed' },
] as const;

const STAGE_OF: Record<IdeaStatus, number> = {
  DRAFT: 0, SUBMITTED: 1, AI_EVALUATED: 2, UNDER_REVIEW: 3, NEEDS_REVISION: 3, COMMITTEE_REVIEW: 4, APPROVED: 5, REJECTED: 5, PARKED: 5,
  IN_IMPLEMENTATION: 6, COMPLETED: 7, MERGED: 2, WITHDRAWN: 2,
};
const TERMINAL: Partial<Record<IdeaStatus, string>> = { REJECTED: 'Rejected', PARKED: 'Parked', MERGED: 'Merged', WITHDRAWN: 'Withdrawn' };

/** The Loop rail (design-system §7.1): the idea's journey as the spine of every idea page. */
export function LoopRail({ status, history, revisionCount, slaDays }: { status: IdeaStatus; history: HistoryRow[]; revisionCount: number; slaDays?: number }) {
  const current = STAGE_OF[status];
  const terminal = TERMINAL[status];
  const since = [...history].reverse().find((h) => h.toStatus === status)?.createdAt;
  const age = since ? daysBetween(since) : null;
  const ageText = age === null ? '' : status === 'UNDER_REVIEW' && slaDays ? `day ${age + 1} of ${slaDays}` : age === 0 ? 'today' : `${age} d`;
  const label = status === 'NEEDS_REVISION' ? 'Needs revision' : terminal ?? (status === 'APPROVED' ? 'Approved' : STAGES[current]!.label);
  const sentence = `Idea journey: ${STAGES.slice(0, current).map((s) => s.label).join(', ')}${current ? ', ' : ''}now ${label}${revisionCount ? `, revised ${revisionCount} times` : ''}.`;
  return (
    <div aria-label={sentence} role="img" className="relative">
      {revisionCount > 0 && (
        <div className="absolute left-[calc(37.5%-12px)] top-[-14px] flex items-center gap-1 text-micro text-warning" aria-hidden>
          <svg width="80" height="14" viewBox="0 0 80 14" className="overflow-visible"><path d="M76 13 C 70 0, 10 0, 4 13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 2" /><path d="M1 9 L4 13 L8 10" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          Revised {revisionCount}×
        </div>
      )}
      <ol className="hidden grid-cols-8 md:grid">
        {STAGES.map((s, i) => {
          const done = i < current || (i === current && status === 'COMPLETED');
          const isCurrent = i === current && status !== 'COMPLETED';
          const cut = terminal && i > current;
          return (
            <li key={s.key} className="relative flex flex-col items-start">
              <div className="flex w-full items-center">
                <span className={clsx('relative z-10 flex shrink-0 items-center justify-center rounded-full border-2',
                  isCurrent ? 'h-[14px] w-[14px] border-pine bg-pine ring-4 ring-pine-tint' : done ? 'h-3 w-3 border-pine bg-pine' : 'h-3 w-3 border-line-strong bg-surface',
                  cut && 'opacity-30')} />
                {i < STAGES.length - 1 && <span className={clsx('h-0.5 flex-1', i < current ? 'bg-pine' : 'bg-line', cut && 'opacity-30')} />}
              </div>
              <span className={clsx('mt-1.5 pr-2 text-small', isCurrent ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-ink-muted', cut && 'opacity-40')}>
                {isCurrent ? label : s.label}
              </span>
              {isCurrent && ageText && <span className="text-micro text-ink-muted tnum">{ageText}</span>}
              {isCurrent && terminal && <span className="text-micro font-medium" style={{ color: STATUS[status].fg }}>{STATUS[status].glyph} journey ends here</span>}
            </li>
          );
        })}
      </ol>
      <ol className="flex flex-col gap-1 md:hidden">
        {STAGES.slice(0, current + 1).map((s, i) => (
          <li key={s.key} className="flex items-center gap-2 text-small"><span className={clsx('h-2.5 w-2.5 rounded-full', i === current ? 'bg-pine ring-4 ring-pine-tint' : 'bg-pine')} />{i === current ? `${label}${ageText ? ` · ${ageText}` : ''}` : s.label}</li>
        ))}
      </ol>
    </div>
  );
}
