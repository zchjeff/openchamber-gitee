import http from 'node:http';

import {
  TRACKER_PROVIDER_ERROR_MESSAGE_MAX,
  TRACKER_PROVIDER_LIST_MAX,
  TRACKER_PROVIDER_PATH,
  TrackerOutboundError,
  createServiceHost,
  createTrackerOutbound,
  readTrackerProviderRequest,
  type SourceControlJsonObject,
  type TrackerProviderDataByMethod,
  type TrackerProviderError,
  type TrackerProviderInputs,
  type TrackerProviderMethod,
  type TrackerProviderResult,
} from '@openchamber/sdk';

import { CallError, giteeApi, type GiteeCall } from '../src/api';
import type { TrackerAdapter } from '../src/adapter';
import { EnterpriseAdapter, enterpriseContainerId, fetchEnterprise } from '../src/enterprise-adapter';
import {
  GITEE_PRIORITY_BY_NEUTRAL,
  STATE_STREAMS,
  WORKFLOW_STATES,
  decodeCursor,
  encodeCursor,
  isWorkflowStateId,
  toIssueItem,
  toIssueSummary,
  toLiveSummary,
  type GiteeEnterprise,
  type GiteeIssue,
  type GiteeProject,
  type GiteeUser,
} from '../src/gitee';
import { RepoAdapter, fetchRepoProject, repoContainerId } from '../src/repo-adapter';
import { MAX_ENTERPRISES, normalizeRepos, parseInstance, parseTrackerSettings, repoRefOf, type TrackerSettings } from '../src/settings';
import { clearWorkflowConfig, readWorkflowConfig, writeWorkflowConfig, type WorkflowWizardConfig } from '../src/workflow-config';

// Budgets: Gitee paginates by page; each provider call fetches at most this
// many Gitee pages before answering with a cursor.
const LIST_PAGE_BUDGET = 24;
const SCAN_PAGE_BUDGET = 4;
const LIVE_SUMMARY_PAGE_BUDGET = 8;
const FALLBACK_REPOS_LIMIT = 20;
const GITEE_PER_PAGE = 50;
const WORKFLOW_PAGE_BUDGET = 2;
const WORKFLOW_ITEMS_MAX = 40;
const WORKFLOW_COMMENT_MAX = 60_000;
const WORKFLOW_CHILDREN_MAX = 20;
const WORKFLOW_CHILD_TITLE_MAX = 200;
const WORKFLOW_CHILD_BODY_MAX = 20_000;

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? '';
if (!port || !serviceToken) {
  console.error('OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required');
  process.exit(1);
}

const outbound = createTrackerOutbound({ env: process.env });
const host = createServiceHost({ env: process.env });

// One provider call: the instance origin, a request function bound to the
// call's handle, and the connected account (null while probing).
type ProviderCall = {
  instance: string;
  account: { id: string; login: string | null } | null;
  request: (options: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    query?: Record<string, string>;
    headers?: Record<string, string>;
    body?: string;
  }) => Promise<{ status: number; headers: Record<string, string>; body: string }>;
};

type Handlers = {
  [M in TrackerProviderMethod]: (call: ProviderCall, input: TrackerProviderInputs[M]) => Promise<TrackerProviderDataByMethod[M]>;
};

const readTrackerSettings = (): Promise<TrackerSettings> =>
  host.readSettings().then(parseTrackerSettings).catch(() => parseTrackerSettings({}));

/** The enterprises the token belongs to (fallback when no settings are stored). */
const accountEnterprises = async (gitee: { instance: string; request: ProviderCall['request'] }): Promise<{ path: string; name: string }[]> => {
  // TODO-verify against production: the swagger lists EnterpriseBasic { id, path, name };
  // `admin` defaults to true (only enterprises the user manages) when omitted.
  const enterprises = await giteeApi<GiteeEnterprise[]>(gitee, 'GET', '/api/v5/user/enterprises', {
    query: { page: '1', per_page: String(FALLBACK_REPOS_LIMIT) },
  }).catch(() => [] as GiteeEnterprise[]);
  const seen = new Set<string>();
  const found: { path: string; name: string }[] = [];
  for (const enterprise of enterprises ?? []) {
    const path = (enterprise.path ?? enterprise.login ?? '').trim();
    if (!path || seen.has(path.toLowerCase())) continue;
    seen.add(path.toLowerCase());
    found.push({ path, name: (enterprise.name ?? '').trim() || path });
    if (found.length >= MAX_ENTERPRISES) break;
  }
  return found;
};

type AdapterScope = { repos: string[]; enterprises: string[] };

/**
 * The containers this account serves, in a fixed order: repositories, then enterprises.
 * Tracker provider calls pass no scope and keep using the Settings card. Workflow
 * routes pass the effective (wizard-first) scope explicitly.
 */
const loadAdapters = async (call: ProviderCall, scope?: AdapterScope): Promise<TrackerAdapter[]> => {
  const gitee = { instance: call.instance, request: call.request };
  const settings = scope ?? await readTrackerSettings();
  const adapters: TrackerAdapter[] = [];
  if (settings.repos.length > 0) {
    for (const full of settings.repos) {
      const [owner, ...rest] = full.split('/');
      adapters.push(new RepoAdapter(gitee, owner, rest.join('/'), full));
    }
  } else {
    // No repositories configured: serve the first page of the token's own repos.
    const repos = await giteeApi<GiteeProject[]>(gitee, 'GET', '/api/v5/user/repos', {
      query: { page: '1', per_page: String(FALLBACK_REPOS_LIMIT) },
    }).catch(() => [] as GiteeProject[]);
    for (const project of repos ?? []) {
      const ref = repoRefOf(project);
      if (ref) adapters.push(new RepoAdapter(gitee, ref.owner, ref.repo, project.full_name));
    }
  }
  const enterprisePaths = settings.enterprises.length > 0
    ? settings.enterprises
    : (await accountEnterprises(gitee)).map((enterprise) => enterprise.path);
  for (const enterprise of enterprisePaths) {
    adapters.push(new EnterpriseAdapter(gitee, enterprise, enterprise));
  }
  return adapters;
};

