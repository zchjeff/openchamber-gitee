// OpenChamber source-control provider service for Gitee (码云), API v5.
//
// Wire contract: OpenChamber host docs — GUEST_SERVICES.md "Source control"
// reference. The HTTP skeleton (env, /health, bearer auth, provider path)
// and the mutation resolve/perform/reconcile flow follow the SDK example
// provider (Gitea); forge endpoints are Gitee API v5
// (https://gitee.com/api/v5).
//
// Points where the Gitee v5 documentation could not be verified against a
// live token are marked with `TODO-verify` and covered by the fake forge in
// test/fake-forge.ts.

import { execFile } from 'node:child_process';
import http from 'node:http';
import {
  SOURCE_CONTROL_PROVIDER_ERROR_MESSAGE_MAX,
  SOURCE_CONTROL_PROVIDER_PATH,
  SourceControlForgeError,
  createSourceControlForge,
  readSourceControlProviderRequest,
  type SourceControlJson,
  type SourceControlJsonObject,
  type SourceControlMutationResolution,
  type SourceControlMutationResult,
  type SourceControlMutationTarget,
  type SourceControlOutboundMethod,
  type SourceControlOutboundResponse,
  type SourceControlForgeUser,
  type SourceControlProbeData,
  type SourceControlProjectRef,
  type SourceControlProviderError,
  type SourceControlProviderMethod,
  type SourceControlProviderRequest,
  type SourceControlProviderResult,
  type SourceControlProviderSession,
  type SourceControlReconcileData,
} from '@openchamber/sdk';

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? '';
if (!port || !serviceToken) {
  console.error('OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required');
  process.exit(1);
}
const forge = createSourceControlForge({ env: process.env });

const PAGE_SIZE = 20;
const SCAN_SIZE = 50;
const STATUS_SCAN_PAGES = 5;
const FILE_SCAN_PAGES = 10;

// ---------------------------------------------------------------------------
// Gitee API v5 shapes (https://gitee.com/api/v5). Only fields this service
// reads are declared.

type GiteeUser = { id: number; login: string; name?: string; email?: string; avatar_url?: string };
type GiteeRepo = {
  id: number;
  full_name?: string;
  path?: string;
  name?: string;
  namespace?: { path?: string };
  owner?: { login?: string };
  html_url?: string;
  default_branch?: string;
  fork?: boolean;
  parent?: GiteeRepo | null;
};
type GiteeBranchRef = { ref: string; sha: string; repo_id?: number; repo?: GiteeRepo };
type GiteePull = {
  number: number;
  title: string;
  body?: string;
  state: string;
  draft?: boolean;
  merged_at?: string | null;
  mergeable?: boolean;
  html_url?: string;
  user?: GiteeUser;
  labels?: GiteeLabel[];
  head: GiteeBranchRef;
  base: GiteeBranchRef;
  testers?: GiteeUser[];
  assignees?: GiteeUser[];
  created_at?: string;
  updated_at?: string;
};
type GiteeLabel = { name: string; color?: string };
type GiteeComment = {
  id: number;
  body: string;
  created_at?: string;
  updated_at?: string;
  user?: GiteeUser;
  target?: { issue?: { number?: string | number } | null; pull_request?: { number?: string | number } | null } | null;
};
type GiteeBranch = { name: string };
type GiteeFile = {
  filename?: string;
  additions?: string | number;
  deletions?: string | number;
  patch?: { diff?: string; new_path?: string; old_path?: string; new_file?: boolean; renamed_file?: boolean; deleted_file?: boolean } | null;
};
type GiteeContent = { type?: string; encoding?: string; content?: string };

class CallError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Call = { session: SourceControlProviderSession; identity: { provider: string; instance: string } };

const forgeFailure = (response: SourceControlOutboundResponse): CallError => {
  let message = `The forge answered ${response.status}`;
  try {
    const parsed: { message?: string } = JSON.parse(response.body);
    if (parsed.message) message = String(parsed.message);
  } catch {
    // The status says enough.
  }
  return new CallError(message, response.status);
};

