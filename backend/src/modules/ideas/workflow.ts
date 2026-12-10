/**
 * Idea state machine (system-workflow.md §1–2, T1–T17). The only source of truth for which
 * status changes are allowed and who may perform them. Services call `assertTransition`.
 */
export type IdeaStatus =
  | 'DRAFT' | 'SUBMITTED' | 'AI_EVALUATED' | 'UNDER_REVIEW' | 'NEEDS_REVISION' | 'COMMITTEE_REVIEW'
  | 'APPROVED' | 'REJECTED' | 'PARKED' | 'IN_IMPLEMENTATION' | 'COMPLETED' | 'MERGED' | 'WITHDRAWN';

export type Actor = 'OWNER' | 'SYSTEM' | 'COMMITTEE' | 'MERGER' | 'IMPLEMENTATION';

export interface Transition {
  id: string;
  from: IdeaStatus[];
  to: IdeaStatus;
  actor: Actor;
  reasonRequired?: boolean;
}

export const TRANSITIONS: Transition[] = [
  { id: 'T1', from: ['DRAFT'], to: 'SUBMITTED', actor: 'OWNER' },
  { id: 'T2', from: ['SUBMITTED'], to: 'AI_EVALUATED', actor: 'SYSTEM' },
  { id: 'T3', from: ['AI_EVALUATED'], to: 'SUBMITTED', actor: 'OWNER' },
  { id: 'T4', from: ['AI_EVALUATED'], to: 'UNDER_REVIEW', actor: 'OWNER' },
  { id: 'T5', from: ['UNDER_REVIEW'], to: 'NEEDS_REVISION', actor: 'SYSTEM' },
  { id: 'T6', from: ['UNDER_REVIEW'], to: 'COMMITTEE_REVIEW', actor: 'SYSTEM' },
  { id: 'T7', from: ['NEEDS_REVISION'], to: 'SUBMITTED', actor: 'OWNER' },
  { id: 'T8', from: ['COMMITTEE_REVIEW'], to: 'APPROVED', actor: 'COMMITTEE', reasonRequired: true },
  { id: 'T9', from: ['COMMITTEE_REVIEW'], to: 'REJECTED', actor: 'COMMITTEE', reasonRequired: true },
  { id: 'T10', from: ['COMMITTEE_REVIEW'], to: 'PARKED', actor: 'COMMITTEE', reasonRequired: true },
  { id: 'T11', from: ['COMMITTEE_REVIEW'], to: 'NEEDS_REVISION', actor: 'COMMITTEE', reasonRequired: true },
  { id: 'T12', from: ['PARKED'], to: 'COMMITTEE_REVIEW', actor: 'COMMITTEE' },
  { id: 'T13', from: ['APPROVED'], to: 'IN_IMPLEMENTATION', actor: 'IMPLEMENTATION' },
  { id: 'T14', from: ['IN_IMPLEMENTATION'], to: 'COMPLETED', actor: 'IMPLEMENTATION' },
  { id: 'T15', from: ['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW', 'PARKED'], to: 'MERGED', actor: 'MERGER', reasonRequired: true },
  { id: 'T16', from: ['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION'], to: 'WITHDRAWN', actor: 'OWNER', reasonRequired: true },
  { id: 'T17', from: ['IN_IMPLEMENTATION'], to: 'APPROVED', actor: 'IMPLEMENTATION', reasonRequired: true },
];

export function findTransition(from: IdeaStatus, to: IdeaStatus, actor: Actor): Transition | undefined {
  return TRANSITIONS.find((t) => t.to === to && t.actor === actor && t.from.includes(from));
}

export const EDITABLE_STATUSES: IdeaStatus[] = ['DRAFT', 'AI_EVALUATED', 'NEEDS_REVISION'];
export const PRE_DECISION_STATUSES: IdeaStatus[] = ['AI_EVALUATED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'COMMITTEE_REVIEW'];
export const DECIDED_STATUSES: IdeaStatus[] = ['APPROVED', 'REJECTED', 'PARKED', 'IN_IMPLEMENTATION', 'COMPLETED'];
