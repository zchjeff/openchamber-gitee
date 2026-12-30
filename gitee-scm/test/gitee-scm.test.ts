// Test suite for the gitee-scm source-control provider service, in the
// spirit of the SDK example's source-control-example.test.ts: a fake Gitee
// forge, an outbound proxy that mimics the OpenChamber host, and the
// compiled service spawned as a node process.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  SOURCE_CONTROL_PROVIDER_PATH,
  SOURCE_CONTROL_OUTBOUND_PATH,
  SOURCE_CONTROL_OUTBOUND_RESPONSE_HEADERS,
} from '@openchamber/sdk';
import { SHA_A, SHA_B, SHA_C, SHA_D, TOKEN, startFakeForge } from './fake-forge.ts';

const PROVIDER = 'ext-gitee-scm';
const SERVICE_TOKEN = 'service-token-1';

type Grant = { origin: string; token: string | null };

let forge: ReturnType<typeof startFakeForge>;
let repository: string;
let handles: Map<string, Grant>;
let proxy: { port: number; close: () => Promise<void> };
let service: { port: number; close: () => Promise<void> };

const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1', () => {
    const port = (server.address() as net.AddressInfo).port;
    server.close(() => resolve(port));
  });
  server.on('error', reject);
});

const startProxy = async () => {
  const port = await freePort();
  const server = Bun.serve({
    port, hostname: '127.0.0.1',
    fetch: async (request) => {
      const handle = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const grant = handles.get(handle);
      const pathname = new URL(request.url).pathname;
      if (request.method !== 'POST' || pathname !== SOURCE_CONTROL_OUTBOUND_PATH || !grant) {
        // Not an outbound call: this origin does not answer the Gitee API.
        return new Response('not found', { status: 404 });
      }
      const outbound = await request.json() as {
        method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; body?: string;
      };
      const methods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
      const headerNames = new Set(['accept', 'content-type', 'if-none-match', 'range']);
      const valid = methods.has(outbound.method)
        && typeof outbound.path === 'string' && outbound.path.startsWith('/') && !outbound.path.startsWith('//')
        && (outbound.body === undefined || (typeof outbound.body === 'string' && outbound.body.length <= 1_000_000))
        && Object.entries(outbound.headers ?? {}).every(([name, value]) => headerNames.has(name) && typeof value === 'string');
      if (!valid) return Response.json({ error: 'bad outbound request' }, { status: 400 });
      const url = new URL(outbound.path, grant.origin);
      if (url.origin !== grant.origin) return Response.json({ error: 'origin mismatch' }, { status: 403 });
      for (const [name, value] of Object.entries(outbound.query ?? {})) url.searchParams.set(name, value);
      const headers: Record<string, string> = { ...outbound.headers };
      if (grant.token) headers.authorization = `Bearer ${grant.token}`;
      const response = await fetch(url, { method: outbound.method, headers, body: outbound.body, redirect: 'manual' });
      const relayed: Record<string, string> = {};
      for (const name of SOURCE_CONTROL_OUTBOUND_RESPONSE_HEADERS) {
        const value = response.headers.get(name);
        if (value !== null) relayed[name] = value;
      }
      return Response.json({ status: response.status, headers: relayed, body: await response.text() });
    },
  });
  return { port: server.port ?? 0, close: () => Promise.resolve(server.stop(true)) };
};

const startService = async (callbackPort: number) => {
  const port = await freePort();
  const child = Bun.spawn(['node', path.resolve(import.meta.dir, '../service/main.js')], {
    env: {
      ...process.env,
      OPENCHAMBER_SERVICE_PORT: String(port),
      OPENCHAMBER_SERVICE_TOKEN: SERVICE_TOKEN,
      OPENCHAMBER_HOST_CALLBACK_URL: `http://127.0.0.1:${callbackPort}`,
    },
    stdout: 'pipe', stderr: 'pipe',
  });
  const deadline = Date.now() + 4_000;
  for (;;) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, { headers: { authorization: `Bearer ${SERVICE_TOKEN}` } });
      if (response.ok) break;
    } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error('The service did not come up');
    await Bun.sleep(25);
  }
  return {
    port,
    close: async () => {
      child.kill();
      await child.exited;
    },
  };
};

type Envelope = { ok: true; data: any } | { ok: false; error: { message: string; status: number; code?: string } };