const api = async <T>(
  call: Call,
  method: SourceControlOutboundMethod,
  path: string,
  options: { query?: Record<string, string>; body?: Record<string, unknown> | unknown[] } = {},
): Promise<{ data: T; total: number | null }> => {
  const response = await forge.request(call.session.handle, {
    method,
    path: `/api/v5${path}`,
    query: options.query,
    headers: options.body !== undefined ? { accept: 'application/json', 'content-type': 'application/json' } : { accept: 'application/json' },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  if (response.status >= 400) throw forgeFailure(response);
  const total = response.headers['x-total-count'];
  const data: T = response.body ? JSON.parse(response.body) : null;
  return { data, total: total === undefined ? null : Number(total) };
};

const apiText = async (call: Call, path: string, query?: Record<string, string>): Promise<string> => {
  const response = await forge.request(call.session.handle, { method: 'GET', path: `/api/v5${path}`, query, headers: { accept: 'text/plain' } });
  if (response.status >= 400) throw forgeFailure(response);
  return response.body;
};

const seg = encodeURIComponent;
const repoPath = (repo: { owner: string; name: string }) => `/repos/${seg(repo.owner)}/${seg(repo.name)}`;

const remoteUrl = (directory: string, remote: string): Promise<string> => new Promise((resolve, reject) => {
  execFile('git', ['-C', directory, 'remote', 'get-url', '--', remote], { timeout: 5_000 }, (error, stdout) => {
    if (error) reject(new CallError(`The remote "${remote}" could not be read`, 404, 'REMOTE_NOT_FOUND'));
    else resolve(stdout.trim());
  });
});

const repositoryOfRemote = (raw: string, instance: string): { owner: string; name: string } | null => {
  const origin = new URL(instance);
  let host: string;
  let path: string;
  const scp = raw.includes('://') ? null : raw.match(/^(?:[^@\s]+@)?([^:/\s]+):(?!\/)(.+)$/);
  if (scp) {
    host = scp[1].toLowerCase();
    path = scp[2];
    if (host !== origin.hostname.toLowerCase()) return null;
  } else {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    if (web && url.host.toLowerCase() !== origin.host.toLowerCase()) return null;
    if (!web && url.hostname.toLowerCase() !== origin.hostname.toLowerCase()) return null;
    path = decodeURIComponent(url.pathname);
  }
  const segments = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '').split('/');
  if (segments.length !== 2 || segments.some((segment) => !/^[A-Za-z0-9_.-]+$/.test(segment) || segment === '.' || segment === '..')) return null;
  return { owner: segments[0], name: segments[1] };
};

// Gitee repo slugs: the URL owner is the namespace path (full_name prefix),
// the URL name is `path` (falls back to `name`).
const repoOwner = (raw: Partial<GiteeRepo> | undefined): string => raw?.namespace?.path ?? raw?.owner?.login ?? (raw?.full_name ? raw.full_name.split('/')[0] : '');
const repoName = (raw: Partial<GiteeRepo> | undefined): string => raw?.path ?? raw?.name ?? '';

type Identity = { provider: string; instance: string };
type Project = Identity & {
  id: string; owner: string; name: string; url: string;
  cloneUrl?: string; defaultBranch?: string; remoteName?: string | null;
};
type User = Identity & { id: string; username: string; name?: string; avatarUrl?: string };
type Dated = { createdAt?: string; updatedAt?: string };
type ChangeRequest = Identity & Dated & {
  id: string; number: number; project: Project; title: string; body?: string; url: string;
  state: 'open' | 'closed' | 'merged'; draft: boolean; base: string; head: string; headSha: string;
  author: User | null; labels: { name: string; color?: string }[]; mergeable?: boolean; mergeableState?: 'clean' | 'dirty';
};
type Comment = Identity & Dated & {
  id: string; url: string; body: string; author: User | null;
  canUpdate?: boolean; canDelete?: boolean;
};
type ChangeRequestStatus = {
  identity: Identity; project: Project; branch: string; changeRequest: ChangeRequest | null; ci: null;
  canMerge?: boolean; resolvedRemoteName: string | null; defaultBranch: string | null;
};
type MappedFile = { path: string; status: 'added' | 'removed' | 'renamed' | 'modified'; additions?: number; deletions?: number; changes?: number; patch?: string };

const mapProject = (call: Call, raw: GiteeRepo, remoteName?: string): Project => {
  const html = raw.html_url ?? '';
  const project: Project = {
    ...call.identity,
    id: String(raw.id),
    owner: repoOwner(raw),
    name: repoName(raw),
    url: html || `${call.session.instance.replace(/\/+$/, '')}/${repoOwner(raw)}/${repoName(raw)}`,
    // Gitee has no clone_url field; https clones are html_url + '.git'
    // (transport.appendDotGitToHttpsClone matches this).
    cloneUrl: html ? `${html.replace(/\/+$/, '')}.git` : undefined,
  };
  if (raw.default_branch) project.defaultBranch = raw.default_branch;
  if (remoteName !== undefined) project.remoteName = remoteName;
  return project;
};

const compact = (project: Project): SourceControlProjectRef => ({ id: project.id, owner: project.owner, name: project.name });

const resolveRepo = async (
  call: Call,
  directory: string,
  remote: string,
  selector?: { owner: string; name: string },
): Promise<{ raw: GiteeRepo; project: Project }> => {
  const named = selector ?? repositoryOfRemote(await remoteUrl(directory, remote), call.session.instance);
  if (!named) throw new CallError(`The remote "${remote}" is not a repository on ${call.session.instance}`, 404, 'REMOTE_NOT_ON_INSTANCE');
  const { data } = await api<GiteeRepo>(call, 'GET', repoPath(named));
  return { raw: data, project: mapProject(call, data, selector ? undefined : remote) };
};

const WIP = /^\s*(?:wip:|\[wip\])\s*/i;

const mapUser = (call: Call, raw: GiteeUser | undefined): User | null => {
  if (!raw) return null;
  const user: User = { ...call.identity, id: String(raw.id), username: raw.login };
  if (raw.name) user.name = raw.name;
  if (raw.avatar_url) user.avatarUrl = raw.avatar_url;
  return user;
};

const stamp = (target: Dated, raw: { created_at?: string; updated_at?: string }): void => {
  if (raw.created_at) target.createdAt = raw.created_at;
  if (raw.updated_at) target.updatedAt = raw.updated_at;
};

const pullState = (raw: GiteePull): 'open' | 'closed' | 'merged' =>
  raw.state === 'merged' || raw.merged_at ? 'merged' : raw.state === 'closed' ? 'closed' : 'open';

const mapPull = (call: Call, raw: GiteePull, project: Project): ChangeRequest => {
  const request: ChangeRequest = {
    ...call.identity,
    id: `${project.id}#${raw.number}`,
    number: raw.number,
    project,
    title: raw.title,
    url: raw.html_url ?? project.url,
    state: pullState(raw),
    draft: raw.draft === true || WIP.test(raw.title),
    base: raw.base.ref,
    head: raw.head.ref,
    headSha: raw.head.sha,
    author: mapUser(call, raw.user),
    labels: (raw.labels ?? []).map((label) => ({ name: label.name, ...(label.color ? { color: label.color } : {}) })),
  };
  if (raw.body !== undefined) request.body = raw.body;
  stamp(request, raw);
  if (request.state === 'open' && raw.mergeable !== undefined) {
    request.mergeable = raw.mergeable;
    request.mergeableState = raw.mergeable ? 'clean' : 'dirty';
  }
  return request;
};

const mapComment = (call: Call, raw: GiteeComment, fallbackUrl: string): Comment => {
  const comment: Comment = {
    ...call.identity, id: String(raw.id), url: fallbackUrl, body: raw.body, author: mapUser(call, raw.user),
  };
  const mine = call.session.user !== null && raw.user !== undefined
    && call.session.user.login.toLowerCase() === raw.user.login.toLowerCase();
  comment.canUpdate = mine;
  comment.canDelete = mine;
  stamp(comment, raw);
  return comment;
};

// Gitee has no x-total-count; a full page means there may be more.
const listState = (state: string): string => (['open', 'closed', 'merged', 'all'].includes(state) ? state : 'open');
const pageQuery = (page: number, state: string) => ({ state: listState(state), page: String(page), per_page: String(PAGE_SIZE) });
const hasMore = (page: number, count: number, total: number | null) => (total === null ? count === PAGE_SIZE : page * PAGE_SIZE < total);

type Input = SourceControlJsonObject;
const text = (input: Input, key: string): string => {
  const value = input[key];
  return String(value) === value ? value : '';
};
const integer = (input: Input, key: string): number => {
  const value = input[key];
  return Number.isSafeInteger(value) ? Number(value) : 0;
};
const selectorOf = (input: Input, key: string): { owner: string; name: string } | undefined => {
  const value = input[key];
  if (Object(value) !== value || Array.isArray(value) || value === null) return undefined;
  const object: Input = Object(value);
  const owner = text(object, 'owner');
  const name = text(object, 'name') || text(object, 'repo');
  return owner && name ? { owner, name } : undefined;
};
const objectOf = (input: Input, key: string): Input => {
  const value = input[key];
  return Object(value) === value && !Array.isArray(value) && value !== null ? Object(value) : {};
};

const readPull = async (call: Call, repo: { owner: string; name: string }, number: number): Promise<GiteePull> => (
  (await api<GiteePull>(call, 'GET', `${repoPath(repo)}/pulls/${number}`)).data
);

const changeRequestRepo = async (call: Call, input: Input): Promise<Project> => {
  const { raw, project } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'));
  const source = objectOf(input, 'sourceRepo');
  const owner = text(source, 'owner').toLowerCase();
  const name = text(source, 'repo').toLowerCase();
  const names = (repo: GiteeRepo) => repoOwner(repo).toLowerCase() === owner && repoName(repo).toLowerCase() === name;
  if (!owner || !name || names(raw)) return project;
  if (raw.fork && raw.parent && names(raw.parent)) return mapProject(call, raw.parent);
  throw new CallError(`${owner}/${name} is not in this project's repository network`, 404, 'NOT_IN_NETWORK');
};

const contentPath = (repo: { owner: string; name: string }, filePath: string): string => {
  const segments = filePath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) throw new CallError(`"${filePath}" is not a file path`, 400);
  return `${repoPath(repo)}/contents/${segments.map(seg).join('/')}`;
};

