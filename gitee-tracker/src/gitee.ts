import type {
  TrackerProviderComment,
  TrackerProviderContainer,
  TrackerProviderItem,
  TrackerProviderItemState,
  TrackerProviderItemSummary,
  TrackerProviderPriority,
  TrackerProviderStateCategory,
  TrackerProviderWorkflowState,
} from '@openchamber/sdk';
// Matches the reference SDK tracker item field limit (TRACKER_PROVIDER_FIELDS_MAX = 20).
type TrackerProviderField = { id: string; label: string; value: string };
const TRACKER_PROVIDER_FIELDS_MAX = 20;

// ---------------------------------------------------------------------------
// Gitee API v5 wire shapes (https://gitee.com/api/v5/swagger_doc.json).
// Fields marked TODO-verify are not documented in the swagger Issue schema
// (issue_type / issue_state plain strings) but are read defensively.

export type GiteeUser = {
  id: number;
  login: string;
  name?: string | null;
  avatar_url?: string | null;
  html_url?: string | null;
};

export type GiteeLabel = { id: number; name: string; color?: string | null };

export type GiteeRepoRef = {
  id?: number;
  namespace?: { path?: string | null } | null;
  path?: string | null;
  name?: string | null;
  full_name?: string | null;
  human_name?: string | null;
  html_url?: string | null;
};

export type GiteeIssue = {
  id: number;
  number: string;
  state: string;
  title: string;
  body?: string | null;
  user?: GiteeUser | null;
  assignee?: GiteeUser | null;
  collaborators?: GiteeUser[] | null;
  labels?: GiteeLabel[] | null;
  created_at?: string;
  updated_at?: string;
  plan_started_at?: string | null;
  deadline?: string | null;
  finished_at?: string | null;
  scheduled_time?: number | null;
  comments?: number | null;
  priority?: number | null;
  parent_id?: number | null;
  depth?: number | null;
  branch?: string | null;
  issue_type?: string | null;
  issue_type_detail?: { id?: number; title?: string; ident?: string } | null;
  issue_state?: string | null;
  issue_state_detail?: { id?: number; title?: string; color?: string } | null;
  html_url?: string | null;
  repository?: GiteeRepoRef | null;
  security_hole?: boolean | null;
  milestone?: unknown;
  program?: unknown;
};

export type GiteeNote = {
  id: number;
  body: string;
  user?: GiteeUser | null;
  created_at?: string | null;
};

export type GiteeProject = {
  id: number;
  name: string;
  path: string;
  full_name: string;
  human_name?: string | null;
  html_url?: string | null;
  namespace?: { path?: string | null } | null;
  private?: boolean;
  description?: string | null;
};

export type GiteeEnterprise = {
  id: number;
  name?: string | null;
  path?: string | null;
  login?: string | null;
  url?: string | null;
  avatar_url?: string | null;
  html_url?: string | null;
};

// ---------------------------------------------------------------------------
// Neutral mappings.

/** Gitee priority ints: 0 不指定, 1 不重要, 2 次要, 3 主要, 4 严重. */
export const PRIORITY_BY_GITEE: readonly TrackerProviderPriority[] = ['none', 'low', 'medium', 'high', 'urgent'];

export const GITEE_PRIORITY_BY_NEUTRAL: Record<Exclude<TrackerProviderPriority, 'none'>, number> = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
};

export const PRIORITY_LABELS: readonly string[] = ['不指定', '不重要', '次要', '主要', '严重'];

export const STATE_CATEGORY: Record<string, TrackerProviderStateCategory> = {
  open: 'todo',
  progressing: 'in-progress',
  closed: 'done',
  rejected: 'canceled',
};

export const STATE_NAME: Record<string, string> = {
  open: '待办的',
  progressing: '进行中',
  closed: '已完成',
  rejected: '已拒绝',
};

/** Neutral state filter id -> Gitee `state` query values (merged as streams). */
export const STATE_STREAMS: Record<string, readonly string[]> = {
  open: ['open', 'progressing'],
  all: ['all'],
  todo: ['open'],
  'in-progress': ['progressing'],
  done: ['closed'],
  canceled: ['rejected'],
};

/** The four workflow states items.updateState accepts (states.list answers these). */
export const WORKFLOW_STATES: readonly TrackerProviderWorkflowState[] = [
  { id: 'open', name: '待办的', category: 'todo', position: 0 },
  { id: 'progressing', name: '进行中', category: 'in-progress', position: 1 },
  { id: 'closed', name: '已完成', category: 'done', position: 2 },
  { id: 'rejected', name: '已拒绝', category: 'canceled', position: 3 },
];

export const isWorkflowStateId = (value: string): boolean =>
  WORKFLOW_STATES.some((state) => state.id === value);

// ---------------------------------------------------------------------------
// Opaque cursor codec (Gitee paginates by page; OpenChamber expects a cursor).