/** Find an issue by id or identifier (OpenChamber upper-cases identifiers; Gitee numbers are case-sensitive). */
const resolveIssue = async (adapters: TrackerAdapter[], id: string): Promise<{ adapter: TrackerAdapter; issue: GiteeIssue } | null> => {
  const variants = [...new Set([id, id.toUpperCase(), id.toLowerCase()])];
  for (const adapter of adapters) {
    for (const variant of variants) {
      const issue = await adapter.getIssue(variant);
      if (issue) return { adapter, issue };
    }
  }
  return null;
};

const giteePriorityOf = (priority: TrackerProviderInputs['items.list']['priority']): number | null => {
  if (priority === 'all') return null;
  if (priority === 'none') return 0;
  return GITEE_PRIORITY_BY_NEUTRAL[priority] ?? null;
};

/** Scan a container's issues for matches (children, parents, live summaries). */
const scanIssues = async (
  adapter: TrackerAdapter,
  budget: number,
  accept: (issue: GiteeIssue) => boolean,
  stopAfter: number,
): Promise<{ found: GiteeIssue[]; more: boolean }> => {
  const found: GiteeIssue[] = [];
  let page = 1;
  let exhausted = false;
  while (!exhausted && page <= budget && found.length < stopAfter) {
    const issues = await adapter.listIssues({ state: 'all', page, perPage: GITEE_PER_PAGE });
    if (issues.length < GITEE_PER_PAGE) exhausted = true;
    for (const issue of issues) {
      if (accept(issue)) {
        found.push(issue);
        if (found.length >= stopAfter) break;
      }
    }
    if (!exhausted) page += 1;
  }
  return { found, more: !exhausted };
};


// ---------------------------------------------------------------------------
// Workflow panel routes (/workflow/items, /workflow/comment).
// The panel talks to these through host.serviceRequest; the service reads the
// token from the integration settings and reuses the same Gitee adapters as
// the tracker provider. No token configured means a friendly example mode.

type WorkflowType = 'requirement' | 'task' | 'bug';

const WORKFLOW_TYPES: readonly WorkflowType[] = ['requirement', 'task', 'bug'];
const isWorkflowType = (value: string): value is WorkflowType => (WORKFLOW_TYPES as readonly string[]).includes(value);

const NOT_CONFIGURED_HINT =
  '在面板里点「配置」粘贴 Gitee 私人令牌（需要 issues、notes、projects、user_info 权限）；也可在 Settings → Integrations → Gitee 的 "Workflow panel Gitee access token" 中配置。';

type WorkflowReady =
  | { configured: false; message: string; hint: string }
  | { configured: true; call: GiteeCall; token: string; source: 'wizard' | 'settings'; repos: string[]; enterprises: string[] };

type EffectiveWorkflowConfig = {
  source: 'wizard' | 'settings' | 'none';
  token: string;
  instance: string;
  repos: string[];
  enterprises: string[];
  autoRepos: boolean;
  wizard: WorkflowWizardConfig | null;
};

const readWizardConfig = (): Promise<WorkflowWizardConfig | null> =>
  readWorkflowConfig().catch(() => null);

/** Wizard config (extension data dir) wins over Settings → Integrations → Gitee for /workflow/* only. */
const readEffectiveWorkflowConfig = async (): Promise<EffectiveWorkflowConfig> => {
  const [settings, wizard] = await Promise.all([readTrackerSettings(), readWizardConfig()]);
  if (wizard) {
    return {
      source: 'wizard',
      token: wizard.token,
      instance: wizard.instance,
      repos: wizard.repos,
      // Enterprises are outside the wizard scope; keep using the settings/card fallback.
      enterprises: settings.enterprises,
      autoRepos: wizard.repos.length === 0,
      wizard,
    };
  }
  return {
    source: settings.token ? 'settings' : 'none',
    token: settings.token,
    instance: settings.instance,
    repos: settings.repos,
    enterprises: settings.enterprises,
    autoRepos: settings.repos.length === 0,
    wizard: null,
  };
};

const directGiteeCall = (instanceValue: string, token: string): GiteeCall => {
  const instance = instanceValue.replace(/\/+$/, '');
  return {
    instance,
    request: async (options) => {
      const target = new URL(`${instance}${options.path.startsWith('/') ? options.path : `/${options.path}`}`);
      for (const [name, value] of Object.entries(options.query ?? {})) target.searchParams.set(name, value);
      const headers = new Headers();
      for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);
      headers.set('authorization', `token ${token}`);
      try {
        const response = await fetch(target, {
          method: options.method,
          headers,
          body: options.body,
          signal: AbortSignal.timeout(15_000),
        });
        return {
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          body: await response.text(),
        };
      } catch {
        throw new CallError('Gitee did not answer the Workflow panel request.', 502);
      }
    },
  };
};

const workflowGitee = async (): Promise<WorkflowReady> => {
  const config = await readEffectiveWorkflowConfig();
  if (!config.token) {
    return {
      configured: false,
      message: '尚未配置 Gitee 访问令牌，下面显示示例工作流。',
      hint: NOT_CONFIGURED_HINT,
    };
  }
  return {
    configured: true,
    call: directGiteeCall(config.instance, config.token),
    token: config.token,
    source: config.source === 'wizard' ? 'wizard' : 'settings',
    repos: config.repos,
    enterprises: config.enterprises,
  };
};