// TODO-verify: Gitee answers GET /contents/{path}?ref= with base64 JSON; the
// /raw/{path} endpoint answers 401 for anonymous probes but should work with
// the host-injected token. base64 decode is what the public API verifies.
const readRepoFile = async (call: Call, repo: { owner: string; name: string }, filePath: string, ref: string): Promise<string> => {
  const { data } = await api<GiteeContent>(call, 'GET', contentPath(repo, filePath), { query: { ref } });
  if (data.type && data.type !== 'file') throw new CallError(`"${filePath}" is not a file`, 400);
  if (typeof data.content === 'string' && data.encoding === 'base64') return Buffer.from(data.content.replace(/\s+/g, ''), 'base64').toString('utf8');
  return '';
};

const mapChangedFile = (raw: GiteeFile): MappedFile => {
  const patch = raw.patch ?? {};
  const path = patch.new_path ?? raw.filename ?? '';
  const status = patch.new_file ? 'added' : patch.deleted_file ? 'removed' : patch.renamed_file ? 'renamed' : 'modified';
  const file: MappedFile = { path, status };
  const additions = Number(raw.additions ?? 0) || 0;
  const deletions = Number(raw.deletions ?? 0) || 0;
  file.additions = additions;
  file.deletions = deletions;
  file.changes = additions + deletions;
  if (patch.diff) file.patch = patch.diff;
  return file;
};

// Split a unified diff into per-file patches keyed by the new path, keeping
// the "diff --git" headers. Ported from the SDK example provider.
const splitUnifiedDiff = (diff: string): Map<string, string> => {
  const patches = new Map<string, string>();
  if (!diff) return patches;
  const chunks = diff.split(/^(?=diff --git )/m).filter((chunk) => chunk.trim() !== '');
  for (const chunk of chunks) {
    const lines = chunk.split('\n');
    let path: string | null = null;
    for (const line of lines) {
      const plus = /^\+\+\+ b\/(.+?)(?:\t|$)/.exec(line);
      if (plus) { path = plus[1]; break; }
    }
    if (path === null) for (const line of lines) {
      const minus = /^--- a\/(.+?)(?:\t|$)/.exec(line);
      if (minus) { path = minus[1]; break; }
    }
    if (path === null) for (const line of lines) {
      const rename = /^rename to (.+)$/.exec(line);
      if (rename) { path = rename[1].trim(); break; }
    }
    if (path === null) {
      const header = /^diff --git a\/(.+) b\/(.+)$/.exec(lines[0] ?? '');
      if (header) path = header[2];
    }
    if (path !== null) patches.set(path.trim(), chunk);
  }
  return patches;
};

