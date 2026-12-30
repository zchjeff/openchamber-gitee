import { createServer, type Server } from 'node:http';

// A fake Gitee API v5 forge for tests: the same paths, auth, filters, and
// page-based pagination the real https://gitee.com/api/v5 serves (a page
// shorter than per_page means the stream is exhausted, like Gitee). Issue
// numbers are unique across the whole instance, like Gitee's.

export const MAX_PER_PAGE = 100;

export type FakeUser = { id: number; login: string; name: string; avatar_url: string };

export type FakeNote = { id: number; body: string; user: FakeUser; created_at: string };

export type FakeLabel = { id: number; name: string; color: string };

export type FakeIssue = {
  id: number;
  number: string;
  state: 'open' | 'progressing' | 'closed' | 'rejected';
  issue_state: string;
  issue_type: string;
  title: string;
  body: string;
  user: FakeUser;
  assignee: FakeUser | null;
  labels: FakeLabel[];
  created_at: string;
  updated_at: string;
  plan_started_at: string | null;
  deadline: string | null;
  scheduled_time: number | null;
  priority: number;
  parent_id: number | null;
  depth: number;
  notes: FakeNote[];
};

export type FakeRepo = {
  owner: string;
  path: string;
  name: string;
  human_name: string;
  issues: FakeIssue[];
  private?: boolean;
  description?: string | null;
  html_url?: string;
};

export type FakeRequestLog = {
  method: string;
  path: string;
  query: string;
  authorization: string;
};

export type FakeEnterprise = {
  path: string;
  name: string;
  repoPath: string;
  repoName: string;
  issues: FakeIssue[];
};

export type FakeGitee = {
  origin: string;
  token: string;
  state: {
    account: FakeUser;
    repos: FakeRepo[];
    enterprises: FakeEnterprise[];
    /** Every issue in the instance, whatever container it belongs to. */
    findIssue: (number: string) => FakeIssue | undefined;
    notesOf: (number: string) => FakeNote[];
    lastPatch: { path: string; body: Record<string, string> } | null;
    lastCommentPost: { path: string; body: string } | null;
    lastIssueCreate: { path: string; body: Record<string, string> } | null;
    /** Every request answered by the forge, including refused (401) ones. */
    requests: FakeRequestLog[];
  };
  close: () => Promise<void>;
};

const ISSUE_STATE: Record<FakeIssue['state'], string> = {
  open: '待办的',
  progressing: '进行中',
  closed: '已完成',
  rejected: '已拒绝',
};

const issueJson = (issue: FakeIssue, repository: { namespace: { path: string }; path: string; name: string; full_name: string; human_name: string; html_url: string }) => ({
  id: issue.id,
  number: issue.number,
  state: issue.state,
  issue_state: issue.issue_state,
  issue_state_detail: { id: issue.id, title: issue.issue_state, color: '#333333' },
  issue_type: issue.issue_type,
  issue_type_detail: { id: 1, title: issue.issue_type, ident: '', color: '#00A0E9', is_system: true },
  title: issue.title,
  body: issue.body,
  body_html: null,
  user: { ...issue.user },
  assignee: issue.assignee ? { ...issue.assignee } : null,
  collaborators: [],
  repository,
  milestone: null,
  program: null,
  security_hole: false,
  cve_id: null,
  labels: issue.labels.map((label) => ({ ...label })),
  created_at: issue.created_at,
  updated_at: issue.updated_at,
  plan_started_at: issue.plan_started_at,
  finished_at: null,
  deadline: issue.deadline,
  scheduled_time: issue.scheduled_time,
  comments: issue.notes.length,
  priority: issue.priority,
  parent_id: issue.parent_id,
  depth: issue.depth,
  branch: null,
  html_url: `https://gitee.com/${repository.namespace.path}/${repository.path}/issues/${issue.number}`,
});

