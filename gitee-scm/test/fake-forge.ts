// A Gitee API v5 shaped fake forge for tests, in the spirit of the SDK
// example provider's fake-forge.ts. It answers on a loopback origin with
// the same shapes the real gitee.com API returns: Bearer token auth, PR
// objects with head/base refs, string additions on files, base64 contents,
// testers (reviewers), and array-body label replacement.

export const TOKEN = 'gitee-token-1';

export const SHA_A = 'a'.repeat(40);
export const SHA_B = 'b'.repeat(40);
export const SHA_C = 'c'.repeat(40);
export const SHA_D = 'd'.repeat(40);
export const SHA_E = 'e'.repeat(40);

const USER_MONA = { id: 7, login: 'mona', name: 'Mona Teapot', email: 'mona@teapot.dev', avatar_url: 'https://gitee.com/avatars/mona.png' };
const USER_OCTO = { id: 11, login: 'octo', name: 'Octo Cat', email: 'octo@teapot.dev', avatar_url: 'https://gitee.com/avatars/octo.png' };
const USERS: Record<string, typeof USER_MONA> = { mona: USER_MONA, octo: USER_OCTO };

const PR2_DIFF = [
  'diff --git a/README.md b/README.md',
  'index 1111111..2222222 100644',
  '--- a/README.md',
  '+++ b/README.md',
  '@@ -1 +1 @@',
  '-teapot main',
  '+teapot feature',
  '',
].join('\n');

const PR5_DIFF = [
  'diff --git a/docs.md b/docs.md',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/docs.md',
  '@@ -0,0 +1 @@',
  '+docs',
  '',
].join('\n');