export type ListCursor = { v: 1; ci: number; si: number; pg: number; skip: number };

export const encodeCursor = (value: ListCursor): string =>
  Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

export const decodeCursor = (cursor: string): ListCursor | null => {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Partial<ListCursor>;
    if (parsed.v !== 1) return null;
    if (typeof parsed.ci !== 'number' || typeof parsed.si !== 'number' || typeof parsed.pg !== 'number') return null;
    return { v: 1, ci: parsed.ci, si: parsed.si, pg: parsed.pg, skip: typeof parsed.skip === 'number' ? parsed.skip : 0 };
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------
// Issue -> neutral shapes.

const instanceUrl = (instance: string, path: string): string =>
  `${instance.replace(/\/+$/, '')}${path}`;

const issueUrl = (raw: GiteeIssue, instance: string): string =>
  raw.html_url && /^https?:\/\//.test(raw.html_url) ? raw.html_url : instanceUrl(instance, `/issues/${encodeURIComponent(raw.number)}`);

const toPerson = (user: GiteeUser | null | undefined) =>
  user ? { name: user.name || user.login || null, avatarUrl: user.avatar_url ?? null } : null;

export const toIssueState = (raw: GiteeIssue): TrackerProviderItemState | null => {
  const state = typeof raw.state === 'string' ? raw.state : '';
  if (!state) return null;
  const name = (raw.issue_state ?? '').trim() || (raw.issue_state_detail?.title ?? '').trim() || STATE_NAME[state] || state;
  return { id: state, name, category: STATE_CATEGORY[state] ?? null };
};

export const toIssueSummary = (raw: GiteeIssue, instance: string, container: TrackerProviderContainer | null): TrackerProviderItemSummary => {
  const fields: TrackerProviderField[] = [];
  const type = (raw.issue_type ?? '').trim() || (raw.issue_type_detail?.title ?? '').trim();
  if (type) fields.push({ id: 'type', label: 'Type', value: type.slice(0, 1024) });
  if (raw.priority != null) {
    fields.push({ id: 'priority', label: 'Priority', value: PRIORITY_LABELS[raw.priority] ?? String(raw.priority) });
  }
  if (raw.deadline) fields.push({ id: 'deadline', label: 'Deadline', value: raw.deadline.slice(0, 1024) });
  if (raw.plan_started_at) fields.push({ id: 'plan-start', label: 'Plan start', value: raw.plan_started_at.slice(0, 1024) });
  if (raw.scheduled_time != null) {
    // 预计工期 (estimated duration); Gitee presents it in days. TODO-verify the unit.
    fields.push({ id: 'scheduled', label: 'Estimated', value: `${raw.scheduled_time} days`.slice(0, 1024) });
  }
  return {
    id: raw.number,
    identifier: raw.number.toUpperCase(),
    title: raw.title,
    url: issueUrl(raw, instance),
    state: toIssueState(raw),
    priority: raw.priority != null ? PRIORITY_BY_GITEE[raw.priority] ?? 'none' : 'none',
    labels: (raw.labels ?? []).map((label) => ({ id: String(label.id), name: label.name, color: label.color ?? null })),
    ...(fields.length > 0 ? { fields: fields.slice(0, TRACKER_PROVIDER_FIELDS_MAX) } : {}),
    assignee: toPerson(raw.assignee),
    ...(container ? { container } : {}),
    ...(typeof raw.updated_at === 'string' ? { updatedAt: raw.updated_at } : {}),
  };
};

export const toNote = (raw: GiteeNote): TrackerProviderComment => ({
  id: String(raw.id),
  body: raw.body,
  createdAt: raw.created_at ?? null,
  author: toPerson(raw.user),
});

export type FullItem = {
  comments: GiteeNote[];
  children: GiteeIssue[];
  childrenMore: boolean;
  parent: GiteeIssue | null;
};

export const toIssueItem = (raw: GiteeIssue, instance: string, container: TrackerProviderContainer | null, full: FullItem): TrackerProviderItem => ({
  ...toIssueSummary(raw, instance, container),
  description: raw.body ?? null,
  comments: full.comments.map(toNote),
  ...(full.children.length > 0
    ? { children: full.children.map((child) => toIssueSummary(child, instance, container)), childrenMore: full.childrenMore }
    : {}),
  ...(full.parent ? { parent: toIssueSummary(full.parent, instance, container) } : {}),
});

export const toLiveSummary = (raw: GiteeIssue): { identifier: string; title: string; state: { name: string; category: TrackerProviderStateCategory } } => {
  const state = toIssueState(raw);
  return {
    identifier: raw.number.toUpperCase(),
    title: raw.title,
    state: { name: state?.name ?? raw.state, category: (state?.category ?? 'todo') as TrackerProviderStateCategory },
  };
};
