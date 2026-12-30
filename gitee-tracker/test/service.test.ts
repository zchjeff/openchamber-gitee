import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

import {
  SERVICE_HOST_PATH,
  SOURCE_CONTROL_OUTBOUND_METHODS,
  TRACKER_OUTBOUND_PATH,
  TRACKER_PROVIDER_PATH,
} from '@openchamber/sdk';

import { startFakeGitee, type FakeGitee } from './fake-gitee';

// The tests spawn the BUILT service (service/main.js, node target) against a
// fake Gitee forge and a fake OpenChamber host, exactly like the real host
// would: settings over /service/call, forge traffic relayed through
// /tracker/outbound with per-handle grants.

const serviceToken = 'service-token-for-test';
const giteeToken = 'gitee-token-for-test';
const PROVIDER = 'ext-gitee-tracker';
const MONA = { id: '1001', login: 'mona' } as const;

type HandleGrant = { origin: string; token: string | null; methods: string[] };

type CallOptions = {
  /** Where the handle's requests are relayed to (defaults to the forge). */
  origin?: string;
  /** The credential the host attaches; null for a probe handle. */
  token?: string | null;
  /** false restricts the handle to GET, like a read handle. */
  write?: boolean;
  account?: { id: string; login: string | null } | null;
};

let forge: FakeGitee;
let serviceOrigin: string;
let serviceProc: ChildProcess;
let hostServer: ReturnType<typeof Bun.serve> | null = null;

/** What the extension's settings card has stored. */
let storedSettings: Record<string, string> = { repos: 'octo/tea, octo/ops', enterprises: 'acme' };

const handles = new Map<string, HandleGrant>();
let handleCount = 0;
let requestCount = 0;

const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    if (address == null || typeof address !== 'object') reject(new Error('no free port'));
    else resolve(address.port);
    server.close();
  });
});

const newHandle = (options: CallOptions): string => {
  handleCount += 1;
  const handle = `handle-${handleCount}`;
  handles.set(handle, {
    origin: options.origin ?? forge.origin,
    token: options.token === undefined ? giteeToken : options.token,
    methods: options.write === false ? ['GET'] : SOURCE_CONTROL_OUTBOUND_METHODS,
  });
  return handle;
};

const call = async (
  method: string,
  input: unknown,
  options: CallOptions = {},
): Promise<{ ok: boolean; data?: any; error?: { message: string; status?: number; code?: string } }> => {
  const response = await fetch(`${serviceOrigin}${TRACKER_PROVIDER_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${serviceToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      v: 1,
      requestId: `req-${requestCount += 1}`,
      method,
      provider: PROVIDER,
      session: {
        instance: options.origin ?? forge.origin,
        handle: newHandle(options),
        account: options.account === undefined ? { id: MONA.id, login: MONA.login } : options.account,
      },
      input,
    }),
  });
  expect(response.status).toBe(200);
  return await response.json() as { ok: boolean; data?: any; error?: { message: string; status?: number; code?: string } };
};

const read = async (method: string, input: unknown, options?: CallOptions): Promise<any> => {
  const answer = await call(method, input, options);
  expect(answer.ok).toBe(true);
  return answer.data;
};


const serviceJson = async (
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<{ status: number; json: any }> => {
  const response = await fetch(`${serviceOrigin}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${serviceToken}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() as any };
};

const withWorkflowSettings = async <T>(run: () => Promise<T>): Promise<T> => {
  const previous = storedSettings;
  storedSettings = { ...previous, token: giteeToken, instance: forge.origin };
  try {
    return await run();
  } finally {
    storedSettings = previous;
  }
};