const readChangedFiles = async (call: Call, repo: string, number: number): Promise<GiteeFile[]> => {
  const files: GiteeFile[] = [];
  for (let page = 1; page <= FILE_SCAN_PAGES; page += 1) {
    const { data, total } = await api<GiteeFile[]>(call, 'GET', `${repo}/pulls/${number}/files`, {
      query: { page: String(page), per_page: String(SCAN_SIZE) },
    });
    files.push(...data);
    if (data.length < SCAN_SIZE || (total !== null && files.length >= total)) return files;
  }
  throw new CallError(`The pull request changes more files than this Git host reads (${FILE_SCAN_PAGES * SCAN_SIZE})`, 502, 'SCAN_LIMIT');
};

// Gitee's .diff endpoint could not be verified (a probe answered with the PR
// JSON instead of a diff); when it does not look like a diff, assemble the
// patch from the per-file `patch.diff` texts.
const readPullPatch = async (call: Call, repo: string, number: number, files: GiteeFile[]): Promise<string> => {
  try {
    const body = await apiText(call, `${repo}/pulls/${number}.diff`);
    if (body.includes('diff --git') || body.trim() === '') return body;
  } catch {
    // Fall through to the per-file assembly.
  }
  return files.map((file) => file.patch?.diff ?? '').filter(Boolean).join('\n');
};

const COMMIT_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

const branchRepoId = (ref: GiteeBranchRef): number | undefined => ref.repo_id ?? ref.repo?.id;

const findBranchPull = async (call: Call, repo: GiteeRepo, branch: string): Promise<GiteePull | null> => {
  const base = repoPath({ owner: repoOwner(repo), name: repoName(repo) });
  const matches = (pull: GiteePull) => pull.head.ref === branch && String(branchRepoId(pull.head) ?? '') === String(repo.id);
  for (let page = 1; page <= STATUS_SCAN_PAGES; page += 1) {
    const { data } = await api<GiteePull[]>(call, 'GET', `${base}/pulls`, {
      query: { state: 'open', page: String(page), per_page: String(SCAN_SIZE) },
    });
    const open = data.find(matches);
    if (open) return open;
    if (data.length < SCAN_SIZE) break;
  }
  const settled: GiteePull[] = [];
  for (const state of ['closed', 'merged'] as const) {
    const { data } = await api<GiteePull[]>(call, 'GET', `${base}/pulls`, {
      query: { state, page: '1', per_page: String(SCAN_SIZE) },
    });
    settled.push(...data.filter(matches));
  }
  return settled.reduce<GiteePull | null>((newest, pull) => (!newest || pull.number > newest.number ? pull : newest), null);
};

type Handler = (call: Call, input: Input, request: SourceControlProviderRequest) => Promise<SourceControlJson>;

const unsupported: Handler = async (_call, _input, request) => { throw new CallError(`${request.method} is not something this Git host offers`, 501, 'UNSUPPORTED'); };