export type FakePull = {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  headRef: string;
  headSha: string;
  headRepoId: number;
  baseRef: string;
  baseSha: string;
  baseRepoId: number;
  labels: string[];
  testers: string[];
  mergedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FakeForge = {
  origin: string;
  writes: { method: string; path: string }[];
  push: (branch: string, sha: string) => void;
  pull: (number: number) => FakePull | undefined;
  close: () => void;
};

export function startFakeForge(): FakeForge {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: handle });
  const origin = `http://127.0.0.1:${server.port}`;
  const writes: { method: string; path: string }[] = [];

  type Repo = { id: number; owner: string; name: string; fork?: boolean; parentId?: number };
  const repos: Repo[] = [
    { id: 1, owner: 'mona', name: 'teapot' },
    { id: 2, owner: 'octo', name: 'teapot', fork: true, parentId: 1 },
    { id: 3, owner: 'mona', name: 'kettle' },
  ];
  const repoByKey = (key: string) => repos.find((repo) => `${repo.owner}/${repo.name}` === key);
  const repoById = (id: number) => repos.find((repo) => repo.id === id);

  const branches = new Map<string, string>([
    ['main', SHA_A], ['feature', SHA_B], ['docs', SHA_C], ['kettle', SHA_E],
  ]);
  const branchSha = (repo: Repo, branch: string): string => (repo.name === 'kettle' ? (branch === 'main' ? SHA_A : branches.get(branch) ?? SHA_A) : branches.get(branch) ?? SHA_A);

  const trees: Record<string, Record<string, string>> = {
    [SHA_A]: { 'README.md': 'teapot main\n', 'kettle.txt': 'kettle\n' },
    [SHA_B]: { 'README.md': 'teapot feature\n', 'kettle.txt': 'kettle\n' },
    [SHA_C]: { 'README.md': 'teapot main\n', 'docs.md': 'docs\n' },
    [SHA_E]: { 'README.md': 'teapot kettle\n', 'kettle.txt': 'kettle\n' },
  };

  const labels = [
    { id: 1, name: 'bug', color: 'e11d21' },
    { id: 2, name: 'enhancement', color: '84b6eb' },
    { id: 3, name: 'documentation', color: 'c5def5' },
  ];
  const labelObject = (name: string) => labels.find((label) => label.name === name) ?? { id: 99, name, color: '000000' };

  const pulls: FakePull[] = [
    { number: 2, title: 'Feature: kettle alarm', body: 'Adds an alarm to the kettle.', state: 'open', headRef: 'feature', headSha: SHA_B, headRepoId: 1, baseRef: 'main', baseSha: SHA_A, baseRepoId: 1, labels: ['bug'], testers: ['octo'], mergedAt: null, createdAt: '2026-11-01T10:00:00+08:00', updatedAt: '2026-11-02T10:00:00+08:00' },
    { number: 5, title: 'Docs: readme pointers', body: 'Documents pointers.', state: 'merged', headRef: 'docs', headSha: SHA_C, headRepoId: 1, baseRef: 'main', baseSha: SHA_A, baseRepoId: 1, labels: ['documentation'], testers: [], mergedAt: '2026-11-05T10:00:00+08:00', createdAt: '2026-11-04T10:00:00+08:00', updatedAt: '2026-11-05T10:00:00+08:00' },
  ];
  let nextNumber = 6;

  type Comment = { id: number; body: string; user: typeof USER_MONA; pullNumber: number; createdAt: string; updatedAt: string };
  const comments: Comment[] = [
    { id: 100, body: 'Looks good to me.', user: USER_MONA, pullNumber: 2, createdAt: '2026-11-01T11:00:00+08:00', updatedAt: '2026-11-01T11:00:00+08:00' },
    { id: 200, body: 'Old review on another pull.', user: USER_MONA, pullNumber: 5, createdAt: '2026-11-04T11:00:00+08:00', updatedAt: '2026-11-04T11:00:00+08:00' },
  ];
  let nextCommentId = 1000;

  const repoJson = (repo: Repo): any => ({
    id: repo.id,
    full_name: `${repo.owner}/${repo.name}`,
    path: repo.name,
    name: repo.name,
    namespace: { path: repo.owner },
    owner: { login: repo.owner },
    html_url: `${origin}/${repo.owner}/${repo.name}`,
    ssh_url: `git@gitee.com:${repo.owner}/${repo.name}.git`,
    default_branch: 'main',
    fork: repo.fork === true,
    ...(repo.fork && repo.parentId !== undefined ? { parent: repoJson(repoById(repo.parentId)!) } : {}),
  });

  const pullJson = (pull: FakePull) => {
    const repo = repoById(pull.baseRepoId)!;
    return {
      number: pull.number,
      title: pull.title,
      body: pull.body,
      state: pull.state,
      draft: false,
      mergeable: pull.state === 'open',
      merged_at: pull.mergedAt,
      html_url: `${origin}/${repo.owner}/${repo.name}/pulls/${pull.number}`,
      user: USER_MONA,
      labels: pull.labels.map(labelObject),
      head: { ref: pull.headRef, sha: pull.headSha, label: pull.headRef, repo_id: pull.headRepoId, repo: repoJson(repoById(pull.headRepoId)!) },
      base: { ref: pull.baseRef, sha: pull.baseSha, label: pull.baseRef, repo_id: pull.baseRepoId, repo: repoJson(repo) },
      testers: pull.testers.map((login) => USERS[login]).filter(Boolean),
      assignees: [],
      created_at: pull.createdAt,
      updated_at: pull.updatedAt,
    };
  };

  const commentJson = (comment: Comment) => ({
    id: comment.id,
    body: comment.body,
    created_at: comment.createdAt,
    updated_at: comment.updatedAt,
    user: comment.user,
    target: { issue: null, pull_request: { number: comment.pullNumber } },
  });

  const filesOf = (pull: FakePull) => {
    if (pull.number === 2) {
      return [{ sha: 'f'.repeat(40), filename: 'README.md', additions: '1', deletions: '1', patch: { diff: PR2_DIFF, new_path: 'README.md', old_path: 'README.md', new_file: false, renamed_file: false, deleted_file: false } }];
    }
    if (pull.number === 5) {
      return [{ sha: 'e'.repeat(40), filename: 'docs.md', additions: '1', deletions: '0', patch: { diff: PR5_DIFF, new_path: 'docs.md', old_path: 'docs.md', new_file: true, renamed_file: false, deleted_file: false } }];
    }
    return [];
  };

  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  const notFound = () => json({ message: 'Not Found' }, 404);

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/v5/')) return notFound();
    if (request.headers.get('authorization') !== `Bearer ${TOKEN}`) {
      return json({ message: '登录失效，无权限访问该资源', code: 40001 }, 401);
    }
    const segments = url.pathname.slice('/api/v5/'.length).split('/').map((segment) => decodeURIComponent(segment));
    const query = url.searchParams;

    // /user
    if (segments[0] === 'user' && request.method === 'GET' && segments.length === 1) return json(USER_MONA);

    // /repos/{owner}/{repo}/...
    if (segments[0] !== 'repos' || segments.length < 3) return notFound();
    const repo = repoByKey(`${segments[1]}/${segments[2]}`);
    if (!repo) return notFound();
    const repoPrefix = `/repos/${repo.owner}/${repo.name}`;
    const record = () => { writes.push({ method: request.method, path: url.pathname }); };

    if (segments.length === 3 && request.method === 'GET') return json(repoJson(repo));

    if (segments[3] === 'branches' && request.method === 'GET' && segments.length === 4) {
      const all = repo.name === 'kettle' ? [['main', branches.get('main')!]] : [...branches.entries()];
      const perPage = Number(query.get('per_page') ?? 20) || 20;
      const page = Number(query.get('page') ?? 1) || 1;
      const slice = all.slice((page - 1) * perPage, page * perPage);
      return json(slice.map(([name, sha]) => ({ name, commit: { sha }, protected: false })));
    }

    if (segments[3] === 'labels' && request.method === 'GET' && segments.length === 4) return json(labels);

    if (segments[3] === 'collaborators' && request.method === 'GET' && segments.length === 4) return json([USER_MONA, USER_OCTO]);

    if (segments[3] === 'contents') {
      const filePath = segments.slice(4).join('/');
      const ref = query.get('ref') ?? '';
      const sha = ref.length === 40 ? ref : branches.get(ref);
      const tree = trees[sha ?? ''];
      const content = tree?.[filePath];
      if (request.method === 'GET' && content !== undefined) {
        return json({ type: 'file', encoding: 'base64', path: filePath, sha: sha ?? '', content: Buffer.from(content).toString('base64') });
      }
      return notFound();
    }

    if (segments[3] === 'pulls') {
      // /pulls/option_testers
      if (segments[4] === 'option_testers' && request.method === 'GET' && segments.length === 5) return json([USER_MONA, USER_OCTO]);

      // /pulls/comments/{id}
      if (segments[4] === 'comments' && segments.length === 6) {
        const id = Number(segments[5]);
        const comment = comments.find((entry) => entry.id === id);
        if (!comment) return notFound();
        if (request.method === 'GET') return json(commentJson(comment));
        if (request.method === 'PATCH') {
          const body = await request.json() as { body?: string };
          comment.body = body.body ?? comment.body;
          record();
          return json(commentJson(comment));
        }
        if (request.method === 'DELETE') {
          comments.splice(comments.indexOf(comment), 1);
          record();
          return json({ ok: true });
        }
        return notFound();
      }

      const number = Number(segments[4]);
      if (segments.length >= 5 && (!Number.isSafeInteger(number) || number <= 0)) return json({ message: 'number is invalid' }, 400);
      const pull = pulls.find((entry) => entry.number === number);

      // /pulls and /pulls/{n}
      if (segments.length === 4) {
        if (request.method === 'GET') {
          const state = query.get('state') ?? 'open';
          const perPage = Number(query.get('per_page') ?? 20) || 20;
          const page = Number(query.get('page') ?? 1) || 1;
          const filtered = pulls.filter((entry) => (state === 'all' ? true : entry.state === state));
          const slice = filtered.slice((page - 1) * perPage, page * perPage);
          return json(slice.map(pullJson));
        }
        if (request.method === 'POST') {
          const body = await request.json() as { title?: string; head?: string; base?: string; body?: string };
          if (!body.title || !body.head || !body.base) return json({ message: 'title, head and base are required' }, 400);
          const [headOwner, headBranch] = body.head.includes(':') ? body.head.split(':') : [repo.owner, body.head];
          let headRepoId = repo.id;
          if (headOwner !== repo.owner) {
            const headRepo = repos.find((entry) => entry.owner === headOwner && entry.name === repo.name);
            if (!headRepo) return json({ message: `head repository ${headOwner}/${repo.name} not found` }, 404);
            headRepoId = headRepo.id;
          }
          if (!branches.has(headBranch) || (repo.name === 'kettle' && headBranch !== 'main')) return json({ message: `head branch ${headBranch} not found` }, 404);
          if (pulls.some((entry) => entry.state === 'open' && entry.headRef === headBranch && entry.headRepoId === headRepoId && entry.baseRef === body.base && entry.baseRepoId === repo.id)) {
            return json({ message: '已存在同样头部和目标分支的 Pull Request' }, 409);
          }
          const pull: FakePull = {
            number: nextNumber++, title: body.title, body: body.body ?? '', state: 'open',
            headRef: headBranch, headSha: branches.get(headBranch)!, headRepoId,
            baseRef: body.base, baseSha: branches.get(body.base) ?? SHA_A, baseRepoId: repo.id,
            labels: [], testers: [], mergedAt: null,
            createdAt: '2026-11-10T10:00:00+08:00', updatedAt: '2026-11-10T10:00:00+08:00',
          };
          pulls.push(pull);
          record();
          return json(pullJson(pull), 201);
        }
        return notFound();
      }

      if (!pull) return notFound();
      if (segments.length === 5 && request.method === 'GET') return json(pullJson(pull));
      if (segments.length === 5 && request.method === 'PATCH') {
        const body = await request.json() as { title?: string; body?: string; state?: string };
        if (body.title !== undefined) pull.title = body.title;
        if (body.body !== undefined) pull.body = body.body;
        if (body.state === 'open' || body.state === 'closed') pull.state = body.state;
        record();
        return json(pullJson(pull));
      }
      if (segments[5] === 'merge' && request.method === 'PUT' && segments.length === 6) {
        if (pull.state !== 'open') return json({ message: 'Pull Request 已经被处理过' }, 405);
        await request.json().catch(() => ({}));
        pull.state = 'merged';
        pull.mergedAt = '2026-11-10T11:00:00+08:00';
        record();
        return json({ sha: '9'.repeat(40), merged: 1, message: '合并成功' });
      }
      if (segments[5] === 'comments' && segments.length === 6) {
        if (request.method === 'GET') return json(comments.filter((comment) => comment.pullNumber === pull.number).map(commentJson));
        if (request.method === 'POST') {
          const body = await request.json() as { body?: string };
          if (!body.body) return json({ message: 'body is required' }, 400);
          const comment: Comment = { id: nextCommentId++, body: body.body, user: USER_MONA, pullNumber: pull.number, createdAt: '2026-11-10T12:00:00+08:00', updatedAt: '2026-11-10T12:00:00+08:00' };
          comments.push(comment);
          record();
          return json(commentJson(comment), 201);
        }
        return notFound();
      }
      if (segments[5] === 'files' && request.method === 'GET' && segments.length === 6) {
        const perPage = Number(query.get('per_page') ?? 20) || 20;
        const page = Number(query.get('page') ?? 1) || 1;
        return json(filesOf(pull).slice((page - 1) * perPage, page * perPage));
      }
      if (segments[4] !== undefined && segments[5] === 'labels' && request.method === 'PUT' && segments.length === 6) {
        // Gitee replaces the whole label set; the body is a JSON array of names.
        const body = await request.json();
        pull.labels = Array.isArray(body) ? body.map(String) : [];
        record();
        return json(pull.labels.map(labelObject));
      }
      if (segments[5] === 'testers' && (request.method === 'POST' || request.method === 'DELETE') && segments.length === 6) {
        const body = await request.json() as { testers?: string };
        const names = (body.testers ?? '').split(',').map((name) => name.trim()).filter(Boolean);
        for (const name of names) {
          if (!USERS[name]) return json({ message: `user ${name} not found` }, 404);
          if (request.method === 'POST' && !pull.testers.includes(name)) pull.testers.push(name);
          if (request.method === 'DELETE') pull.testers = pull.testers.filter((login) => login !== name);
        }
        record();
        return json(pullJson(pull));
      }
      return notFound();
    }

    return notFound();
  }

  return {
    origin,
    writes,
    push: (branch: string, sha: string) => {
      branches.set(branch, sha);
      for (const pull of pulls) {
        if (pull.state === 'open' && pull.headRef === branch) pull.headSha = sha;
      }
    },
    pull: (number: number) => pulls.find((entry) => entry.number === number),
    close: () => server.stop(true),
  };
}