export const startFakeGitee = async (options: { token: string }): Promise<FakeGitee> => {
  const { token } = options;

  const mona: FakeUser = { id: 1001, login: 'mona', name: 'Mona Gitee', avatar_url: 'https://gitee.com/assets/mona.png' };
  const kettle: FakeUser = { id: 1002, login: 'kettle', name: 'Octo Kettle', avatar_url: 'https://gitee.com/assets/kettle.png' };

  const teaRepo: FakeRepo = { owner: 'octo', path: 'tea', name: 'tea', human_name: 'Tea Board', description: 'Tea timer firmware and recipes', issues: [
    {
      id: 101, number: 'I1T', state: 'open', issue_state: '待办的', issue_type: '任务',
      title: 'Steep timer loses a second each minute',
      body: 'Over a ten minute steep the timer ends nine seconds early. The interval is 999 ms.',
      user: mona, assignee: mona, labels: [{ id: 1, name: 'bug', color: '#e5484d' }],
      created_at: '2026-11-01T10:00:00+08:00', updated_at: '2026-11-02T10:00:00+08:00',
      plan_started_at: '2026-12-01T00:00:00+08:00', deadline: '2026-12-20T00:00:00+08:00', scheduled_time: 5,
      priority: 3, parent_id: null, depth: 1,
      notes: [{ id: 1, body: 'Reproduced with the kitchen clock.', user: kettle, created_at: '2026-11-02T09:10:00+08:00' }],
    },
    {
      id: 102, number: 'I2T', state: 'progressing', issue_state: '进行中', issue_type: '缺陷',
      title: 'Kettle whistles in the wrong key', body: 'The whistle is a half step flat.',
      user: mona, assignee: mona, labels: [{ id: 1, name: 'bug', color: '#e5484d' }],
      created_at: '2026-11-03T10:00:00+08:00', updated_at: '2026-11-03T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 4, parent_id: null, depth: 1, notes: [],
    },
    {
      id: 103, number: 'I3T', state: 'closed', issue_state: '已完成', issue_type: '需求（问题或诉求）',
      title: 'Pantry shelf for the tea boxes', body: 'A second shelf would free a drawer.',
      user: mona, assignee: kettle, labels: [],
      created_at: '2026-11-04T10:00:00+08:00', updated_at: '2026-11-05T10:00:00+08:00',
      plan_started_at: '2026-11-10T00:00:00+08:00', deadline: '2026-11-15T00:00:00+08:00', scheduled_time: 2,
      priority: 2, parent_id: null, depth: 1, notes: [],
    },
    {
      id: 104, number: 'I4T', state: 'open', issue_state: '待办的', issue_type: '任务',
      title: 'kettle descaling schedule', body: 'Every four weeks, per the manual.',
      user: mona, assignee: null, labels: [],
      created_at: '2026-11-06T10:00:00+08:00', updated_at: '2026-11-06T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 0, parent_id: 105, depth: 2, notes: [],
    },
    {
      id: 105, number: 'I5T', state: 'open', issue_state: '待办的', issue_type: '任务',
      title: 'Tea maintenance program', body: 'Collect the maintenance chores under one parent.',
      user: mona, assignee: mona, labels: [],
      created_at: '2026-11-07T10:00:00+08:00', updated_at: '2026-11-07T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 1, parent_id: null, depth: 1, notes: [],
    },
    {
      id: 106, number: 'I6T', state: 'rejected', issue_state: '已拒绝', issue_type: '任务',
      title: 'Chai experiment', body: 'Out of scope for this pantry.',
      user: mona, assignee: null, labels: [],
      created_at: '2026-11-08T10:00:00+08:00', updated_at: '2026-11-08T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 2, parent_id: null, depth: 1, notes: [],
    },
  ] };

  const opsRepo: FakeRepo = { owner: 'octo', path: 'ops', name: 'ops', human_name: 'Operations', private: true, description: 'Operations runbooks', issues: [
    {
      id: 201, number: 'I1O', state: 'open', issue_state: '待办的', issue_type: '任务',
      title: 'Rotate the pantry keys', body: 'Quarterly rotation, one spare in the drawer.',
      user: mona, assignee: kettle, labels: [],
      created_at: '2026-11-09T10:00:00+08:00', updated_at: '2026-11-09T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 2, parent_id: null, depth: 1, notes: [],
    },
  ] };

  const acme: FakeEnterprise = { path: 'acme', name: 'Acme Inc', repoPath: 'site', repoName: 'acme-site', issues: [
    {
      id: 301, number: 'I1E', state: 'open', issue_state: '待办的', issue_type: '缺陷',
      title: 'Site kettle leaks', body: 'A drip every minute from the seal.',
      user: kettle, assignee: mona, labels: [],
      created_at: '2026-11-10T10:00:00+08:00', updated_at: '2026-11-10T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 3, parent_id: null, depth: 1, notes: [],
    },
    {
      id: 302, number: 'I2E', state: 'progressing', issue_state: '进行中', issue_type: '任务',
      title: 'Rotate the kettle keys', body: 'The same keys, but on the enterprise side.',
      user: kettle, assignee: kettle, labels: [],
      created_at: '2026-11-11T10:00:00+08:00', updated_at: '2026-11-11T10:00:00+08:00',
      plan_started_at: null, deadline: null, scheduled_time: null,
      priority: 4, parent_id: null, depth: 1, notes: [],
    },
  ] };

  // 130 open issues in one repo: enough that items.list hits its 100-item page
  // cap mid-stream and must resume with a cursor.
  const pagedRepo: FakeRepo = { owner: 'octo', path: 'paged', name: 'paged', human_name: 'Paged Board', issues: [] };
  for (let index = 1; index <= 130; index += 1) {
    const number = `P${String(index).padStart(3, '0')}`;
    pagedRepo.issues.push({
      id: 1000 + index,
      number,
      state: 'open',
      issue_state: '待办的',
      issue_type: '任务',
      title: `Paged issue ${number}`,
      body: `Bulk body ${index} for pagination.`,
      user: mona,
      assignee: mona,
      labels: [],
      created_at: `2026-12-${String(1 + (index % 20)).padStart(2, '0')}T08:00:00+08:00`,
      updated_at: `2026-12-${String(1 + (index % 20)).padStart(2, '0')}T08:00:00+08:00`,
      plan_started_at: null,
      deadline: null,
      scheduled_time: null,
      priority: 2,
      parent_id: null,
      depth: 1,
      notes: [],
    });
  }

  const repos = [teaRepo, opsRepo, pagedRepo];
  const enterprises = [acme];
  const allIssues = (): FakeIssue[] => [...repos.flatMap((repo) => repo.issues), ...enterprises.flatMap((ent) => ent.issues)];

  let nextNoteId = 2;
  let lastPatch: { path: string; body: Record<string, string> } | null = null;
  let lastCommentPost: { path: string; body: string } | null = null;
  let nextIssueId = 9000;
  let lastIssueCreate: { path: string; body: Record<string, string> } | null = null;
  const requests: FakeRequestLog[] = [];

  const authed = (req: { headers: Record<string, string | string[] | undefined> }): boolean =>
    (req.headers.authorization ?? '') === `token ${token}`;

  const paginate = <T,>(all: T[], page: string | null, perPage: string | null): T[] => {
    const size = Math.min(Math.max(Number(perPage) || 20, 1), MAX_PER_PAGE);
    const index = Math.max(Number(page) || 1, 1);
    return all.slice((index - 1) * size, index * size);
  };

  const filterIssues = (issues: FakeIssue[], query: URLSearchParams, withSearch: boolean): FakeIssue[] => {
    let found = issues;
    const state = query.get('state');
    if (state && state !== 'all') found = found.filter((issue) => issue.state === state);
    else if (!state) found = found.filter((issue) => issue.state === 'open');
    const assignee = query.get('assignee');
    if (assignee) found = found.filter((issue) => issue.assignee?.login === assignee);
    const creator = query.get('creator');
    if (creator) found = found.filter((issue) => issue.user.login === creator);
    if (withSearch) {
      const q = query.get('q');
      if (q) {
        const needle = q.toLowerCase();
        found = found.filter((issue) => `${issue.title}\n${issue.body}`.toLowerCase().includes(needle));
      }
    }
    return found;
  };

  const server: Server = createServer((req, res) => {
    const respond = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const readBody = async (): Promise<string> => new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => resolve(body));
      req.on('error', reject);
    });
    const parseBody = (text: string): Record<string, string> => {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          const flat: Record<string, string> = {};
          for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') flat[key] = String(value);
          }
          return flat;
        }
      } catch {
        // Try form encoding.
      }
      return Object.fromEntries(new URLSearchParams(text));
    };

    void req.on('error', () => undefined);
    const url = new URL(req.url ?? '/', 'https://gitee.com');
    const segments = url.pathname.split('/').filter(Boolean); // ['api', 'v5', ...]
    if (segments[0] !== 'api' || segments[1] !== 'v5') {
      respond(404, { message: 'Not Found' });
      return;
    }
    const route = segments.slice(2).join('/');
    requests.push({
      method: req.method ?? 'GET',
      path: `/${segments.join('/')}`,
      query: url.search,
      authorization: typeof req.headers.authorization === 'string' ? req.headers.authorization : '',
    });

    const handle = async (): Promise<void> => {
      // ---- account -------------------------------------------------------
      if (route === 'user' && req.method === 'GET') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized: access token is missing or invalid' });
          return;
        }
        respond(200, { ...mona });
        return;
      }

      // ---- repositories --------------------------------------------------
      if (route === 'user/repos' && req.method === 'GET') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        respond(200, repos.map((repo) => ({
          id: repo.issues.length + 900,
          name: repo.name,
          path: repo.path,
          full_name: `${repo.owner}/${repo.path}`,
          human_name: repo.human_name,
          namespace: { path: repo.owner },
          private: repo.private === true,
          description: repo.description ?? '',
          html_url: repo.html_url ?? `https://gitee.com/${repo.owner}/${repo.path}`,
        })));
        return;
      }

      if (route === 'user/enterprises' && req.method === 'GET') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        respond(200, enterprises.map((ent) => ({ id: 900 + ent.issues.length, name: ent.name, path: ent.path })));
        return;
      }

      // ---- enterprise issues ----------------------------------------------
      const enterpriseMatch = route.match(/^enterprises\/([^/]+)\/issues$/);
      if (enterpriseMatch && req.method === 'GET') {
        const enterprise = enterprises.find((ent) => ent.path === enterpriseMatch[1]);
        if (!enterprise) {
          respond(404, { message: '404 Enterprise Not Found' });
          return;
        }
        respond(200, paginate(filterIssues(enterprise.issues, url.searchParams, false), url.searchParams.get('page'), url.searchParams.get('per_page'))
          .map((issue) => issueJson(issue, {
            namespace: { path: enterprise.path },
            path: enterprise.repoPath,
            name: enterprise.repoName,
            full_name: `${enterprise.path}/${enterprise.repoPath}`,
            human_name: enterprise.repoName,
            html_url: `https://gitee.com/${enterprise.path}/${enterprise.repoPath}`,
          })));
        return;
      }

      const enterpriseIssueMatch = route.match(/^enterprises\/([^/]+)\/issues\/([^/]+)$/);
      if (enterpriseIssueMatch && req.method === 'GET') {
        const enterprise = enterprises.find((ent) => ent.path === enterpriseIssueMatch[1]);
        const issue = enterprise?.issues.find((candidate) => candidate.number === enterpriseIssueMatch[2]);
        if (!enterprise || !issue) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        respond(200, issueJson(issue, {
          namespace: { path: enterprise.path },
          path: enterprise.repoPath,
          name: enterprise.repoName,
          full_name: `${enterprise.path}/${enterprise.repoPath}`,
          human_name: enterprise.repoName,
          html_url: `https://gitee.com/${enterprise.path}/${enterprise.repoPath}`,
        }));
        return;
      }
      if (enterpriseIssueMatch && req.method === 'PATCH') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        const body = parseBody(await readBody());
        lastPatch = { path: url.pathname, body };
        const enterprise = enterprises.find((ent) => ent.path === enterpriseIssueMatch[1]);
        const issue = enterprise?.issues.find((candidate) => candidate.number === enterpriseIssueMatch[2]);
        if (!enterprise || !issue) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        if (body.state && (['open', 'progressing', 'closed', 'rejected'] as const).includes(body.state as FakeIssue['state'])) {
          issue.state = body.state as FakeIssue['state'];
          issue.issue_state = ISSUE_STATE[issue.state];
        }
        respond(200, issueJson(issue, {
          namespace: { path: enterprise.path },
          path: enterprise.repoPath,
          name: enterprise.repoName,
          full_name: `${enterprise.path}/${enterprise.repoPath}`,
          human_name: enterprise.repoName,
          html_url: `https://gitee.com/${enterprise.path}/${enterprise.repoPath}`,
        }));
        return;
      }

      const enterpriseCommentsMatch = route.match(/^enterprises\/([^/]+)\/issues\/([^/]+)\/comments$/);
      if (enterpriseCommentsMatch && req.method === 'GET') {
        const enterprise = enterprises.find((ent) => ent.path === enterpriseCommentsMatch[1]);
        const issue = enterprise?.issues.find((candidate) => candidate.number === enterpriseCommentsMatch[2]);
        if (!enterprise || !issue) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        respond(200, issue.notes.map((note) => ({ ...note })));
        return;
      }

      if (route.match(/^enterprises\/[^/]+$/) && req.method === 'GET') {
        const enterprise = enterprises.find((ent) => ent.path === segments[3]);
        if (!enterprise) {
          respond(404, { message: '404 Enterprise Not Found' });
          return;
        }
        respond(200, { id: 900, name: enterprise.name, path: enterprise.path, login: enterprise.path });
        return;
      }

      // ---- repo -----------------------------------------------------------
      const repoMatch = route.match(/^repos\/([^/]+)\/([^/]+)$/);
      if (repoMatch && req.method === 'GET') {
        const repo = repos.find((candidate) => candidate.owner === repoMatch[1] && candidate.path === repoMatch[2]);
        if (!repo) {
          respond(404, { message: '404 Project Not Found' });
          return;
        }
        respond(200, {
          id: 800,
          name: repo.name,
          path: repo.path,
          full_name: `${repo.owner}/${repo.path}`,
          human_name: repo.human_name,
          namespace: { path: repo.owner },
          private: false,
          html_url: `https://gitee.com/${repo.owner}/${repo.path}`,
        });
        return;
      }

      const repoIssuesMatch = route.match(/^repos\/([^/]+)\/([^/]+)\/issues$/);
      if (repoIssuesMatch && req.method === 'GET') {
        const repo = repos.find((candidate) => candidate.owner === repoIssuesMatch[1] && candidate.path === repoIssuesMatch[2]);
        if (!repo) {
          respond(404, { message: '404 Project Not Found' });
          return;
        }
        const repository = {
          namespace: { path: repo.owner },
          path: repo.path,
          name: repo.name,
          full_name: `${repo.owner}/${repo.path}`,
          human_name: repo.human_name,
          html_url: `https://gitee.com/${repo.owner}/${repo.path}`,
        };
        respond(200, paginate(filterIssues(repo.issues, url.searchParams, true), url.searchParams.get('page'), url.searchParams.get('per_page'))
          .map((issue) => issueJson(issue, repository)));
        return;
      }

      const repoIssueMatch = route.match(/^repos\/([^/]+)\/([^/]+)\/issues\/([^/]+)$/);
      if (repoIssueMatch && req.method === 'GET') {
        const repo = repos.find((candidate) => candidate.owner === repoIssueMatch[1] && candidate.path === repoIssueMatch[2]);
        const issue = repo?.issues.find((candidate) => candidate.number === repoIssueMatch[3]);
        if (!repo || !issue) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        respond(200, issueJson(issue, {
          namespace: { path: repo.owner },
          path: repo.path,
          name: repo.name,
          full_name: `${repo.owner}/${repo.path}`,
          human_name: repo.human_name,
          html_url: `https://gitee.com/${repo.owner}/${repo.path}`,
        }));
        return;
      }

      // ---- owner-level issue create (POST /repos/{owner}/issues, `repo` in form) ----
      const createMatch = route.match(/^repos\/([^/]+)\/issues$/);
      if (createMatch && req.method === 'POST') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        const body = parseBody(await readBody());
        lastIssueCreate = { path: url.pathname, body };
        const repo = repos.find((candidate) => candidate.owner === createMatch[1] && candidate.path === body.repo);
        if (!repo || !body.title) {
          respond(404, { message: 'Not Found' });
          return;
        }
        const parent = body.parent_id
          ? repo.issues.find((candidate) => candidate.id === Number(body.parent_id) || candidate.number === body.parent_id)
          : undefined;
        nextIssueId += 1;
        const issue: FakeIssue = {
          id: nextIssueId,
          number: `I${nextIssueId}N`,
          state: 'open',
          issue_state: '待办的',
          issue_type: body.issue_type || '任务',
          title: body.title,
          body: body.body ?? '',
          user: mona,
          assignee: null,
          labels: [],
          created_at: '2026-11-20T12:00:00+08:00',
          updated_at: '2026-11-20T12:00:00+08:00',
          plan_started_at: null,
          deadline: null,
          scheduled_time: null,
          priority: 0,
          parent_id: parent ? parent.id : (body.parent_id ? Number(body.parent_id) : null),
          depth: parent ? parent.depth + 1 : 0,
          notes: [],
        };
        repo.issues.push(issue);
        respond(201, issueJson(issue, {
          namespace: { path: repo.owner },
          path: repo.path,
          name: repo.name,
          full_name: `${repo.owner}/${repo.path}`,
          human_name: repo.human_name,
          html_url: `https://gitee.com/${repo.owner}/${repo.path}`,
        }));
        return;
      }
      // ---- owner-level issue update (PATCH /repos/{owner}/issues/{number}) ----
      const patchMatch = route.match(/^repos\/([^/]+)\/issues\/([^/]+)$/);
      if (patchMatch && req.method === 'PATCH') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        const body = parseBody(await readBody());
        lastPatch = { path: url.pathname, body };
        const repo = repos.find((candidate) => candidate.owner === patchMatch[1] && candidate.path === body.repo);
        const issue = repo?.issues.find((candidate) => candidate.number === patchMatch[2]);
        const enterprise = enterprises.find((ent) => ent.path === patchMatch[1] && ent.repoPath === body.repo);
        const enterpriseIssue = enterprise?.issues.find((candidate) => candidate.number === patchMatch[2]);
        if (issue) {
          if (body.state && (['open', 'progressing', 'closed', 'rejected'] as const).includes(body.state as FakeIssue['state'])) {
            issue.state = body.state as FakeIssue['state'];
            issue.issue_state = ISSUE_STATE[issue.state];
          }
          respond(200, issueJson(issue, {
            namespace: { path: repo!.owner },
            path: repo!.path,
            name: repo!.name,
            full_name: `${repo!.owner}/${repo!.path}`,
            human_name: repo!.human_name,
            html_url: `https://gitee.com/${repo!.owner}/${repo!.path}`,
          }));
          return;
        }
        if (enterpriseIssue) {
          if (body.state && (['open', 'progressing', 'closed', 'rejected'] as const).includes(body.state as FakeIssue['state'])) {
            enterpriseIssue.state = body.state as FakeIssue['state'];
            enterpriseIssue.issue_state = ISSUE_STATE[enterpriseIssue.state];
          }
          respond(200, issueJson(enterpriseIssue, {
            namespace: { path: enterprise!.path },
            path: enterprise!.repoPath,
            name: enterprise!.repoName,
            full_name: `${enterprise!.path}/${enterprise!.repoPath}`,
            human_name: enterprise!.repoName,
            html_url: `https://gitee.com/${enterprise!.path}/${enterprise!.repoPath}`,
          }));
          return;
        }
        respond(404, { message: '404 Issue Not Found' });
        return;
      }

      // ---- comments ---------------------------------------------------------
      const commentsMatch = route.match(/^repos\/([^/]+)\/([^/]+)\/issues\/([^/]+)\/comments$/);
      if (commentsMatch && req.method === 'GET') {
        const repo = repos.find((candidate) => candidate.owner === commentsMatch[1] && candidate.path === commentsMatch[2]);
        const issue = repo?.issues.find((candidate) => candidate.number === commentsMatch[3]);
        const enterprise = enterprises.find((ent) => ent.path === commentsMatch[1] && ent.repoPath === commentsMatch[2]);
        const enterpriseIssue = enterprise?.issues.find((candidate) => candidate.number === commentsMatch[3]);
        const target = issue ?? enterpriseIssue;
        if (!target) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        respond(200, target.notes.map((note) => ({ ...note })));
        return;
      }
      if (commentsMatch && req.method === 'POST') {
        if (!authed(req)) {
          respond(401, { message: '401 Unauthorized' });
          return;
        }
        const body = parseBody(await readBody());
        lastCommentPost = { path: url.pathname, body: body.body ?? '' };
        const repo = repos.find((candidate) => candidate.owner === commentsMatch[1] && candidate.path === commentsMatch[2]);
        const issue = repo?.issues.find((candidate) => candidate.number === commentsMatch[3]);
        const enterprise = enterprises.find((ent) => ent.path === commentsMatch[1] && ent.repoPath === commentsMatch[2]);
        const enterpriseIssue = enterprise?.issues.find((candidate) => candidate.number === commentsMatch[3]);
        const target = issue ?? enterpriseIssue;
        if (!target || !body.body) {
          respond(404, { message: '404 Issue Not Found' });
          return;
        }
        const note: FakeNote = { id: nextNoteId += 1, body: body.body, user: mona, created_at: '2026-11-20T12:00:00+08:00' };
        target.notes.push(note);
        respond(201, { ...note });
        return;
      }

      respond(404, { message: '404 Not Found' });
    };

    handle().catch(() => respond(500, { message: '500 Internal Server Error' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address == null || typeof address === 'string') throw new Error('The fake Gitee forge did not bind a port.');
  const origin = `http://127.0.0.1:${address.port}`;

  return {
    origin,
    token,
    state: {
      account: mona,
      repos,
      enterprises,
      findIssue: (number: string) => allIssues().find((issue) => issue.number === number),
      notesOf: (number: string) => allIssues().find((issue) => issue.number === number)?.notes ?? [],
      get lastPatch() { return lastPatch; },
      clearLastPatch: () => { lastPatch = null; },
      get lastCommentPost() { return lastCommentPost; },
      get lastIssueCreate() { return lastIssueCreate; },
      requests,
    },
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
};