const workflowTypeOf = (issue: GiteeIssue): WorkflowType => {
  const type = `${issue.issue_type ?? ''} ${issue.issue_type_detail?.title ?? ''}`.trim();
  if (/需求|requirement|feature|story/i.test(type)) return 'requirement';
  if (/缺陷|bug|defect|故障/i.test(type)) return 'bug';
  return 'task';
};

const issueTypeLabel = (issue: GiteeIssue): string =>
  (issue.issue_type ?? '').trim() || (issue.issue_type_detail?.title ?? '').trim() || '任务';

type WorkflowItem = {
  id: string;
  number: string;
  title: string;
  description: string;
  url: string;
  state: ReturnType<typeof toIssueState>;
  priority: TrackerProviderDataByMethod['items.list']['items'][number]['priority'];
  labels: TrackerProviderDataByMethod['items.list']['items'][number]['labels'];
  assignee: TrackerProviderDataByMethod['items.list']['items'][number]['assignee'];
  issueType: string;
  category: WorkflowType;
  containerId: string;
  containerKey: string;
  containerName: string;
  createdAt: string | null;
  updatedAt: string | null;
  dueAt: string | null;
};

const workflowItemOf = (issue: GiteeIssue, instance: string, adapter: TrackerAdapter): WorkflowItem => {
  const summary = toIssueSummary(issue, instance, adapter.container);
  return {
    id: summary.id,
    number: issue.number,
    title: summary.title,
    description: issue.body ?? '',
    url: summary.url,
    state: summary.state,
    priority: summary.priority,
    labels: summary.labels,
    assignee: summary.assignee,
    issueType: issueTypeLabel(issue),
    category: workflowTypeOf(issue),
    containerId: adapter.container.id,
    containerKey: adapter.container.key,
    containerName: adapter.container.name,
    createdAt: issue.created_at ?? null,
    updatedAt: issue.updated_at ?? null,
    dueAt: issue.deadline ?? null,
  };
};

type WorkflowScope = 'active' | 'all';

const workflowStateRank = (item: WorkflowItem): number => {
  const category = item.state?.category;
  if (category === 'in-progress') return 0;
  if (category === 'todo') return 1;
  if (category === 'done') return 2;
  if (category === 'canceled') return 3;
  return 4;
};

const workflowActiveStreams = ['open', 'progressing'] as const;
const workflowClosedStreams = ['closed', 'rejected'] as const;

const workflowItems = async (url: URL): Promise<{ status: number; body: unknown }> => {
  const type = url.searchParams.get('type') ?? 'requirement';
  if (!isWorkflowType(type)) {
    return { status: 400, body: { ok: false, code: 'BAD_TYPE', message: `Unknown workflow type ${type}.` } };
  }
  const scopeParam = url.searchParams.get('scope');
  if (scopeParam !== null && scopeParam !== 'active' && scopeParam !== 'all') {
    return { status: 400, body: { ok: false, code: 'BAD_SCOPE', message: `Unknown workflow scope ${scopeParam}.` } };
  }
  const scope: WorkflowScope = scopeParam === 'all' ? 'all' : 'active';
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: true, configured: false, type, scope, items: [], hiddenCount: 0, message: ready.message, hint: ready.hint } };
  }
  // Verify the stored token against the account endpoint so a stale token
  // surfaces as an auth error instead of looking like an empty public list.
  await giteeApi<GiteeUser>(ready.call, 'GET', '/api/v5/user');
  const adapters = await loadAdapters(
    { instance: ready.call.instance, account: null, request: ready.call.request },
    { repos: ready.repos, enterprises: ready.enterprises },
  );
  const items: WorkflowItem[] = [];
  const seen = new Set<string>();
  let partial = false;
  // Always fetch the unclosed streams first so done/canceled issues can never
  // consume WORKFLOW_ITEMS_MAX before active (todo / in-progress) issues.
  const streams: readonly string[] = scope === 'all'
    ? [...workflowActiveStreams, ...workflowClosedStreams]
    : [...workflowActiveStreams];
  for (const stream of streams) {
    for (const adapter of adapters) {
      for (let page = 1; page <= WORKFLOW_PAGE_BUDGET && items.length < WORKFLOW_ITEMS_MAX; page += 1) {
        const issues = await adapter.listIssues({ state: stream, page, perPage: GITEE_PER_PAGE });
        for (const issue of issues) {
          if (workflowTypeOf(issue) !== type) continue;
          const item = workflowItemOf(issue, ready.call.instance, adapter);
          const category = item.state?.category;
          if (scope === 'active' && category !== 'todo' && category !== 'in-progress') continue;
          const key = `${item.containerId}:${item.number}`;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push(item);
          if (items.length >= WORKFLOW_ITEMS_MAX) {
            partial = true;
            break;
          }
        }
        if (items.length >= WORKFLOW_ITEMS_MAX) break;
        if (issues.length < GITEE_PER_PAGE) break;
      }
      if (items.length >= WORKFLOW_ITEMS_MAX) break;
    }
    if (items.length >= WORKFLOW_ITEMS_MAX) break;
  }
  // Stable sort by state rank: in-progress, todo, done, canceled.
  items.sort((left, right) => workflowStateRank(left) - workflowStateRank(right));
  let hiddenCount = items.filter((item) => {
    const category = item.state?.category;
    return category === 'done' || category === 'canceled';
  }).length;
  if (scope === 'active') {
    // Count hidden done/canceled issues for the panel toggle without letting
    // them into the active item list or its WORKFLOW_ITEMS_MAX cap.
    const hiddenSeen = new Set<string>();
    for (const stream of workflowClosedStreams) {
      for (const adapter of adapters) {
        for (let page = 1; page <= WORKFLOW_PAGE_BUDGET; page += 1) {
          const issues = await adapter.listIssues({ state: stream, page, perPage: GITEE_PER_PAGE });
          for (const issue of issues) {
            if (workflowTypeOf(issue) !== type) continue;
            const item = workflowItemOf(issue, ready.call.instance, adapter);
            const category = item.state?.category;
            if (category !== 'done' && category !== 'canceled') continue;
            const key = `${item.containerId}:${item.number}`;
            if (seen.has(key) || hiddenSeen.has(key)) continue;
            hiddenSeen.add(key);
            hiddenCount += 1;
          }
          if (issues.length < GITEE_PER_PAGE) break;
        }
      }
    }
  }
  return {
    status: 200,
    body: {
      ok: true,
      configured: true,
      type,
      scope,
      items,
      hiddenCount,
      partial,
      message: items.length === 0 ? `没有找到类型为「${type}」的 Gitee 事项。` : undefined,
    },
  };
};