beforeAll(async () => {
  forge = await startFakeGitee({ token: giteeToken });

  // The fake OpenChamber host: settings calls and the outbound relay.
  hostServer = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === SERVICE_HOST_PATH && request.method === 'POST') {
        if (request.headers.get('authorization') !== `Bearer ${serviceToken}`) {
          return Response.json({ error: { message: 'unauthorized', code: 'UNAUTHORIZED' } }, { status: 401 });
        }
        const body = await request.json() as { method?: string };
        if (body.method !== 'settings.read') {
          return Response.json({ error: { message: `unknown method ${body.method}`, code: 'UNKNOWN_METHOD' } }, { status: 404 });
        }
        return Response.json({ result: { settings: storedSettings } });
      }
      if (url.pathname === TRACKER_OUTBOUND_PATH && request.method === 'POST') {
        const handle = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
        const grant = handles.get(handle);
        if (!grant) {
          return Response.json({ error: { message: 'unknown handle', code: 'UNKNOWN_HANDLE' } }, { status: 403 });
        }
        const body = await request.json() as {
          method: string;
          path: string;
          query?: Record<string, string>;
          headers?: Record<string, string>;
          body?: string;
        };
        if (!grant.methods.includes(body.method)) {
          return Response.json({ error: { message: `${body.method} is not allowed on this handle`, code: 'METHOD_NOT_ALLOWED' } }, { status: 403 });
        }
        const target = new URL(body.path, grant.origin);
        if (target.origin !== grant.origin) {
          return Response.json({ error: { message: 'the request left the instance origin', code: 'OFF_ORIGIN' } }, { status: 403 });
        }
        if (body.query) {
          for (const [name, value] of Object.entries(body.query)) target.searchParams.set(name, value);
        }
        const headers = new Headers();
        for (const [name, value] of Object.entries(body.headers ?? {})) headers.set(name, value);
        if (grant.token) headers.set('authorization', `token ${grant.token}`);
        try {
          const relayed = await fetch(target, { method: body.method, headers, body: body.body });
          return Response.json({
            status: relayed.status,
            headers: { 'content-type': relayed.headers.get('content-type') ?? 'application/json' },
            body: await relayed.text(),
          });
        } catch (error) {
          return Response.json({
            status: 502,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message: error instanceof Error ? error.message : String(error) }),
          });
        }
      }
      return new Response('not found', { status: 404 });
    },
  });

  const serviceEntry = fileURLToPath(new URL('../service/main.js', import.meta.url));
  if (!existsSync(serviceEntry)) {
    throw new Error('service/main.js is missing: run `bun run build` before `bun test`.');
  }
  const port = await freePort();
  serviceProc = spawn('node', [serviceEntry], {
    env: {
      ...process.env,
      OPENCHAMBER_SERVICE_PORT: String(port),
      OPENCHAMBER_SERVICE_TOKEN: serviceToken,
      OPENCHAMBER_HOST_CALLBACK_URL: `http://127.0.0.1:${hostServer.port}`,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  serviceProc.stderr?.on('data', (chunk) => { stderr += String(chunk); });
  const spawnFailure = new Promise<never>((_, reject) => {
    serviceProc.on('error', (error) => reject(new Error(`The service could not start: ${error.message}\n${stderr}`)));
  });
  const healthy = (async () => {
    const deadline = Date.now() + 10_000;
    for (;;) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { headers: { authorization: `Bearer ${serviceToken}` } });
        if (response.status === 200) return undefined;
      } catch { /* not listening yet */ }
      if (Date.now() > deadline) throw new Error(`The service did not become healthy.\n${stderr}`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  })();
  await Promise.race([healthy, spawnFailure]);
  serviceOrigin = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  serviceProc?.kill();
  hostServer?.stop(true);
  await forge?.close();
});

// ---------------------------------------------------------------------------
// Transport

test('health answers with the service bearer', async () => {
  const response = await fetch(`${serviceOrigin}/health`, { headers: { authorization: `Bearer ${serviceToken}` } });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test('requests without the service bearer are refused', async () => {
  const response = await fetch(`${serviceOrigin}${TRACKER_PROVIDER_PATH}`, { method: 'POST', body: '{}' });
  expect(response.status).toBe(401);
});

test('junk provider requests are refused', async () => {
  const response = await fetch(`${serviceOrigin}${TRACKER_PROVIDER_PATH}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${serviceToken}`, 'content-type': 'application/json' },
    body: 'not-json{',
  });
  expect(response.status).toBe(400);
});