const call = async (
  method: string,
  input: Record<string, unknown> = {},
  options: { token?: string | null; user?: { id: number; login: string } | null; origin?: string } = {},
): Promise<Envelope> => {
  const handle = randomBytes(32).toString('hex');
  handles.set(handle, { origin: options.origin ?? forge.origin, token: options.token === undefined ? TOKEN : options.token });
  try {
    const response = await fetch(`http://127.0.0.1:${service.port}${SOURCE_CONTROL_PROVIDER_PATH}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${SERVICE_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        v: 1, requestId: randomUUID(), method, provider: PROVIDER,
        session: { instance: options.origin ?? forge.origin, handle, user: options.user === undefined ? { id: 7, login: 'mona' } : options.user },
        input,
      }),
    });
    return await response.json() as Envelope;
  } finally {
    handles.delete(handle);
  }
};

const data = (envelope: Envelope): any => {
  if (!envelope.ok) throw new Error(`expected ok, got ${JSON.stringify(envelope.error)}`);
  return envelope.data;
};

const failure = (envelope: Envelope, status?: number): { message: string; status: number; code?: string } => {
  if (envelope.ok) throw new Error(`expected failure, got ${JSON.stringify(envelope.data)}`);
  if (status !== undefined) expect(envelope.error.status).toBe(status);
  return envelope.error;
};

const git = (directory: string, ...args: string[]) => new Promise<void>((resolve, reject) => {
  execFile('git', ['-C', directory, ...args], (error) => (error ? reject(error) : resolve()));
});

beforeEach(async () => {
  forge = startFakeForge();
  handles = new Map();
  proxy = await startProxy();
  repository = await mkdtemp(path.join(tmpdir(), 'gitee-scm-'));
  await git(repository, 'init', '--initial-branch=main');
  await git(repository, 'remote', 'add', 'origin', `${forge.origin}/mona/teapot.git`);
  await git(repository, 'remote', 'add', 'fork', `${forge.origin}/octo/teapot.git`);
  await git(repository, 'remote', 'add', 'stranger', `${forge.origin}/mona/kettle.git`);
  service = await startService(proxy.port);
});

afterEach(async () => {
  await service.close();
  await proxy.close();
  forge.close();
});

const mutationContext = (target: Record<string, unknown> = {}) => ({
  context: {
    directory: repository,
    primaryRemote: 'origin',
    repositoryId: 'repo-1',
    bindingRevision: 1,
    target: {
      repositoryId: 'repo-1', bindingRevision: 1, primaryRemote: 'origin',
      project: { id: '1', owner: 'mona', name: 'teapot' },
      ...target,
    },
  },
  kind: '', input: {}, replayOf: {},
});

describe('auth', () => {
  test('verify maps the Gitee user', async () => {
    const answer = data(await call('auth.verify', {}, { user: null }));
    expect(answer.user).toEqual({ id: '7', login: 'mona', name: 'Mona Teapot', email: 'mona@teapot.dev', avatarUrl: 'https://gitee.com/avatars/mona.png' });
  });

  test('probe reports a Gitee origin (401 without token)', async () => {
    const answer = data(await call('auth.probe', {}, { token: null, user: null }));
    expect(answer.supported).toBe(true);
  });

  test('probe reports a non-Gitee origin (404 under /api/v5)', async () => {
    const answer = data(await call('auth.probe', {}, { token: null, user: null, origin: `http://127.0.0.1:${proxy.port}` }));
    expect(answer.supported).toBe(false);
  });

  test('a revoked token fails verification', async () => {
    const error = failure(await call('auth.verify', {}, { token: 'revoked', user: null }), 401);
    expect(error.message).toContain('登录失效');
  });

  test('status is not offered (token-only provider)', async () => {
    failure(await call('auth.status', {}, { user: null }), 501);
  });
});