const workflowComment = async (rawBody: string): Promise<{ status: number; body: unknown }> => {
  let input: { containerId?: unknown; number?: unknown; identifier?: unknown; body?: unknown };
  try {
    input = JSON.parse(rawBody || '{}') as typeof input;
  } catch {
    return { status: 400, body: { ok: false, code: 'BAD_JSON', message: 'The comment request is not JSON.' } };
  }
  const text = typeof input.body === 'string' ? input.body.trim() : '';
  if (!text) return { status: 400, body: { ok: false, code: 'EMPTY_COMMENT', message: '评论内容不能为空。' } };
  if (text.length > WORKFLOW_COMMENT_MAX) {
    return { status: 400, body: { ok: false, code: 'COMMENT_TOO_LONG', message: '评论内容过长。' } };
  }
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: false, code: 'NOT_CONFIGURED', message: ready.message, hint: ready.hint } };
  }
  const adapters = await loadAdapters(
    { instance: ready.call.instance, account: null, request: ready.call.request },
    { repos: ready.repos, enterprises: ready.enterprises },
  );
  let resolved: { adapter: TrackerAdapter; issue: GiteeIssue } | null = null;
  if (typeof input.containerId === 'string' && typeof input.number === 'string' && input.number.trim()) {
    const adapter = adapters.find((candidate) => candidate.container.id === input.containerId);
    if (adapter) {
      const issue = await adapter.getIssue(input.number.trim());
      if (issue) resolved = { adapter, issue };
    }
  } else if (typeof input.identifier === 'string' && input.identifier.trim()) {
    resolved = await resolveIssue(adapters, input.identifier.trim());
  } else {
    return { status: 400, body: { ok: false, code: 'MISSING_ISSUE', message: '需要 containerId + number 或 identifier。' } };
  }
  if (!resolved) {
    return { status: 404, body: { ok: false, code: 'NOT_FOUND', message: '找不到对应的 Gitee 事项。' } };
  }
  const note = await resolved.adapter.addComment(resolved.issue.number, text);
  if (!note) {
    return { status: 502, body: { ok: false, code: 'COMMENT_FAILED', message: 'Gitee 没有返回新评论。' } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      comment: { id: String(note.id) },
      containerId: resolved.adapter.container.id,
      number: resolved.issue.number,
    },
  };
};

type ChildIssueInput = { title: string; body: string; issueType?: string };
const parseChildInputs = (value: unknown): { children?: ChildIssueInput[]; error?: { status: number; body: unknown } } => {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: { status: 400, body: { ok: false, code: 'EMPTY_CHILDREN', message: 'children 必须是非空数组。' } } };
  }
  if (value.length > WORKFLOW_CHILDREN_MAX) {
    return { error: { status: 400, body: { ok: false, code: 'CHILDREN_TOO_MANY', message: `一次最多创建 ${WORKFLOW_CHILDREN_MAX} 个子任务。` } } };
  }
  const children: ChildIssueInput[] = [];
  for (const raw of value) {
    const record = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    if (!title) {
      return { error: { status: 400, body: { ok: false, code: 'CHILD_TITLE_EMPTY', message: '子任务标题不能为空。' } } };
    }
    if (title.length > WORKFLOW_CHILD_TITLE_MAX) {
      return { error: { status: 400, body: { ok: false, code: 'CHILD_TITLE_TOO_LONG', message: `子任务标题不能超过 ${WORKFLOW_CHILD_TITLE_MAX} 字符。` } } };
    }
    const body = typeof record.body === 'string' ? record.body.trim() : '';
    if (body.length > WORKFLOW_CHILD_BODY_MAX) {
      return { error: { status: 400, body: { ok: false, code: 'CHILD_BODY_TOO_LONG', message: '子任务描述过长。' } } };
    }
    const rawType = typeof record.issue_type === 'string' ? record.issue_type : typeof record.issueType === 'string' ? record.issueType : '';
    const issueType = rawType.trim();
    children.push({ title, body, ...(issueType ? { issueType } : {}) });
  }
  return { children };
};
/**
 * POST /workflow/children — create child tasks under a requirement (Gitee
 * POST /repos/{owner}/issues with parent_id = parent issue id). Enterprise
 * containers cannot create issues. TODO-verified against production.
 */