// ---------------------------------------------------------------------------
// auth

test('auth.probe recognizes a Gitee server even without a credential', async () => {
  // A probe handle carries no credential: the forge answers 401 JSON.
  const data = await read('auth.probe', {}, { token: null, write: false });
  expect(data).toEqual({ supported: true });
});

test('auth.probe reports an unresponsive server', async () => {
  const data = await read('auth.probe', {}, { origin: 'http://127.0.0.1:9', token: null, write: false });
  expect(data.supported).toBe(false);
});

test('auth.verify answers the connected account', async () => {
  const data = await read('auth.verify', {});
  expect(data).toEqual({
    account: { id: '1001', login: 'mona', name: 'Mona Gitee', avatarUrl: 'https://gitee.com/assets/mona.png' },
  });
});

test('auth.verify rejects a wrong Gitee token', async () => {
  const answer = await call('auth.verify', {}, { token: 'gitee-wrong-token' });
  expect(answer.ok).toBe(false);
  expect(answer.error?.status).toBe(401);
});

// ---------------------------------------------------------------------------
// items.list

test('items.list answers open issues across every container', async () => {
  const data = await read('items.list', { state: 'open', people: 'any', priority: 'all' });
  expect(data.items.map((item: any) => item.id)).toEqual(['I1T', 'I4T', 'I5T', 'I2T', 'I1O', 'I1E', 'I2E']);
  expect(data.cursor).toBeNull();
  expect(data.hasMore).toBe(false);
});

test('items.list maps a summary faithfully', async () => {
  const data = await read('items.list', { state: 'open', people: 'any', priority: 'all' });
  const item = data.items.find((candidate: any) => candidate.id === 'I1T');
  expect(item).toEqual({
    id: 'I1T',
    identifier: 'I1T',
    title: 'Steep timer loses a second each minute',
    url: 'https://gitee.com/octo/tea/issues/I1T',
    state: { id: 'open', name: '待办的', category: 'todo' },
    priority: 'high',
    labels: [{ id: '1', name: 'bug', color: '#e5484d' }],
    fields: [
      { id: 'type', label: 'Type', value: '任务' },
      { id: 'priority', label: 'Priority', value: '主要' },
      { id: 'deadline', label: 'Deadline', value: '2026-12-20T00:00:00+08:00' },
      { id: 'plan-start', label: 'Plan start', value: '2026-12-01T00:00:00+08:00' },
      { id: 'scheduled', label: 'Estimated', value: '5 days' },
    ],
    assignee: { name: 'Mona Gitee', avatarUrl: 'https://gitee.com/assets/mona.png' },
    container: { id: 'repo:octo/tea', key: 'octo/tea', name: 'octo/tea' },
    updatedAt: '2026-11-02T10:00:00+08:00',
  });
  expect(item.provider).toBeUndefined();
});

test('items.list filters by people', async () => {
  const mine = await read('items.list', { state: 'open', people: 'me', priority: 'all' });
  expect(mine.items.map((item: any) => item.id)).toEqual(['I1T', 'I5T', 'I2T', 'I1E']);

  const created = await read('items.list', { state: 'all', people: 'created', priority: 'all' });
  expect(created.items.map((item: any) => item.id)).toEqual(['I1T', 'I2T', 'I3T', 'I4T', 'I5T', 'I6T', 'I1O']);
});

test('items.list filters by priority', async () => {
  const urgent = await read('items.list', { state: 'open', people: 'any', priority: 'urgent' });
  expect(urgent.items.map((item: any) => item.id)).toEqual(['I2T', 'I2E']);

  const unassigned = await read('items.list', { state: 'open', people: 'any', priority: 'none' });
  expect(unassigned.items.map((item: any) => item.id)).toEqual(['I4T']);
});

test('items.list filters by state', async () => {
  const done = await read('items.list', { state: 'done', people: 'any', priority: 'all' });
  expect(done.items.map((item: any) => item.id)).toEqual(['I3T']);

  const canceled = await read('items.list', { state: 'canceled', people: 'any', priority: 'all' });
  expect(canceled.items.map((item: any) => item.id)).toEqual(['I6T']);

  const all = await read('items.list', { state: 'all', people: 'any', priority: 'all' });
  expect(all.items.map((item: any) => item.id)).toEqual(['I1T', 'I2T', 'I3T', 'I4T', 'I5T', 'I6T', 'I1O', 'I1E', 'I2E']);
});