describe('reads', () => {
  test('lists pull requests with Gitee shapes', async () => {
    const answer = data(await call('listChangeRequests', { directory: repository, remote: 'origin', page: 1, state: 'open' }));
    expect(answer.page).toBe(1);
    expect(answer.hasMore).toBe(false);
    const pull = answer.items.find((item: any) => item.number === 2);
    expect(pull.title).toBe('Feature: kettle alarm');
    expect(pull.state).toBe('open');
    expect(pull.draft).toBe(false);
    expect(pull.head).toBe('feature');
    expect(pull.base).toBe('main');
    expect(pull.headSha).toBe(SHA_B);
    expect(pull.mergeable).toBe(true);
    expect(pull.mergeableState).toBe('clean');
    expect(pull.labels).toEqual([{ name: 'bug', color: 'e11d21' }]);
    expect(pull.author.username).toBe('mona');
    expect(pull.project.id).toBe('1');
    expect(pull.url).toBe(`${forge.origin}/mona/teapot/pulls/2`);
  });

  test('status finds the open pull for a branch', async () => {
    const answer = data(await call('changeRequestStatus', { directory: repository, remote: 'origin', branch: 'feature', force: false }));
    expect(answer.branch).toBe('feature');
    expect(answer.canMerge).toBe(true);
    expect(answer.defaultBranch).toBe('main');
    expect(answer.resolvedRemoteName).toBe('origin');
    expect(answer.changeRequest.number).toBe(2);
    expect(answer.ci).toBeNull();
  });

  test('status falls back to the most recent settled pull', async () => {
    const answer = data(await call('changeRequestStatus', { directory: repository, remote: 'origin', branch: 'docs', force: false }));
    expect(answer.changeRequest.number).toBe(5);
    expect(answer.changeRequest.state).toBe('merged');
    expect(answer.canMerge).toBe(false);
  });

  test('status answers null for an unmatched branch', async () => {
    const answer = data(await call('changeRequestStatus', { directory: repository, remote: 'origin', branch: 'nope', force: false }));
    expect(answer.changeRequest).toBeNull();
  });

  test('context serves comments, files and the diff', async () => {
    const answer = data(await call('changeRequestContext', { directory: repository, remote: 'origin', number: 2, includeDiff: true, includeCIDetails: true, includeTimeline: true }));
    expect(answer.changeRequest.number).toBe(2);
    expect(answer.issueComments.map((comment: any) => comment.body)).toContain('Looks good to me.');
    expect(answer.reviewComments).toEqual([]);
    expect(answer.ci).toBeNull();
    const file = answer.files[0];
    expect(file.path).toBe('README.md');
    expect(file.status).toBe('modified');
    expect(file.additions).toBe(1);
    expect(file.deletions).toBe(1);
    expect(file.patch).toContain('diff --git a/README.md b/README.md');
    expect(answer.diff).toContain('diff --git a/README.md b/README.md');
    const comment = answer.issueComments.find((entry: any) => entry.id === '100');
    expect(comment.canUpdate).toBe(true);
    expect(comment.author.username).toBe('mona');
  });

  test('upstream answers for the bound and fork remotes', async () => {
    const bound = data(await call('projectUpstream', { directory: repository, remote: 'origin' }));
    expect(bound.isFork).toBe(false);
    expect(bound.upstream).toBeNull();
    const forked = data(await call('projectUpstream', { directory: repository, remote: 'fork' }));
    expect(forked.isFork).toBe(true);
    expect(forked.upstream).toEqual(expect.objectContaining({ owner: 'mona', name: 'teapot', cloneUrl: `${forge.origin}/mona/teapot.git` }));
  });

  test('project branches requires a selector and lists names', async () => {
    failure(await call('projectBranches', { directory: repository, remote: 'origin' }), 400);
    const answer = data(await call('projectBranches', { directory: repository, remote: 'origin', project: { owner: 'mona', name: 'teapot' } }));
    expect(answer).toEqual(['main', 'feature', 'docs', 'kettle']);
  });

  test('labels and reviewer candidates serve Gitee shapes', async () => {
    const labels = data(await call('listLabels', { directory: repository, remote: 'origin', project: { owner: 'mona', name: 'teapot' } }));
    expect(labels).toEqual([
      { name: 'bug', color: 'e11d21' },
      { name: 'enhancement', color: '84b6eb' },
      { name: 'documentation', color: 'c5def5' },
    ]);
    const candidates = data(await call('listReviewerCandidates', { directory: repository, remote: 'origin', project: { owner: 'mona', name: 'teapot' }, role: 'reviewer' }));
    expect(candidates).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: '7', login: 'mona' }),
      expect.objectContaining({ id: '11', login: 'octo' }),
    ]));
  });

  test('patch reads the pull diff with meta', async () => {
    const answer = data(await call('readChangeRequestPatch', { directory: repository, remote: 'origin', number: 2 }));
    expect(answer.patch).toContain('diff --git a/README.md b/README.md');
    expect(answer.meta).toEqual({ owner: 'mona', repo: 'teapot', number: 2 });
  });

  test('file contents come from base and head refs', async () => {
    const answer = data(await call('readChangeRequestFile', { directory: repository, remote: 'origin', number: 2, path: 'README.md' }));
    expect(answer.original).toBe('teapot main\n');
    expect(answer.modified).toBe('teapot feature\n');
  });

  test('live summaries answer known pulls and skip unknown ones', async () => {
    const answer = data(await call('liveSummaries', {
      refs: [
        { owner: 'mona', repo: 'teapot', number: 2 },
        { owner: 'mona', repo: 'teapot', number: 999 },
        { owner: 'mona', repo: 'teapot', number: 5 },
      ],
      issueRefs: [],
    }));
    expect(answer.summaries).toHaveLength(2);
    const open = answer.summaries.find((summary: any) => summary.number === 2);
    expect(open).toEqual(expect.objectContaining({
      state: 'open', draft: false, mergeable: true, mergeableState: 'clean', checks: null, headSha: SHA_B, base: 'main',
    }));
    const merged = answer.summaries.find((summary: any) => summary.number === 5);
    expect(merged.state).toBe('merged');
    expect(answer.issueSummaries).toEqual([]);
  });

  test('head resolves refs for the pull', async () => {
    const answer = data(await call('readChangeRequestHead', { directory: repository, remote: 'origin', number: 2 }));
    expect(answer).toEqual({ project: { id: '1', owner: 'mona', name: 'teapot' }, headSha: SHA_B, headBranch: 'feature', headOwner: 'mona' });
  });

  test('source resolution answers same-repository classification', async () => {
    const answer = data(await call('resolveChangeRequestSource', {
      directory: repository, remote: 'origin', project: { id: '1', owner: 'mona', name: 'teapot' }, number: 2, expectedHeadSha: SHA_B,
    }));
    expect(answer.classification).toBe('same-repository');
    expect(answer.headRef).toBe('refs/heads/feature');
    expect(answer.headSha).toBe(SHA_B);
    expect(answer.endpoint).toBe(`${forge.origin}/mona/teapot.git`);
  });

  test('a stale head fails source resolution', async () => {
    const error = failure(await call('resolveChangeRequestSource', {
      directory: repository, remote: 'origin', project: { id: '1', owner: 'mona', name: 'teapot' }, number: 2, expectedHeadSha: SHA_D,
    }), 409);
    expect(error.code).toBe('SOURCE_CONTROL_CHANGE_REQUEST_STALE');
  });
});