const workflowChildren = async (rawBody: string): Promise<{ status: number; body: unknown }> => {
  let input: { containerId?: unknown; number?: unknown; identifier?: unknown; children?: unknown; issueType?: unknown };
  try {
    input = JSON.parse(rawBody || '{}') as typeof input;
  } catch {
    return { status: 400, body: { ok: false, code: 'BAD_JSON', message: 'The children request is not JSON.' } };
  }
  const parsed = parseChildInputs(input.children);
  if (parsed.error) return parsed.error;
  const children = parsed.children ?? [];
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: false, code: 'NOT_CONFIGURED', message: ready.message, hint: ready.hint } };
  }
  const adapters = await loadAdapters(
    { instance: ready.call.instance, account: null, request: ready.call.request },
    { repos: ready.repos, enterprises: ready.enterprises },
  );
  let resolved: { adapter: TrackerAdapter; issue: GiteeIssue } | null = null;
  if (typeof input.containerId === 'string' && typeof input.number === 'string' && input.number.trim()) {
    const adapter = adapters.find((candidate) => candidate.container.id === input.containerId);
    if (adapter) {
      const issue = await adapter.getIssue(input.number.trim());
      if (issue) resolved = { adapter, issue };
    }
  } else if (typeof input.identifier === 'string' && input.identifier.trim()) {
    resolved = await resolveIssue(adapters, input.identifier.trim());
  } else {
    return { status: 400, body: { ok: false, code: 'MISSING_ISSUE', message: '需要 containerId + number 或 identifier。' } };
  }
  if (!resolved) {
    return { status: 404, body: { ok: false, code: 'NOT_FOUND', message: '找不到对应的 Gitee 事项。' } };
  }
  const parent = resolved;
  if (parent.adapter.container.id.startsWith('ent:')) {
    return {
      status: 400,
      body: { ok: false, code: 'CREATE_UNSUPPORTED', message: '企业工作项没有创建接口，只能在仓库容器下创建子任务。' },
    };
  }
  const requestedType = typeof input.issueType === 'string' ? input.issueType.trim() : '';
  const defaultType = requestedType || (parent.issue.issue_type ? '任务' : undefined);
  const created: { id: number; number: string; title: string; url?: string }[] = [];
  const failed: { title: string; message: string }[] = [];
  for (const child of children) {
    try {
      const issue = await parent.adapter.createIssue({
        title: child.title,
        body: child.body,
        parentId: parent.issue.id,
        issueType: child.issueType ?? defaultType,
      });
      if (!issue) {
        failed.push({ title: child.title, message: 'Gitee 没有返回新事项。' });
        continue;
      }
      created.push({
        id: issue.id,
        number: issue.number,
        title: issue.title || child.title,
        ...(issue.html_url ? { url: issue.html_url } : {}),
      });
    } catch (error) {
      failed.push({ title: child.title, message: error instanceof Error ? error.message : String(error) });
    }
  }
  if (created.length === 0) {
    return { status: 502, body: { ok: false, code: 'CREATE_FAILED', message: failed[0]?.message ?? '创建子任务失败。', failed } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      partial: failed.length > 0,
      created,
      failed,
      parent: { containerId: parent.adapter.container.id, number: parent.issue.number, id: parent.issue.id },
    },
  };
};
const workflowFailure = (error: unknown): { status: number; body: unknown } => {
  const message = error instanceof Error ? error.message : String(error);
  const status = error instanceof CallError && error.status >= 400 && error.status < 500 ? error.status : 502;
  const authFailure = error instanceof CallError && error.status === 401;
  return {
    status,
    body: {
      ok: false,
      code: authFailure ? 'AUTH' : 'GITEE_ERROR',
      message: authFailure ? 'Gitee 拒绝了访问令牌，请检查令牌是否过期或权限不足。' : message,
      ...(authFailure ? { hint: NOT_CONFIGURED_HINT } : {}),
    },
  };
};

// ---------------------------------------------------------------------------
// Workflow panel setup wizard routes (/workflow/setup*).
// Stores the token only in the extension data dir (never in logs or responses).

type SetupRepo = { fullName: string; private: boolean; htmlUrl?: string; description?: string };

const parseSetupBody = (rawBody: string): { ok: true; input: Record<string, unknown> } | { ok: false; status: number; body: unknown } => {
  let parsed: unknown = {};
  try {
    parsed = JSON.parse(rawBody || '{}');
  } catch {
    return { ok: false, status: 400, body: { ok: false, code: 'BAD_JSON', message: '请求内容不是 JSON。' } };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, status: 400, body: { ok: false, code: 'BAD_JSON', message: '请求内容不是 JSON 对象。' } };
  }
  return { ok: true, input: parsed as Record<string, unknown> };
};

const setupTokenOf = (input: Record<string, unknown>, saved: WorkflowWizardConfig | null): string => {
  const typed = typeof input.token === 'string' ? input.token.trim().slice(0, 4096) : '';
  return typed || saved?.token || '';
};

const setupInstanceOf = (input: Record<string, unknown>, saved: WorkflowWizardConfig | null, settings: TrackerSettings): string => {
  const typed = typeof input.instance === 'string' ? input.instance.trim() : '';
  return parseInstance(typed || saved?.instance || settings.instance);
};

const setupFailure = (error: unknown): { status: number; body: unknown } => {
  const authFailure = error instanceof CallError && error.status === 401;
  if (authFailure) {
    return {
      status: 401,
      body: { ok: false, code: 'AUTH', message: 'Gitee 拒绝了访问令牌，请检查令牌是否过期或权限不足。' },
    };
  }
  const status = error instanceof CallError && error.status >= 400 && error.status < 500 ? error.status : 502;
  const message = error instanceof Error ? error.message : String(error);
  return { status, body: { ok: false, code: 'GITEE_ERROR', message } };
};