const handlers = {
  // No login flow is declared (token only), so there is no auth.status; no
  // review model maps to Gitee, so reviewState is not offered.
  'auth.status': unsupported,
  reviewState: unsupported,
  'auth.verify': async (call): Promise<SourceControlJson> => {
    const { data } = await api<GiteeUser>(call, 'GET', '/user');
    const user: SourceControlForgeUser = { id: String(data.id), login: data.login };
    if (data.name) user.name = data.name;
    if (data.email) user.email = data.email;
    if (data.avatar_url) user.avatarUrl = data.avatar_url;
    return { user };
  },

  // The probe handle carries no token: Gitee answers 401 (not 404) at
  // /api/v5/user, which is how a Gitee origin is recognized. Gitea and
  // GitHub-shaped forges answer 404 under /api/v5.
  'auth.probe': async (call): Promise<SourceControlProbeData> => {
    try {
      await api(call, 'GET', '/user');
      return { supported: true };
    } catch (error) {
      if (error instanceof CallError && error.status === 404) return { supported: false, message: 'This server does not answer the Gitee v5 API.' };
      if (error instanceof CallError && error.status === 401) return { supported: true };
      throw error;
    }
  },

  changeRequestStatus: async (call, input): Promise<SourceControlJson> => {
    const { raw, project } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'));
    const branch = text(input, 'branch');
    const found = await findBranchPull(call, raw, branch);
    const status: ChangeRequestStatus = {
      identity: call.identity,
      project,
      branch,
      changeRequest: found ? mapPull(call, found, project) : null,
      ci: null,
      resolvedRemoteName: text(input, 'remote') || null,
      defaultBranch: raw.default_branch ?? null,
    };
    if (found) status.canMerge = pullState(found) === 'open' && found.mergeable === true;
    return status;
  },

  listChangeRequests: async (call, input): Promise<SourceControlJson> => {
    const { project } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'));
    const page = integer(input, 'page') || 1;
    const state = text(input, 'state');
    const { data, total } = await api<GiteePull[]>(call, 'GET', `${repoPath(project)}/pulls`, { query: pageQuery(page, state) });
    const items = data.map((pull) => mapPull(call, pull, project));
    return { items, page, hasMore: hasMore(page, data.length, total) };
  },

  // Gitee issue numbers are strings (e.g. "I6WFXA"), which the
  // source-control issue DTO cannot carry, so the issues facet is not
  // declared and these methods answer 501.
  listIssues: unsupported,
  getIssue: unsupported,
  issueComments: unsupported,

  changeRequestContext: async (call, input): Promise<SourceControlJson> => {
    const { project } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'), selectorOf(input, 'project'));
    const number = integer(input, 'number'), repo = repoPath(project), includeDiff = input.includeDiff === true;
    const [raw, { data: comments }, files] = await Promise.all([
      readPull(call, project, number),
      api<GiteeComment[]>(call, 'GET', `${repo}/pulls/${number}/comments`),
      includeDiff ? readChangedFiles(call, repo, number) : Promise.resolve([] as GiteeFile[]),
    ]);
    const pull = mapPull(call, raw, project);
    const diff = includeDiff ? await readPullPatch(call, repo, number, files) : '';
    const patches = splitUnifiedDiff(diff);
    const changed = files.map((file) => {
      const mapped = mapChangedFile(file);
      const patch = patches.get(mapped.path);
      if (patch) mapped.patch = patch;
      return mapped;
    });
    return {
      identity: call.identity,
      project,
      changeRequest: pull,
      issueComments: comments.map((comment) => mapComment(call, comment, pull.url)),
      reviewComments: [],
      files: changed,
      diff,
      ci: null,
    };
  },

  projectUpstream: async (call, input): Promise<SourceControlJson> => {
    const { raw } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'));
    const parent = raw.fork && raw.parent ? mapProject(call, raw.parent) : null;
    return { identity: call.identity, isFork: Boolean(parent), upstream: parent };
  },

  projectBranches: async (call, input): Promise<SourceControlJson> => {
    const selector = selectorOf(input, 'project');
    if (!selector) throw new CallError('project is required', 400);
    const names: string[] = [];
    for (let page = 1; page <= STATUS_SCAN_PAGES; page += 1) {
      const { data } = await api<GiteeBranch[]>(call, 'GET', `${repoPath(selector)}/branches`, {
        query: { page: String(page), per_page: String(SCAN_SIZE) },
      });
      names.push(...data.map((branch) => branch.name));
      if (data.length < SCAN_SIZE) return names;
    }
    return names;
  },

  // Gitee colors are already hex without '#'.
  listLabels: async (call, input): Promise<SourceControlJson> => {
    const selector = selectorOf(input, 'project');
    if (!selector) throw new CallError('project is required', 400);
    const { data } = await api<GiteeLabel[]>(call, 'GET', `${repoPath(selector)}/labels`, { query: { per_page: String(SCAN_SIZE) } });
    return data.map((label) => ({ name: label.name, ...(label.color ? { color: label.color } : {}) }));
  },

  // Candidate testers (reviewers). Assignee candidates come from the
  // collaborators endpoint.
  listReviewerCandidates: async (call, input): Promise<SourceControlJson> => {
    const selector = selectorOf(input, 'project');
    if (!selector) throw new CallError('project is required', 400);
    const role = text(input, 'role');
    let users: GiteeUser[] = [];
    if (role !== 'assignee') {
      try {
        users = (await api<GiteeUser[]>(call, 'GET', `${repoPath(selector)}/pulls/option_testers`)).data;
      } catch (error) {
        if (!(error instanceof CallError) || error.status !== 404) throw error;
        users = [];
      }
    }
    if (users.length === 0) users = (await api<GiteeUser[]>(call, 'GET', `${repoPath(selector)}/collaborators`)).data;
    return users.map((user) => ({ id: String(user.id), login: user.login, ...(user.avatar_url ? { avatarUrl: user.avatar_url } : {}) }));
  },

  readChangeRequestPatch: async (call, input): Promise<SourceControlJson> => {
    const project = await changeRequestRepo(call, input);
    const number = integer(input, 'number');
    const files = await readChangedFiles(call, repoPath(project), number);
    const patch = await readPullPatch(call, repoPath(project), number, files);
    return { patch, meta: { owner: project.owner, repo: project.name, number } };
  },

  readChangeRequestFile: async (call, input): Promise<SourceControlJson> => {
    const project = await changeRequestRepo(call, input);
    const pull = await readPull(call, project, integer(input, 'number'));
    // TODO-verify: Gitee does not expose a merge base on the PR DTO; the
    // original side is read at the base branch sha.
    const baseSha = pull.base.sha;
    const headSha = pull.head.sha;
    if (!COMMIT_SHA.test(baseSha) || !COMMIT_SHA.test(headSha)) throw new CallError('The forge returned invalid pull request refs', 502);
    const path = text(input, 'path');
    const status = text(input, 'status');
    const [original, modified] = await Promise.all([
      status === 'A' ? '' : readRepoFile(call, project, text(input, 'previousPath') || path, baseSha),
      status === 'D' ? '' : readRepoFile(call, project, path, headSha),
    ]);
    return { original, modified };
  },

  liveSummaries: async (call, input): Promise<SourceControlJson> => {
    const refsOf = (key: string): { owner: string; repo: string; number: number }[] => {
      const value = input[key];
      return (Array.isArray(value) ? value : []).flatMap((ref) => {
        if (Object(ref) !== ref || Array.isArray(ref) || ref === null) return [];
        const object: Input = Object(ref);
        const owner = text(object, 'owner');
        const repo = text(object, 'repo');
        const number = integer(object, 'number');
        return owner && repo && number ? [{ owner, repo, number }] : [];
      });
    };
    const skipUnknown = async <T>(task: () => Promise<T>): Promise<T | null> => {
      try {
        return await task();
      } catch (error) {
        if (error instanceof CallError && error.status === 401) throw error;
        return null;
      }
    };
    const summaries = await Promise.all(refsOf('refs').map((ref) => skipUnknown(async () => {
      const pull = await readPull(call, { owner: ref.owner, name: ref.repo }, ref.number);
      const state = pullState(pull);
      return {
        owner: ref.owner, repo: ref.repo, number: pull.number, state,
        draft: pull.draft === true || WIP.test(pull.title), title: pull.title,
        mergeable: state === 'open' && pull.mergeable !== undefined ? pull.mergeable : null,
        mergeableState: state === 'open' && pull.mergeable !== undefined ? (pull.mergeable ? 'clean' : 'dirty') : null,
        checks: null,
        headSha: pull.head.sha,
        base: pull.base.ref,
      };
    })));
    // Gitee issue numbers are strings, so integer issue refs cannot be
    // answered; items the forge cannot answer are left out of the batch.
    return { summaries: summaries.filter((item) => item !== null), issueSummaries: [] };
  },

  readChangeRequestHead: async (call, input): Promise<SourceControlJson> => {
    const { project } = await resolveRepo(call, text(input, 'directory'), text(input, 'remote'));
    const pull = await readPull(call, project, integer(input, 'number'));
    return { project: compact(project), headSha: pull.head.sha.toLowerCase(), headBranch: pull.head.ref, headOwner: repoOwner(pull.head.repo) || project.owner };
  },

  resolveChangeRequestSource: async (call, input): Promise<SourceControlJson> => {
    const target = selectorOf(input, 'project');
    if (!target) throw new CallError('project is required', 400);
    const pull = await readPull(call, target, integer(input, 'number'));
    const expected = text(input, 'expectedHeadSha').toLowerCase();
    if (pull.head.sha.toLowerCase() !== expected) throw new CallError('The pull request head changed', 409, 'SOURCE_CONTROL_CHANGE_REQUEST_STALE');
    const targetProject = mapProject(call, pull.base.repo ?? (await api<GiteeRepo>(call, 'GET', repoPath(target))).data);
    const headProject = pull.head.repo ? mapProject(call, pull.head.repo) : targetProject;
    return {
      sourceProject: compact(headProject),
      targetProject: compact(targetProject),
      classification: headProject.id === targetProject.id ? 'same-repository' : 'contributor-fork',
      headSha: expected,
      headRef: `refs/heads/${pull.head.ref}`,
      endpoint: headProject.cloneUrl ?? `${headProject.url}.git`,
    };
  },

  'mutation.resolveTarget': async (call, input): Promise<SourceControlJson> => resolveTarget(call, input),
  'mutation.perform': async (call, input): Promise<SourceControlJson> => perform(call, input),
  'mutation.reconcile': async (call, input): Promise<SourceControlJson> => reconcile(call, input),
} satisfies Record<SourceControlProviderMethod, Handler>;