test('items.list searches by query (server-side for repos, post-filtered for enterprises)', async () => {
  const data = await read('items.list', { state: 'all', people: 'any', priority: 'all', query: 'kettle' });
  expect(data.items.map((item: any) => item.id)).toEqual(['I2T', 'I4T', 'I1E', 'I2E']);
});

test('items.list serves a single container', async () => {
  const ops = await read('items.list', { state: 'all', people: 'any', priority: 'all', containerId: 'repo:octo/ops' });
  expect(ops.items.map((item: any) => item.id)).toEqual(['I1O']);

  const enterprise = await read('items.list', { state: 'all', people: 'any', priority: 'all', containerId: 'ent:acme' });
  expect(enterprise.items.map((item: any) => item.id)).toEqual(['I1E', 'I2E']);

  const unknown = await read('items.list', { state: 'all', people: 'any', priority: 'all', containerId: 'repo:octo/nope' });
  expect(unknown).toEqual({ items: [], cursor: null, hasMore: false });
});

test('items.list paginates with a cursor', async () => {
  const previousSettings = storedSettings;
  storedSettings = { repos: 'octo/paged', enterprises: '' };
  try {
    const input = { state: 'open', people: 'any', priority: 'all', containerId: 'repo:octo/paged' };
    const first = await read('items.list', input);
    expect(first.items).toHaveLength(100);
    expect(first.items[0].id).toBe('P001');
    expect(first.items[99].id).toBe('P100');
    expect(first.hasMore).toBe(true);
    expect(typeof first.cursor).toBe('string');

    const second = await read('items.list', { ...input, cursor: first.cursor });
    expect(second.items.map((item: any) => item.id)).toEqual(
      Array.from({ length: 30 }, (_, index) => `P${String(101 + index).padStart(3, '0')}`),
    );
    expect(second.cursor).toBeNull();
    expect(second.hasMore).toBe(false);
  } finally {
    storedSettings = previousSettings;
  }
});

test('items.list rejects a foreign cursor', async () => {
  const answer = await call('items.list', { state: 'open', people: 'any', priority: 'all', cursor: 'not-a-cursor' });
  expect(answer.ok).toBe(false);
  expect(answer.error?.status).toBe(400);
});

// ---------------------------------------------------------------------------
// items.get

test('items.get answers an issue with comments', async () => {
  const data = await read('items.get', { id: 'I1T' });
  expect(data.item.description).toBe('Over a ten minute steep the timer ends nine seconds early. The interval is 999 ms.');
  expect(data.item.comments).toEqual([
    {
      id: '1',
      body: 'Reproduced with the kitchen clock.',
      createdAt: '2026-11-02T09:10:00+08:00',
      author: { name: 'Octo Kettle', avatarUrl: 'https://gitee.com/assets/kettle.png' },
    },
  ]);
  expect(data.item.children).toBeUndefined();
  expect(data.item.parent).toBeUndefined();
});

test('items.get answers children and parents', async () => {
  const parent = await read('items.get', { id: 'I5T' });
  expect(parent.item.children).toHaveLength(1);
  expect(parent.item.children[0].identifier).toBe('I4T');
  expect(parent.item.childrenMore).toBe(false);
  expect(parent.item.parent).toBeUndefined();

  // OpenChamber upper-cases identifiers; the lower-cased id still resolves.
  const child = await read('items.get', { id: 'i4t' });
  expect(child.item.id).toBe('I4T');
  expect(child.item.parent.identifier).toBe('I5T');
});

test('items.get answers null for an unknown issue', async () => {
  const data = await read('items.get', { id: 'I9Z' });
  expect(data.item).toBeNull();
});

// ---------------------------------------------------------------------------
// items.updateState