const setupProjectFullName = (project: GiteeProject): string => {
  if (typeof project.full_name === 'string' && project.full_name.trim()) return project.full_name.trim();
  const ref = repoRefOf(project);
  return ref ? `${ref.owner}/${ref.repo}` : '';
};

const workflowSetupStatus = async (): Promise<{ status: number; body: unknown }> => {
  const config = await readEffectiveWorkflowConfig();
  const body: Record<string, unknown> = {
    ok: true,
    configured: config.source !== 'none',
    source: config.source,
    instance: config.instance,
    repos: config.repos,
    autoRepos: config.autoRepos,
  };
  if (config.token) {
    try {
      const user = await giteeApi<GiteeUser>(directGiteeCall(config.instance, config.token), 'GET', '/api/v5/user');
      if (typeof user?.login === 'string' && user.login) body.login = user.login;
      if (typeof user?.name === 'string' && user.name) body.name = user.name;
    } catch {
      // A stale token still counts as configured so the panel can open the wizard and fix it.
    }
  }
  return { status: 200, body };
};

const workflowSetupVerify = async (rawBody: string): Promise<{ status: number; body: unknown }> => {
  const parsed = parseSetupBody(rawBody);
  if (!parsed.ok) return parsed;
  const input = parsed.input;
  const [saved, settings] = await Promise.all([readWizardConfig(), readTrackerSettings()]);
  const token = setupTokenOf(input, saved);
  if (!token) {
    return { status: 400, body: { ok: false, code: 'MISSING_TOKEN', message: '需要 Gitee 私人令牌。' } };
  }
  const instance = setupInstanceOf(input, saved, settings);
  const call = directGiteeCall(instance, token);
  try {
    const user = await giteeApi<GiteeUser>(call, 'GET', '/api/v5/user');
    const projects = await giteeApi<GiteeProject[]>(call, 'GET', '/api/v5/user/repos', {
      query: { page: '1', per_page: '100' },
    });
    const repos: SetupRepo[] = [];
    for (const project of Array.isArray(projects) ? projects : []) {
      const fullName = setupProjectFullName(project);
      if (!fullName) continue;
      const entry: SetupRepo = { fullName, private: project.private === true };
      if (typeof project.html_url === 'string' && project.html_url) entry.htmlUrl = project.html_url;
      if (typeof project.description === 'string' && project.description.trim()) entry.description = project.description.trim();
      repos.push(entry);
      if (repos.length >= 100) break;
    }
    const body: Record<string, unknown> = {
      ok: true,
      login: user.login,
      instance,
      repos,
    };
    if (typeof user.name === 'string' && user.name.trim()) body.name = user.name;
    return { status: 200, body };
  } catch (error) {
    return setupFailure(error);
  }
};

const workflowSetupSave = async (rawBody: string): Promise<{ status: number; body: unknown }> => {
  const parsed = parseSetupBody(rawBody);
  if (!parsed.ok) return parsed;
  const input = parsed.input;
  const [saved, settings] = await Promise.all([readWizardConfig(), readTrackerSettings()]);
  const token = setupTokenOf(input, saved);
  if (!token) {
    return { status: 400, body: { ok: false, code: 'MISSING_TOKEN', message: '需要 Gitee 私人令牌。' } };
  }
  const instance = setupInstanceOf(input, saved, settings);
  let user: GiteeUser;
  try {
    user = await giteeApi<GiteeUser>(directGiteeCall(instance, token), 'GET', '/api/v5/user');
  } catch (error) {
    return setupFailure(error);
  }
  const repos = Array.isArray(input.repos) ? normalizeRepos(input.repos) : (saved?.repos ?? []);
  let written = false;
  try {
    written = await writeWorkflowConfig({ token, instance, repos });
  } catch {
    written = false;
  }
  if (!written) {
    return { status: 500, body: { ok: false, code: 'STORAGE_UNAVAILABLE', message: '无法保存向导配置：扩展数据目录不可用。' } };
  }
  return {
    status: 200,
    body: { ok: true, configured: true, source: 'wizard', login: user.login, instance, repos },
  };
};

const workflowSetupClear = async (): Promise<{ status: number; body: unknown }> => {
  try {
    await clearWorkflowConfig();
  } catch {
    return { status: 500, body: { ok: false, code: 'STORAGE_UNAVAILABLE', message: '无法清除向导配置。' } };
  }
  const settings = await readTrackerSettings();
  const configured = Boolean(settings.token);
  return {
    status: 200,
    body: {
      ok: true,
      configured,
      source: configured ? 'settings' : 'none',
      repos: settings.repos,
      instance: settings.instance,
    },
  };
};