type ProviderTarget = { repoId: number; owner: string; name: string; number?: number; sourceRepoId?: number; sourceOwner?: string };

const TARGET_KEYS = ['number', 'head', 'base', 'headSha'] as const;

const mutationTarget = (
  context: Input,
  project: Project,
  fields: Partial<Pick<SourceControlMutationTarget, (typeof TARGET_KEYS)[number]>>,
): SourceControlMutationTarget => {
  const target: SourceControlMutationTarget = {
    repositoryId: text(context, 'repositoryId'),
    bindingRevision: integer(context, 'bindingRevision'),
    primaryRemote: text(context, 'primaryRemote'),
    project: compact(project),
  };
  for (const key of TARGET_KEYS) {
    const value = fields[key];
    if (value === undefined) continue;
    if (key === 'number') target.number = Number(value);
    else target[key] = String(value);
  }
  return target;
};

const asJson = (resolution: SourceControlMutationResolution): SourceControlJsonObject => ({
  providerTarget: resolution.providerTarget,
  target: { ...resolution.target, project: { ...resolution.target.project } },
});

const resolveHeadSource = async (call: Call, directory: string, primaryRemote: string, target: GiteeRepo, normalized: Input): Promise<GiteeRepo> => {
  const remote = text(normalized, 'remote');
  if (remote && remote !== primaryRemote) {
    throw new CallError(`Pull requests open on the bound remote "${primaryRemote}", not "${remote}"`, 409, 'SOURCE_CONTROL_MUTATION_REMOTE_MISMATCH');
  }
  const headRemote = text(normalized, 'headRemote');
  if (!headRemote || headRemote === primaryRemote) return target;
  const { raw: head } = await resolveRepo(call, directory, headRemote);
  if (head.id !== target.id && head.parent?.id !== target.id) {
    throw new CallError(
      `The remote "${headRemote}" is neither ${repoOwner(target)}/${repoName(target)} nor a fork of it on this forge`,
      409,
      'SOURCE_CONTROL_MUTATION_REMOTE_MISMATCH',
    );
  }
  return head;
};

const resolveTarget = async (call: Call, input: Input): Promise<SourceControlJson> => {
  const context = objectOf(input, 'context');
  const expected = objectOf(context, 'target');
  const kind = text(input, 'kind');
  const replayOf = objectOf(input, 'replayOf');
  const primaryRemote = text(context, 'primaryRemote');
  const { raw, project } = await resolveRepo(call, text(context, 'directory'), primaryRemote);
  const providerTarget: ProviderTarget = { repoId: raw.id, owner: project.owner, name: project.name };
  if (kind === 'change-request-create') {
    const source = await resolveHeadSource(call, text(context, 'directory'), primaryRemote, raw, objectOf(input, 'input'));
    return asJson({
      providerTarget: { ...providerTarget, sourceRepoId: source.id, sourceOwner: repoOwner(source) },
      target: mutationTarget(context, project, { head: text(expected, 'head'), base: text(expected, 'base') }),
    });
  }
  const replayTarget = objectOf(replayOf, 'target');
  const number = integer(replayTarget, 'number') || integer(expected, 'number');
  if (!number) throw new CallError('target number is required', 400, 'INVALID_SOURCE_CONTROL_MUTATION_CONTEXT');
  if (Object.keys(replayTarget).length > 0) {
    return { providerTarget: { ...providerTarget, number }, target: replayTarget };
  }
  const pull = await readPull(call, project, number);
  for (const [key, actual] of [['head', pull.head.ref], ['base', pull.base.ref], ['headSha', pull.head.sha]] as const) {
    const wanted = text(expected, key);
    if (wanted && wanted !== actual) throw new CallError(`The pull request ${key} changed`, 409, 'SOURCE_CONTROL_MUTATION_TARGET_MISMATCH');
  }
  return asJson({
    providerTarget: { ...providerTarget, number },
    target: mutationTarget(context, project, { number, head: pull.head.ref, base: pull.base.ref, headSha: pull.head.sha }),
  });
};