test('items.updateState patches the owner-level endpoint', async () => {
  const data = await read('items.updateState', { id: 'I1T', stateId: 'progressing' });
  expect(data.item.state).toEqual({ id: 'progressing', name: '进行中', category: 'in-progress' });
  expect(forge.state.lastPatch).toEqual({ path: '/api/v5/repos/octo/issues/I1T', body: { repo: 'tea', state: 'progressing' } });

  const issue = forge.state.findIssue('I1T');
  if (issue) { issue.state = 'open'; issue.issue_state = '待办的'; }
});

test('items.updateState on an enterprise issue patches the enterprise endpoint', async () => {
  const data = await read('items.updateState', { id: 'I2E', stateId: 'closed' });
  expect(data.item.state.id).toBe('closed');
  expect(forge.state.lastPatch).toEqual({ path: '/api/v5/enterprises/acme/issues/I2E', body: { state: 'closed' } });

  const issue = forge.state.findIssue('I2E');
  if (issue) { issue.state = 'progressing'; issue.issue_state = '进行中'; }
});

test('items.updateState answers null for an unknown issue', async () => {
  const data = await read('items.updateState', { id: 'I9Z', stateId: 'closed' });
  expect(data.item).toBeNull();
});

test('items.updateState rejects an unknown state', async () => {
  const answer = await call('items.updateState', { id: 'I1T', stateId: 'paused' });
  expect(answer.ok).toBe(false);
  expect(answer.error?.status).toBe(400);
});

// ---------------------------------------------------------------------------
// states.list

test('states.list answers the Gitee workflow', async () => {
  const data = await read('states.list', { containerId: 'repo:octo/tea' });
  expect(data.states).toEqual([
    { id: 'open', name: '待办的', category: 'todo', position: 0 },
    { id: 'progressing', name: '进行中', category: 'in-progress', position: 1 },
    { id: 'closed', name: '已完成', category: 'done', position: 2 },
    { id: 'rejected', name: '已拒绝', category: 'canceled', position: 3 },
  ]);
});

// ---------------------------------------------------------------------------
// containers.list

test('containers.list answers the configured repos and enterprises', async () => {
  const data = await read('containers.list', {});
  expect(data.containers).toEqual([
    { id: 'repo:octo/tea', key: 'octo/tea', name: 'Tea Board' },
    { id: 'repo:octo/ops', key: 'octo/ops', name: 'Operations' },
    { id: 'ent:acme', key: 'acme', name: 'Acme Inc', kind: 'project' },
  ]);
});

test('containers.list falls back to the account repositories and enterprises', async () => {
  const previousSettings = storedSettings;
  storedSettings = {};
  try {
    const data = await read('containers.list', {});
    expect(data.containers).toEqual([
      { id: 'repo:octo/tea', key: 'octo/tea', name: 'Tea Board' },
      { id: 'repo:octo/ops', key: 'octo/ops', name: 'Operations' },
      { id: 'repo:octo/paged', key: 'octo/paged', name: 'Paged Board' },
      { id: 'ent:acme', key: 'acme', name: 'Acme Inc', kind: 'project' },
    ]);
  } finally {
    storedSettings = previousSettings;
  }
});

test('items.list falls back to account repositories and enterprises', async () => {
  const previous = storedSettings;
  storedSettings = {};
  try {
    const repoItems = await read('items.list', { state: 'open', containerId: 'repo:octo/tea', people: 'any', priority: 'all' });
    expect(repoItems.items.map((item: any) => item.id)).toContain('I1T');
    const entItems = await read('items.list', { state: 'open', containerId: 'ent:acme', people: 'any', priority: 'all' });
    expect(entItems.items.map((item: any) => item.id)).toEqual(['I1E', 'I2E']);
  } finally {
    storedSettings = previous;
  }
});

// ---------------------------------------------------------------------------
// items.liveSummaries