const handlers: Handlers = {
  'auth.probe': async (call) => {
    let response;
    try {
      response = await call.request({ method: 'GET', path: '/api/v5/user', headers: { accept: 'application/json' } });
    } catch {
      return { supported: false, message: `${call.instance} did not answer.` };
    }
    // A Gitee API answers 401 (JSON) when the credential is missing, or 200 with one.
    if (response.status === 200 || response.status === 401) {
      try {
        JSON.parse(response.body);
        return { supported: true };
      } catch {
        // Not JSON; fall through.
      }
    }
    return { supported: false, message: `${call.instance} did not answer like a Gitee API v5 server.` };
  },

  'auth.verify': async (call) => {
    const me = await giteeApi<GiteeUser>({ instance: call.instance, request: call.request }, 'GET', '/api/v5/user');
    const account: TrackerProviderDataByMethod['auth.verify']['account'] = { id: String(me.id), login: me.login };
    if (me.name) account.name = me.name;
    if (me.avatar_url) account.avatarUrl = me.avatar_url;
    return { account };
  },

  'items.list': async (call, input) => {
    const adapters = await loadAdapters(call);
    const selected = input.containerId != null ? adapters.filter((adapter) => adapter.container.id === input.containerId) : adapters;
    if (selected.length === 0) return { items: [], cursor: null, hasMore: false };
    const streams = STATE_STREAMS[input.state] ?? STATE_STREAMS.all;
    let ci = 0;
    let si = 0;
    let pg = 1;
    let skip = 0;
    if (input.cursor) {
      const parsed = decodeCursor(input.cursor);
      if (!parsed) throw new CallError('The cursor is not one this service issued.', 400);
      ({ ci, si, pg, skip } = parsed);
    }
    let budget = LIST_PAGE_BUDGET;
    const items: TrackerProviderDataByMethod['items.list']['items'] = [];
    const login = call.account?.login ?? null;
    const assignee = input.people === 'me' && login ? login : undefined;
    const creator = input.people === 'created' && login ? login : undefined;
    const query = input.query?.trim() ? input.query.trim() : undefined;
    const priorityTarget = giteePriorityOf(input.priority);

    while (ci < selected.length) {
      const adapter = selected[ci];
      while (si < streams.length) {
        if (items.length >= TRACKER_PROVIDER_LIST_MAX) {
          return { items, cursor: encodeCursor({ v: 1, ci, si, pg, skip }), hasMore: true };
        }
        if (budget <= 0) {
          return { items, cursor: encodeCursor({ v: 1, ci, si, pg, skip }), hasMore: true };
        }
        const page = await adapter.listIssues({
          state: streams[si],
          query: adapter.supportsQuery ? query : undefined,
          assignee,
          creator,
          page: pg,
          perPage: GITEE_PER_PAGE,
        });
        budget -= 1;
        const matches = page.filter((issue) => {
          if (priorityTarget != null && (issue.priority ?? 0) !== priorityTarget) return false;
          if (query && !adapter.supportsQuery) {
            const needle = query.toLowerCase();
            if (!`${issue.title}\n${issue.body ?? ''}`.toLowerCase().includes(needle)) return false;
          }
          return true;
        });
        if (skip < matches.length) {
          const room = TRACKER_PROVIDER_LIST_MAX - items.length;
          const slice = matches.slice(skip, skip + room);
          items.push(...slice.map((issue) => toIssueSummary(issue, call.instance, adapter.container)));
          skip += slice.length;
        }
        if (skip >= matches.length) {
          if (page.length < GITEE_PER_PAGE) {
            si += 1;
            pg = 1;
          } else {
            pg += 1;
          }
          skip = 0;
        }
      }
      ci += 1;
      si = 0;
      pg = 1;
      skip = 0;
    }
    return { items, cursor: null, hasMore: false };
  },

  'items.get': async (call, input) => {
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.id);
    if (!resolved) return { item: null };
    const { adapter, issue } = resolved;
    const comments = await adapter.listComments(issue.number);
    const children = await scanIssues(adapter, SCAN_PAGE_BUDGET, (candidate) => candidate.parent_id === issue.id, 50);
    const parent = issue.parent_id
      ? (await scanIssues(adapter, SCAN_PAGE_BUDGET, (candidate) => candidate.id === issue.parent_id, 1)).found[0] ?? null
      : null;
    return {
      item: toIssueItem(issue, call.instance, adapter.container, {
        comments,
        children: children.found,
        childrenMore: children.more,
        parent,
      }),
    };
  },

  'items.updateState': async (call, input) => {
    if (!isWorkflowStateId(input.stateId)) {
      throw new CallError(`Gitee has no workflow state ${input.stateId}.`, 400);
    }
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.id);
    if (!resolved) return { item: null };
    const updated = await resolved.adapter.updateIssueState(resolved.issue.number, input.stateId);
    if (!updated) return { item: null };
    const comments = await resolved.adapter.listComments(updated.number);
    return {
      item: toIssueItem(updated, call.instance, resolved.adapter.container, {
        comments,
        children: [],
        childrenMore: false,
        parent: null,
      }),
    };
  },

  'items.liveSummaries': async (call, input) => {
    const adapters = await loadAdapters(call);
    const wanted = new Map<string, GiteeIssue>();
    let budget = LIVE_SUMMARY_PAGE_BUDGET;
    const targets = [...new Set(input.identifiers.map((identifier) => identifier.toUpperCase()))];
    for (const adapter of adapters) {
      if (targets.length === 0 || budget <= 0) break;
      let page = 1;
      for (;;) {
        if (budget <= 0) break;
        const issues = await adapter.listIssues({ state: 'all', page, perPage: GITEE_PER_PAGE });
        budget -= 1;
        for (const issue of issues) {
          const key = issue.number.toUpperCase();
          if (targets.includes(key) && !wanted.has(key)) wanted.set(key, issue);
        }
        if (wanted.size >= targets.length || issues.length < GITEE_PER_PAGE) break;
        page += 1;
      }
    }
    return { items: input.identifiers.filter((identifier) => wanted.has(identifier.toUpperCase())).map((identifier) => toLiveSummary(wanted.get(identifier.toUpperCase()) as GiteeIssue)) };
  },

  'states.list': async () => ({ states: WORKFLOW_STATES.map((state) => ({ ...state })) }),

  'containers.list': async (call) => {
    const gitee = { instance: call.instance, request: call.request };
    const settings = await readTrackerSettings();
    const containers: TrackerProviderDataByMethod['containers.list']['containers'] = [];
    if (settings.repos.length > 0) {
      for (const full of settings.repos) {
        const [owner, ...rest] = full.split('/');
        const repo = rest.join('/');
        const project = await fetchRepoProject(gitee, owner, repo);
        if (project) {
          containers.push({ id: repoContainerId(owner, repo), key: full, name: project.human_name || project.name || full });
        }
      }
    } else {
      const repos = await giteeApi<GiteeProject[]>(gitee, 'GET', '/api/v5/user/repos', {
        query: { page: '1', per_page: String(FALLBACK_REPOS_LIMIT) },
      }).catch(() => [] as GiteeProject[]);
      for (const project of repos ?? []) {
        const ref = repoRefOf(project);
        if (ref) {
          containers.push({ id: repoContainerId(ref.owner, ref.repo), key: project.full_name, name: project.human_name || project.name || project.full_name });
        }
      }
    }
    if (settings.enterprises.length > 0) {
      for (const enterprise of settings.enterprises) {
        const found = await fetchEnterprise(gitee, enterprise);
        if (found) {
          containers.push({ id: enterpriseContainerId(enterprise), key: enterprise, name: found.name || enterprise, kind: 'project' });
        }
      }
    } else {
      for (const enterprise of await accountEnterprises(gitee)) {
        containers.push({ id: enterpriseContainerId(enterprise.path), key: enterprise.path, name: enterprise.name, kind: 'project' });
      }
    }
    return { containers };
  },

  'comments.create': async (call, input) => {
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.identifier);
    if (!resolved) return { comment: null };
    const note = await resolved.adapter.addComment(resolved.issue.number, input.body);
    return { comment: note ? { id: String(note.id) } : null };
  },
};