type Resolved = { providerTarget: ProviderTarget; target: Input };

const readResolved = (input: Input): Resolved => {
  const resolved = objectOf(input, 'resolved');
  const providerTarget = objectOf(resolved, 'providerTarget');
  return {
    providerTarget: {
      repoId: integer(providerTarget, 'repoId'),
      owner: text(providerTarget, 'owner'),
      name: text(providerTarget, 'name'),
      number: integer(providerTarget, 'number') || undefined,
      sourceRepoId: integer(providerTarget, 'sourceRepoId') || undefined,
      sourceOwner: text(providerTarget, 'sourceOwner') || undefined,
    },
    target: objectOf(resolved, 'target'),
  };
};

// Gitee comment objects carry the owning item under `target`. When that is
// missing, membership is verified by listing the pull request's comments.
const itemCommentPath = async (call: Call, providerTarget: ProviderTarget, commentId: string): Promise<string> => {
  const path = `${repoPath(providerTarget)}/pulls/comments/${seg(commentId)}`;
  const { data } = await api<GiteeComment>(call, 'GET', path);
  const target = data.target;
  if (target && target.pull_request != null && Number(target.pull_request.number) === providerTarget.number) return path;
  if (providerTarget.number) {
    const { data: list } = await api<GiteeComment[]>(call, 'GET', `${repoPath(providerTarget)}/pulls/${providerTarget.number}/comments`);
    if (list.some((comment) => String(comment.id) === String(commentId))) return path;
  }
  throw new CallError('The comment is not on this pull request', 409, 'SOURCE_CONTROL_MUTATION_TARGET_INVALID');
};

// Gitee merge methods: merge → default, squash → {squash: true},
// rebase → {merge_method: 'rebase'}. TODO-verify: body parameters follow the
// published v5 docs (docs.gitcode.com mirror); the merge endpoint itself was
// route-verified.
const mergePayload = (method: string): Record<string, unknown> => {
  if (method === 'squash') return { squash: true };
  if (method === 'rebase') return { merge_method: 'rebase' };
  return {};
};

const nameList = (normalized: Input): string[] => {
  const value = normalized.names;
  return (Array.isArray(value) ? value : []).map(String).filter(Boolean);
};

const perform = async (call: Call, input: Input): Promise<SourceControlMutationResult> => {
  const kind = text(input, 'kind');
  const normalized = objectOf(input, 'input');
  const { providerTarget, target } = readResolved(input);
  const repo = repoPath(providerTarget);
  switch (kind) {
    case 'change-request-create': {
      const sourceRepoId = providerTarget.sourceRepoId ?? providerTarget.repoId;
      const fork = sourceRepoId !== providerTarget.repoId;
      const head = text(target, 'head');
      // Gitee has no draft flag on PR create; WIP titles block merging.
      const title = normalized.draft === true ? `WIP: ${text(normalized, 'title')}` : text(normalized, 'title');
      const payload: Record<string, unknown> = {
        // Cross-repo (fork) PRs name the head "username:branch".
        head: fork ? `${providerTarget.sourceOwner}:${head}` : head, base: text(target, 'base'), title,
      };
      const body = text(normalized, 'body');
      if (body) payload.body = body;
      const { data } = await api<GiteePull>(call, 'POST', `${repo}/pulls`, { body: payload });
      if (branchRepoId(data.base) !== providerTarget.repoId || branchRepoId(data.head) !== sourceRepoId) {
        throw new CallError('The forge opened the pull request somewhere other than asked', 502);
      }
      return { number: data.number };
    }
    case 'change-request-update': {
      const payload: Record<string, unknown> = { title: text(normalized, 'title') };
      if (Object.hasOwn(normalized, 'body')) payload.body = text(normalized, 'body');
      await api(call, 'PATCH', `${repo}/pulls/${providerTarget.number}`, { body: payload });
      return {};
    }
    case 'change-request-merge': {
      const headSha = text(target, 'headSha');
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      if (headSha && pull.head.sha !== headSha) {
        throw new CallError('The pull request head changed', 409, 'SOURCE_CONTROL_MUTATION_TARGET_MISMATCH');
      }
      if (pullState(pull) !== 'open') throw new CallError('The pull request is not open', 409, 'SOURCE_CONTROL_MUTATION_TARGET_MISMATCH');
      await api(call, 'PUT', `${repo}/pulls/${providerTarget.number}/merge`, { body: mergePayload(text(normalized, 'method') || 'merge') });
      const merged = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return { merged: pullState(merged) === 'merged' };
    }
    case 'change-request-comment':
      await api(call, 'POST', `${repo}/pulls/${providerTarget.number}/comments`, { body: { body: text(normalized, 'body') } });
      return {};
    case 'change-request-comment-update':
      await api(call, 'PATCH', await itemCommentPath(call, providerTarget, text(normalized, 'commentId')), { body: { body: text(normalized, 'body') } });
      return {};
    case 'change-request-comment-delete':
      await api(call, 'DELETE', await itemCommentPath(call, providerTarget, text(normalized, 'commentId')));
      return {};
    case 'change-request-state': {
      // TODO-verify: Gitee documents PATCH /pulls/{n} for title/body; the
      // state field is assumed to ride along.
      const state = text(normalized, 'state');
      const { data } = await api<GiteePull>(call, 'PATCH', `${repo}/pulls/${providerTarget.number}`, { body: { state } });
      if (pullState(data) !== state) throw new CallError('The forge did not change the state', 502);
      return { state };
    }
    case 'change-request-labels': {
      // TODO-verify: PUT /pulls/{n}/labels replaces the whole label set
      // with a JSON array of names (documented).
      await api(call, 'PUT', `${repo}/pulls/${providerTarget.number}/labels`, { body: nameList(normalized) });
      return {};
    }
    case 'change-request-reviewers': {
      // Gitee "testers" are added and removed in separate calls, so the
      // whole-set semantics are computed against the current list.
      const wanted = nameList(normalized).map((name) => name.toLowerCase());
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.testers ?? []).map((user) => user.login);
      const added = wanted.filter((name) => !current.some((login) => login.toLowerCase() === name));
      const removed = current.filter((login) => !wanted.some((name) => name === login.toLowerCase()));
      if (added.length) await api(call, 'POST', `${repo}/pulls/${providerTarget.number}/testers`, { body: { testers: added.join(',') } });
      if (removed.length) await api(call, 'DELETE', `${repo}/pulls/${providerTarget.number}/testers`, { body: { testers: removed.join(',') } });
      return {};
    }
    default:
      throw new CallError(`${kind} is not something this Git host offers`, 501, 'UNSUPPORTED');
  }
};