test('items.liveSummaries answers in input order, upper-cased', async () => {
  const data = await read('items.liveSummaries', { identifiers: ['i1t', 'I1O', 'I1E', 'I9Z'] });
  expect(data.items).toEqual([
    { identifier: 'I1T', title: 'Steep timer loses a second each minute', state: { name: '待办的', category: 'todo' } },
    { identifier: 'I1O', title: 'Rotate the pantry keys', state: { name: '待办的', category: 'todo' } },
    { identifier: 'I1E', title: 'Site kettle leaks', state: { name: '待办的', category: 'todo' } },
  ]);
});

// ---------------------------------------------------------------------------
// comments.create

test('comments.create posts through the issue repository', async () => {
  const body = 'Session link: http://127.0.0.1:5173/session/abc';
  const data = await read('comments.create', { identifier: 'i1t', body });
  expect(typeof data.comment?.id).toBe('string');
  expect(forge.state.lastCommentPost).toEqual({ path: '/api/v5/repos/octo/tea/issues/I1T/comments', body });
  expect(forge.state.notesOf('I1T')).toHaveLength(2);
  forge.state.findIssue('I1T')?.notes.pop();
});

test('comments.create on an enterprise issue posts through its repository', async () => {
  const data = await read('comments.create', { identifier: 'I1E', body: 'Enterprise session note.' });
  expect(data.comment?.id).toBeTruthy();
  expect(forge.state.lastCommentPost).toEqual({ path: '/api/v5/repos/acme/site/issues/I1E/comments', body: 'Enterprise session note.' });
  forge.state.findIssue('I1E')?.notes.pop();
});

test('comments.create answers null for an unknown issue', async () => {
  const data = await read('comments.create', { identifier: 'I9Z', body: 'Nope.' });
  expect(data.comment).toBeNull();
});


// ---------------------------------------------------------------------------
// Workflow panel routes (/workflow/items, /workflow/comment)

test('GET /workflow/items returns requirement issues with container metadata', async () => {
  await withWorkflowSettings(async () => {
    const { status, json } = await serviceJson('GET', '/workflow/items?type=requirement');
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.configured).toBe(true);
    expect(json.type).toBe('requirement');
    expect(json.items.map((item: any) => item.id)).toEqual(['I3T']);
    const [item] = json.items;
    expect(item).toMatchObject({
      title: 'Pantry shelf for the tea boxes',
      category: 'requirement',
      containerId: 'repo:octo/tea',
      containerKey: 'octo/tea',
      containerName: 'octo/tea',
      url: 'https://gitee.com/octo/tea/issues/I3T',
    });
    expect(item.issueType).toContain('需求');
    expect(item.state.name).toBe('已完成');
  });
});

test('GET /workflow/items splits bugs and tasks across repositories and enterprises', async () => {
  await withWorkflowSettings(async () => {
    const bugs = await serviceJson('GET', '/workflow/items?type=bug');
    expect(bugs.status).toBe(200);
    expect(bugs.json.items.map((item: any) => item.id).sort()).toEqual(['I1E', 'I2T']);
    expect(bugs.json.items.find((item: any) => item.id === 'I1E')).toMatchObject({
      containerId: 'ent:acme',
      containerKey: 'acme',
      issueType: '缺陷',
    });
    const tasks = await serviceJson('GET', '/workflow/items?type=task');
    expect(tasks.status).toBe(200);
    expect(tasks.json.items.map((item: any) => item.id)).toEqual(expect.arrayContaining(['I1T', 'I4T', 'I5T', 'I6T', 'I1O', 'I2E']));
  });
});

test('GET /workflow/items shows a friendly not-configured state without a token', async () => {
  const previous = storedSettings;
  storedSettings = { repos: 'octo/tea', enterprises: 'acme' };
  try {
    const { status, json } = await serviceJson('GET', '/workflow/items?type=requirement');
    expect(status).toBe(200);
    expect(json).toMatchObject({ ok: true, configured: false, items: [], type: 'requirement' });
    expect(json.message).toContain('尚未配置 Gitee 访问令牌');
    expect(json.hint).toContain('Workflow panel Gitee access token');
    const comment = await serviceJson('POST', '/workflow/comment', { containerId: 'repo:octo/tea', number: 'I3T', body: '示例' });
    expect(comment.status).toBe(200);
    expect(comment.json).toMatchObject({ ok: false, code: 'NOT_CONFIGURED' });
    expect(comment.json.hint).toContain('Settings');
  } finally {
    storedSettings = previous;
  }
});