describe('mutations', () => {
  test('resolveTarget for create carries the head source', async () => {
    const answer = data(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'kettle', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'Kettle works', body: 'From kettle branch' },
    }));
    expect(answer.providerTarget).toEqual({ repoId: 1, owner: 'mona', name: 'teapot', sourceRepoId: 1, sourceOwner: 'mona' });
    expect(answer.target).toEqual(expect.objectContaining({
      repositoryId: 'repo-1', bindingRevision: 1, primaryRemote: 'origin',
      project: { id: '1', owner: 'mona', name: 'teapot' }, head: 'kettle', base: 'main',
    }));
    expect(answer.target.number).toBeUndefined();
  });

  test('create opens a pull request on the bound repository', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'kettle', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'Kettle works', body: 'From kettle branch' },
    }));
    const answer = data(await call('mutation.perform', {
      route: '/pr/create', kind: 'change-request-create', input: { title: 'Kettle works', body: 'From kettle branch', draft: false }, resolved,
    }));
    expect(answer.number).toBe(6);
    const pull = forge.pull(6);
    expect(pull?.headRef).toBe('kettle');
    expect(pull?.baseRef).toBe('main');
    expect(pull?.title).toBe('Kettle works');
    expect(forge.writes).toContainEqual({ method: 'POST', path: '/api/v5/repos/mona/teapot/pulls' });
    const reconciled = data(await call('mutation.reconcile', {
      route: '/pr/create', kind: 'change-request-create', input: { title: 'Kettle works' }, resolved,
    }));
    expect(reconciled).toEqual({ state: 'succeeded', result: { number: 6 } });
  });

  test('create from a fork remote opens a cross-repository pull', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'docs', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'From the fork', headRemote: 'fork' },
    }));
    expect(resolved.providerTarget).toEqual(expect.objectContaining({ sourceRepoId: 2, sourceOwner: 'octo' }));
    const answer = data(await call('mutation.perform', {
      route: '/pr/create', kind: 'change-request-create', input: { title: 'From the fork' }, resolved,
    }));
    expect(answer.number).toBe(6);
    const pull = forge.pull(6);
    expect(pull?.headRepoId).toBe(2);
    expect(pull?.headRef).toBe('docs');
  });

  test('create refuses remotes outside the project network', async () => {
    const error = failure(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'kettle', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'Nope', headRemote: 'stranger' },
    }), 409);
    expect(error.code).toBe('SOURCE_CONTROL_MUTATION_REMOTE_MISMATCH');
    failure(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'kettle', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'Nope', remote: 'stranger' },
    }), 409);
  });

  test('resolveTarget replays a stored resolution unchanged', async () => {
    const replay = { repositoryId: 'repo-1', bindingRevision: 1, primaryRemote: 'origin', project: { id: '1', owner: 'mona', name: 'teapot' }, number: 2 };
    const answer = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2 }),
      kind: 'change-request-update',
      input: { title: 'Renamed' },
      replayOf: { target: replay },
    }));
    expect(answer.target).toEqual(replay);
  });

  test('resolveTarget refuses a moved head', async () => {
    const error = failure(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_D }),
      kind: 'change-request-update',
      input: { title: 'Renamed' },
    }), 409);
    expect(error.code).toBe('SOURCE_CONTROL_MUTATION_TARGET_MISMATCH');
  });

  test('update rewrites the title and reconciles', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-update',
      input: { title: 'Feature: louder alarm' },
    }));
    expect(await call('mutation.perform', {
      route: '/pr/update', kind: 'change-request-update', input: { title: 'Feature: louder alarm' }, resolved,
    })).toEqual({ ok: true, data: {} });
    expect(forge.pull(2)?.title).toBe('Feature: louder alarm');
    expect(data(await call('mutation.reconcile', {
      route: '/pr/update', kind: 'change-request-update', input: { title: 'Feature: louder alarm' }, resolved,
    }))).toEqual({ state: 'succeeded', result: {} });
  });

  test('comments post, update and delete on the right pull', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-comment',
      input: { body: 'Nice work' },
    }));
    data(await call('mutation.perform', { route: '/pr/comment', kind: 'change-request-comment', input: { body: 'Nice work' }, resolved }));
    const context = data(await call('changeRequestContext', { directory: repository, remote: 'origin', number: 2, includeDiff: false, includeCIDetails: false, includeTimeline: false }));
    const created = context.issueComments.find((comment: any) => comment.body === 'Nice work');
    expect(created).toBeTruthy();
    expect(created.author.username).toBe('mona');
    expect(created.canUpdate).toBe(true);

    data(await call('mutation.perform', {
      route: '/pr/comment/update', kind: 'change-request-comment-update',
      input: { commentId: '100', body: 'Updated review' }, resolved,
    }));
    const updated = data(await call('changeRequestContext', { directory: repository, remote: 'origin', number: 2, includeDiff: false, includeCIDetails: false, includeTimeline: false }));
    expect(updated.issueComments.find((comment: any) => comment.id === '100')?.body).toBe('Updated review');

    data(await call('mutation.perform', {
      route: '/pr/comment/delete', kind: 'change-request-comment-delete',
      input: { commentId: '100' }, resolved,
    }));
    const afterDelete = data(await call('changeRequestContext', { directory: repository, remote: 'origin', number: 2, includeDiff: false, includeCIDetails: false, includeTimeline: false }));
    expect(afterDelete.issueComments.find((comment: any) => comment.id === '100')).toBeUndefined();
  });

  test('comment edits refuse comments on other pulls', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-comment-update',
      input: { commentId: '200', body: 'Wrong item' },
    }));
    const error = failure(await call('mutation.perform', {
      route: '/pr/comment/update', kind: 'change-request-comment-update',
      input: { commentId: '200', body: 'Wrong item' }, resolved,
    }), 409);
    expect(error.code).toBe('SOURCE_CONTROL_MUTATION_TARGET_INVALID');
  });

  test('state closes a pull and reconciles', async () => {
    const created = data(await call('mutation.resolveTarget', {
      ...mutationContext({ head: 'kettle', base: 'main' }),
      kind: 'change-request-create',
      input: { title: 'To close' },
    }));
    const pull = data(await call('mutation.perform', {
      route: '/pr/create', kind: 'change-request-create', input: { title: 'To close' }, resolved: created,
    }));
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: pull.number, head: 'kettle', base: 'main' }),
      kind: 'change-request-state',
      input: { state: 'closed' },
    }));
    const answer = data(await call('mutation.perform', {
      route: '/pr/state', kind: 'change-request-state', input: { state: 'closed' }, resolved,
    }));
    expect(answer).toEqual({ state: 'closed' });
    expect(forge.pull(pull.number)?.state).toBe('closed');
    expect(data(await call('mutation.reconcile', {
      route: '/pr/state', kind: 'change-request-state', input: { state: 'closed' }, resolved,
    }))).toEqual({ state: 'succeeded', result: { state: 'closed' } });
  });

  test('labels replace the whole set and reconcile', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-labels',
      input: { names: ['enhancement'] },
    }));
    data(await call('mutation.perform', {
      route: '/pr/labels', kind: 'change-request-labels', input: { names: ['enhancement'] }, resolved,
    }));
    expect(forge.pull(2)?.labels).toEqual(['enhancement']);
    expect(forge.writes).toContainEqual({ method: 'PUT', path: '/api/v5/repos/mona/teapot/pulls/2/labels' });
    expect(data(await call('mutation.reconcile', {
      route: '/pr/labels', kind: 'change-request-labels', input: { names: ['enhancement'] }, resolved,
    }))).toEqual({ state: 'succeeded', result: {} });
  });

  test('reviewers replace the tester set and reconcile', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-reviewers',
      input: { names: ['mona', 'octo'] },
    }));
    data(await call('mutation.perform', {
      route: '/pr/reviewers', kind: 'change-request-reviewers', input: { names: ['mona', 'octo'] }, resolved,
    }));
    expect(forge.pull(2)?.testers.sort()).toEqual(['mona', 'octo']);
    expect(data(await call('mutation.reconcile', {
      route: '/pr/reviewers', kind: 'change-request-reviewers', input: { names: ['octo', 'mona'] }, resolved,
    }))).toEqual({ state: 'succeeded', result: {} });
  });

  test('merge refuses a moved head and then merges with squash', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 2, head: 'feature', base: 'main', headSha: SHA_B }),
      kind: 'change-request-merge',
      input: { method: 'squash' },
    }));
    forge.push('feature', SHA_D);
    const error = failure(await call('mutation.perform', {
      route: '/pr/merge', kind: 'change-request-merge', input: { method: 'squash' }, resolved,
    }), 409);
    expect(error.code).toBe('SOURCE_CONTROL_MUTATION_TARGET_MISMATCH');

    forge.push('feature', SHA_B);
    const answer = data(await call('mutation.perform', {
      route: '/pr/merge', kind: 'change-request-merge', input: { method: 'squash' }, resolved,
    }));
    expect(answer).toEqual({ merged: true });
    expect(forge.writes).toContainEqual({ method: 'PUT', path: '/api/v5/repos/mona/teapot/pulls/2/merge' });
    expect(forge.pull(2)?.state).toBe('merged');
    expect(data(await call('mutation.reconcile', {
      route: '/pr/merge', kind: 'change-request-merge', input: { method: 'squash' }, resolved,
    }))).toEqual({ state: 'succeeded', result: { merged: true } });
    const status = data(await call('changeRequestStatus', { directory: repository, remote: 'origin', branch: 'feature', force: false }));
    expect(status.changeRequest.state).toBe('merged');
  });

  test('merge refuses a non-open pull', async () => {
    const resolved = data(await call('mutation.resolveTarget', {
      ...mutationContext({ number: 5, head: 'docs', base: 'main', headSha: SHA_C }),
      kind: 'change-request-merge',
      input: { method: 'merge' },
    }));
    failure(await call('mutation.perform', {
      route: '/pr/merge', kind: 'change-request-merge', input: { method: 'merge' }, resolved,
    }), 409);
  });
});

describe('unsupported facets', () => {
  test('issues are not offered (Gitee issue numbers are strings)', async () => {
    failure(await call('listIssues', { directory: repository, remote: 'origin', page: 1, state: 'open' }), 501);
    failure(await call('getIssue', { directory: repository, remote: 'origin', number: 1 }), 501);
    failure(await call('issueComments', { directory: repository, remote: 'origin', number: 2 }), 501);
    failure(await call('reviewState', { directory: repository, remote: 'origin', number: 2 }), 501);
  });
});
