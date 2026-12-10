import type { IdeaStatus } from '@/components/ui/status';

export interface IdeaListItem {
  id: string; referenceCode: string; title: string; status: IdeaStatus; source: string; latestOverallScore: number | null; needsClarification: boolean;
  submittedAt: string | null; updatedAt: string; revisionCount: number; department: { id: string; code: string; name: string }; submitter: { id: string; fullName: string };
  reportStatus: string | null; categories: { code: string; name: string; primary: boolean }[];
}

export interface IdeaDetail extends Omit<IdeaListItem, 'categories' | 'reportStatus'> {
  description: string; problemStatement: string | null; proposedSolution: string | null; expectedImpact: string | null; targetUsers: string | null; estimatedEffort: string | null;
  currentVersion: number; rowVersion: number; categoryHints: string[]; decidedAt: string | null; createdAt: string; mergedIntoId: string | null; tags: string[];
  currentEvaluation: { id: string; overallScore: number | null; scoreLow: number | null; scoreHigh: number | null; confidence: string; reportStatus: string; clarityStatus: string; method: string; createdAt: string } | null;
  categories: { id: string; code: string; name: string; primary: boolean; confidence: number | null; source: string; rationale: string }[];
  counts: { openSimilarities: number; proposedSuggestions: number; comments: number; links: number };
  reviewers: { id: string; stage: string; status: string; dueAt: string; versionNumber: number; reviewer: { id: string; fullName: string } }[];
  project: { id: string; status: string; health: string; progressPct: number; owner: { id: string; fullName: string } } | null;
  aiJob: { id: string; status: string; steps: { step: string; status: string }[]; createdAt: string; finishedAt: string | null } | null;
  allowedActions: string[];
}

export interface HistoryRow { id: string; fromStatus: IdeaStatus | null; toStatus: IdeaStatus; reason: string | null; metadata: Record<string, unknown>; createdAt: string; changedBy: { id: string; fullName: string } | null }