test('GET /workflow/items validates the type and rejects a refused token', async () => {
  const bad = await serviceJson('GET', '/workflow/items?type=unknown');
  expect(bad.status).toBe(400);
  expect(bad.json.code).toBe('BAD_TYPE');
  const previous = storedSettings;
  storedSettings = { repos: 'octo/tea', enterprises: 'acme', token: 'wrong-token', instance: forge.origin };
  try {
    const refused = await serviceJson('GET', '/workflow/items?type=requirement');
    expect(refused.status).toBe(401);
    expect(refused.json).toMatchObject({ ok: false, code: 'AUTH' });
    expect(refused.json.message).toContain('拒绝了访问令牌');
    expect(refused.json.hint).toContain('Workflow panel Gitee access token');
  } finally {
    storedSettings = previous;
  }
});

test('POST /workflow/comment writes a requirement comment back to Gitee', async () => {
  await withWorkflowSettings(async () => {
    const body = '【评估与拆分】Pantry shelf for the tea boxes\n- T-01 范围确认（1.5 人日）';
    const { status, json } = await serviceJson('POST', '/workflow/comment', {
      containerId: 'repo:octo/tea',
      number: 'I3T',
      body,
    });
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(typeof json.comment?.id).toBe('string');
    expect(json.containerId).toBe('repo:octo/tea');
    expect(json.number).toBe('I3T');
    expect(forge.state.lastCommentPost).toEqual({ path: '/api/v5/repos/octo/tea/issues/I3T/comments', body });
    expect(forge.state.notesOf('I3T')).toHaveLength(1);
    forge.state.findIssue('I3T')?.notes.pop();
  });
});

test('POST /workflow/comment writes a bug comment for an enterprise issue', async () => {
  await withWorkflowSettings(async () => {
    const body = '【发送给测试】复现步骤：打开站点 → 点击烧水 → 观察漏水。';
    const { status, json } = await serviceJson('POST', '/workflow/comment', {
      containerId: 'ent:acme',
      number: 'I1E',
      body,
    });
    expect(status).toBe(200);
    expect(json.ok).toBe(true);
    expect(forge.state.lastCommentPost).toEqual({ path: '/api/v5/repos/acme/site/issues/I1E/comments', body });
    expect(forge.state.notesOf('I1E')).toHaveLength(1);
    forge.state.findIssue('I1E')?.notes.pop();
  });
});

test('POST /workflow/comment validates input and unknown issues', async () => {
  await withWorkflowSettings(async () => {
    const empty = await serviceJson('POST', '/workflow/comment', { containerId: 'repo:octo/tea', number: 'I3T', body: '  ' });
    expect(empty.status).toBe(400);
    expect(empty.json.code).toBe('EMPTY_COMMENT');
    const missing = await serviceJson('POST', '/workflow/comment', { containerId: 'repo:octo/tea', number: 'I9Z', body: 'test' });
    expect(missing.status).toBe(404);
    expect(missing.json.code).toBe('NOT_FOUND');
    const unknownContainer = await serviceJson('POST', '/workflow/comment', { containerId: 'repo:nope/none', number: 'I1T', body: 'test' });
    expect(unknownContainer.status).toBe(404);
    const wrongMethod = await serviceJson('GET', '/workflow/comment');
    expect(wrongMethod.status).toBe(405);
  });
});

// ---------------------------------------------------------------------------
// handle safety


test('writes are refused on a read-only handle', async () => {
  forge.state.clearLastPatch();
  const answer = await call('items.updateState', { id: 'I1T', stateId: 'progressing' }, { write: false });
  expect(answer.ok).toBe(false);
  expect(answer.error?.status).toBe(403);
  expect(answer.error?.code).toBe('METHOD_NOT_ALLOWED');
  expect(forge.state.findIssue('I1T')?.state).toBe('open');
  expect(forge.state.lastPatch).toBeNull();
});