const failureOf = (error: Error): TrackerProviderError => {
  const text = error.message;
  const failure: TrackerProviderError = { message: text.slice(0, TRACKER_PROVIDER_ERROR_MESSAGE_MAX) || 'Unexpected failure' };
  if (error instanceof TrackerOutboundError) {
    if (error.status >= 400 && error.status <= 599) failure.status = error.status;
    if (/^[A-Z_]{1,64}$/.test(error.code)) failure.code = error.code;
  } else if (error instanceof CallError) {
    failure.status = error.status;
  }
  return failure;
};

const answer = async <M extends TrackerProviderMethod>(method: M, call: ProviderCall, input: SourceControlJsonObject): Promise<TrackerProviderResult> => {
  try {
    // SAFETY: OpenChamber built and checked `input` for `method`; its shape is `TrackerProviderInputs[M]`.
    const data = await handlers[method](call, input as TrackerProviderInputs[M]);
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: failureOf(error instanceof Error ? error : new Error(String(error))) };
  }
};

const send = (res: http.ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req: http.IncomingMessage): Promise<string> => new Promise((resolve, reject) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => resolve(body));
  req.on('error', reject);
});

const server = http.createServer((req, res) => {
  if (req.headers.authorization !== `Bearer ${serviceToken}`) {
    send(res, 401, { error: 'unauthorized' });
    return;
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname === '/workflow/setup') {
    if (req.method !== 'GET') {
      send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use GET for /workflow/setup.' });
      return;
    }
    workflowSetupStatus()
      .then(({ status, body }) => send(res, status, body))
      .catch((error) => {
        const failure = workflowFailure(error);
        send(res, failure.status, failure.body);
      });
    return;
  }
  if (url.pathname === '/workflow/setup/verify' || url.pathname === '/workflow/setup/save' || url.pathname === '/workflow/setup/clear') {
    if (req.method !== 'POST') {
      send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: `Use POST for ${url.pathname}.` });
      return;
    }
    const route = url.pathname === '/workflow/setup/verify'
      ? workflowSetupVerify
      : url.pathname === '/workflow/setup/save'
        ? workflowSetupSave
        : async (_body: string) => workflowSetupClear();
    readBody(req)
      .then(route)
      .then(({ status, body }) => send(res, status, body))
      .catch((error) => {
        const failure = workflowFailure(error);
        send(res, failure.status, failure.body);
      });
    return;
  }
  if (url.pathname === '/workflow/items') {
    if (req.method !== 'GET') {
      send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use GET for /workflow/items.' });
      return;
    }
    workflowItems(url)
      .then(({ status, body }) => send(res, status, body))
      .catch((error) => {
        const failure = workflowFailure(error);
        send(res, failure.status, failure.body);
      });
    return;
  }
  if (url.pathname === '/workflow/comment') {
    if (req.method !== 'POST') {
      send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST for /workflow/comment.' });
      return;
    }
    readBody(req)
      .then(workflowComment)
      .then(({ status, body }) => send(res, status, body))
      .catch((error) => {
        const failure = workflowFailure(error);
        send(res, failure.status, failure.body);
      });
    return;
  }
  if (url.pathname === '/workflow/children') {
    if (req.method !== 'POST') {
      send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Use POST for /workflow/children.' });
      return;
    }
    readBody(req)
      .then(workflowChildren)
      .then(({ status, body }) => send(res, status, body))
      .catch((error) => {
        const failure = workflowFailure(error);
        send(res, failure.status, failure.body);
      });
    return;
  }
  if (url.pathname !== TRACKER_PROVIDER_PATH || req.method !== 'POST') {
    send(res, 404, { error: 'not-found' });
    return;
  }
  readBody(req).then(async (body) => {
    const request = readTrackerProviderRequest(body);
    if (!request) {
      send(res, 400, { error: 'not a tracker call this service understands' });
      return;
    }
    const call: ProviderCall = {
      instance: request.session.instance,
      account: request.session.account,
      request: (options) => outbound.request(request.session.handle, options),
    };
    send(res, 200, await answer(request.method, call, request.input));
  }).catch(() => send(res, 500, { error: 'could not read the request' }));
});

server.listen(port, '127.0.0.1');