const NOT_APPLIED: SourceControlReconcileData = { state: 'failed', result: { failureStatus: 409, failureCode: 'SOURCE_CONTROL_MUTATION_NOT_APPLIED' } };

const sameSet = (left: string[], right: string[]): boolean => {
  const a = left.map((value) => value.toLowerCase()).sort();
  const b = right.map((value) => value.toLowerCase()).sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
};

const reconcile = async (call: Call, input: Input): Promise<SourceControlReconcileData> => {
  const kind = text(input, 'kind');
  const normalized = objectOf(input, 'input');
  const { providerTarget, target } = readResolved(input);
  const repo = repoPath(providerTarget);
  switch (kind) {
    case 'change-request-create': {
      const sourceRepoId = providerTarget.sourceRepoId ?? providerTarget.repoId;
      const { data } = await api<GiteePull[]>(call, 'GET', `${repo}/pulls`, { query: { state: 'all', page: '1', per_page: String(SCAN_SIZE) } });
      const matches = data.filter((pull) => pull.head.ref === text(target, 'head') && pull.base.ref === text(target, 'base')
        && branchRepoId(pull.head) === sourceRepoId && branchRepoId(pull.base) === providerTarget.repoId);
      return matches.length === 1 ? { state: 'succeeded', result: { number: matches[0].number } } : { state: 'outcome-unknown' };
    }
    case 'change-request-update': {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const landed = pull.title === text(normalized, 'title') && (!Object.hasOwn(normalized, 'body') || (pull.body ?? '') === text(normalized, 'body'));
      return landed ? { state: 'succeeded', result: {} } : { state: 'outcome-unknown' };
    }
    case 'change-request-merge': {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return pullState(pull) === 'merged' ? { state: 'succeeded', result: { merged: true } } : NOT_APPLIED;
    }
    case 'change-request-state': {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return pullState(pull) === text(normalized, 'state') ? { state: 'succeeded', result: { state: pullState(pull) } } : NOT_APPLIED;
    }
    case 'change-request-labels': {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.labels ?? []).map((label) => label.name);
      return sameSet(current, nameList(normalized)) ? { state: 'succeeded', result: {} } : NOT_APPLIED;
    }
    case 'change-request-reviewers': {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.testers ?? []).map((user) => user.login);
      return sameSet(current, nameList(normalized)) ? { state: 'succeeded', result: {} } : NOT_APPLIED;
    }
    default:
      // Comments cannot be re-identified after the fact.
      return { state: 'outcome-unknown' };
  }
};

const failureOf = (error: Error): SourceControlProviderError => {
  const message = error.message.slice(0, SOURCE_CONTROL_PROVIDER_ERROR_MESSAGE_MAX) || 'Unexpected failure';
  if (error instanceof SourceControlForgeError) return { message, status: 502, code: 'FORGE_UNREACHABLE' };
  if (!(error instanceof CallError)) return { message, status: 500 };
  const failure: SourceControlProviderError = { message, status: error.status };
  if (error.code) failure.code = error.code;
  return failure;
};

const answer = async (request: SourceControlProviderRequest): Promise<SourceControlProviderResult> => {
  if (!request.session) return { ok: false, error: { message: 'Every call to this Git host needs a session', status: 400 } };
  const call: Call = { session: request.session, identity: { provider: request.provider, instance: request.session.instance } };
  try {
    return { ok: true, data: await handlers[request.method](call, request.input, request) };
  } catch (error) {
    return { ok: false, error: failureOf(error instanceof Error ? error : new Error(String(error))) };
  }
};

const send = (response: http.ServerResponse, status: number, body: SourceControlProviderResult | { error: string } | { ok: true }) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};

const server = http.createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${serviceToken}`) {
    send(response, 401, { error: 'unauthorized' });
    return;
  }
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (request.method === 'GET' && path === '/health') {
    send(response, 200, { ok: true });
    return;
  }
  if (request.method !== 'POST' || path !== SOURCE_CONTROL_PROVIDER_PATH) {
    send(response, 404, { error: 'not found' });
    return;
  }
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    const call = readSourceControlProviderRequest(Buffer.concat(chunks).toString('utf8'));
    if (!call) {
      send(response, 400, { error: 'not a source-control call' });
      return;
    }
    answer(call).then((result) => send(response, 200, result), () => send(response, 500, { error: 'unexpected failure' }));
  });
});

server.listen(port, '127.0.0.1');
