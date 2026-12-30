// service/main.ts
import http from "node:http";

// ../../openchamber/packages/sdk/src/service-providers.ts
var BROWSER_CONTROL_ACTIONS = [
  "browser.open",
  "browser.snapshot",
  "browser.click",
  "browser.type",
  "browser.select",
  "browser.scroll",
  "browser.back",
  "browser.forward",
  "browser.inspect",
  "browser.capture",
  "browser.resize",
  "browser.close"
];
var BROWSER_PROVIDER_IDLE_MS = 10 * 60000;
var CONTROL_ACTIONS = new Set(BROWSER_CONTROL_ACTIONS);
var SOURCE_CONTROL_PROVIDER_IDLE_MS = 10 * 60000;
var OPENCHAMBER_HOST_CALLBACK_URL = "OPENCHAMBER_HOST_CALLBACK_URL";
var postOutbound = async (url, handle, request, timeoutMs, fail) => {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${handle}`, "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs + 5000)
    });
  } catch (error) {
    throw fail(`OpenChamber did not answer: ${error instanceof Error ? error.message : String(error)}`, "HOST_UNAVAILABLE", 0);
  }
  let answer;
  try {
    answer = Object(await response.json());
  } catch {
    throw fail("OpenChamber answered with something other than JSON", "HOST_UNAVAILABLE", response.status);
  }
  if (!response.ok) {
    const message = answer.error?.message;
    const code = answer.error?.code;
    throw fail(String(message) === message && message.length > 0 ? message : `OpenChamber refused the request (${response.status})`, String(code) === code && code.length > 0 ? code : "OUTBOUND_REFUSED", response.status);
  }
  if (!Number.isSafeInteger(answer.status) || String(answer.body) !== answer.body) {
    throw fail("OpenChamber relayed a malformed answer", "HOST_UNAVAILABLE", response.status);
  }
  const headers = {};
  for (const [name, text] of Object.entries(Object(answer.headers ?? {}))) {
    if (String(text) === text)
      headers[name] = text;
  }
  return { status: Number(answer.status), headers, body: answer.body };
};
var NOTIFICATIONS_PROVIDER_IDLE_MS = 10 * 60000;
var readNotificationsAccount = (account) => {
  if (account === null)
    return null;
  if (Object(account) !== account || account === undefined)
    return;
  const { id, login } = account;
  if (String(id) !== id || id.length === 0)
    return;
  if (login !== null && (String(login) !== login || login.length === 0))
    return;
  return { id, login };
};
var TRACKER_PROVIDER_PATH = "/tracker";
var TRACKER_PROVIDER_WIRE_VERSION = 1;
var TRACKER_PROVIDER_METHODS = [
  "auth.probe",
  "auth.verify",
  "items.list",
  "items.get",
  "items.updateState",
  "items.liveSummaries",
  "states.list",
  "containers.list",
  "comments.create"
];
var TRACKER_PROVIDER_ERROR_MESSAGE_MAX = 2000;
var TRACKER_PROVIDER_IDLE_MS = 10 * 60000;
var TRACKER_PROVIDER_LIST_MAX = 100;
var TRACKER_OUTBOUND_PATH = "/tracker/outbound";
var TRACKER_OUTBOUND_TIMEOUT_MS = 20000;
var isTrackerProviderMethod = (value) => TRACKER_PROVIDER_METHODS.some((method) => method === value);
var readTrackerProviderRequest = (body) => {
  let wire;
  try {
    const parsed = JSON.parse(body);
    if (Object(parsed) !== parsed || parsed === null)
      return null;
    wire = parsed;
  } catch {
    return null;
  }
  const { v, requestId, method, provider, session, input } = wire;
  if (v !== TRACKER_PROVIDER_WIRE_VERSION)
    return null;
  if (String(requestId) !== requestId || requestId.length === 0)
    return null;
  if (String(provider) !== provider || provider.length === 0)
    return null;
  if (String(method) !== method || !isTrackerProviderMethod(method))
    return null;
  if (Object(input) !== input || Array.isArray(input))
    return null;
  if (Object(session) !== session || session === null || session === undefined)
    return null;
  const { instance, handle } = session;
  if (String(instance) !== instance || instance.length === 0 || String(handle) !== handle || handle.length === 0)
    return null;
  const account = readNotificationsAccount(session.account);
  if (account === undefined)
    return null;
  return { v: TRACKER_PROVIDER_WIRE_VERSION, requestId, method, provider, session: { instance, handle, account }, input };
};

class TrackerOutboundError extends Error {
  code;
  status;
  constructor(message, code, status) {
    super(message);
    this.name = "TrackerOutboundError";
    this.code = code;
    this.status = status;
  }
}
var createTrackerOutbound = ({ env }) => {
  const base = env[OPENCHAMBER_HOST_CALLBACK_URL];
  if (!base)
    throw new Error(`${OPENCHAMBER_HOST_CALLBACK_URL} is not set: only a service that provides "tracker" can reach a tracker's server.`);
  const url = `${base.replace(/\/+$/, "")}${TRACKER_OUTBOUND_PATH}`;
  return {
    request: (handle, request) => postOutbound(url, handle, request, TRACKER_OUTBOUND_TIMEOUT_MS, (message, code, status) => new TrackerOutboundError(message, code, status))
  };
};
var QUOTA_PROVIDER_IDLE_MS = 10 * 60000;
// ../../openchamber/packages/sdk/src/service-host.ts
var SERVICE_HOST_PATH = "/service/call";
var OPENCHAMBER_HOST_CALLBACK_URL_ENV = "OPENCHAMBER_HOST_CALLBACK_URL";
var SERVICE_HOST_TIMEOUT_MS = 30000;
var SERVICE_SCHEDULE_IDLE_MS = 10 * 60000;
var MENTIONS_IDLE_MS = 10 * 60000;
class ServiceHostError extends Error {
  code;
  status;
  constructor(message, code, status) {
    super(message);
    this.name = "ServiceHostError";
    this.code = code;
    this.status = status;
  }
}
var createServiceHost = ({ env }) => {
  const call = async (method, input) => {
    const base = env[OPENCHAMBER_HOST_CALLBACK_URL_ENV];
    const token = env.OPENCHAMBER_SERVICE_TOKEN;
    if (!base || !token)
      throw new ServiceHostError("This service was not started by OpenChamber.", "HOST_UNAVAILABLE", 0);
    let response;
    try {
      response = await fetch(`${base.replace(/\/+$/, "")}${SERVICE_HOST_PATH}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ method, input }),
        signal: AbortSignal.timeout(SERVICE_HOST_TIMEOUT_MS)
      });
    } catch {
      throw new ServiceHostError("OpenChamber did not answer.", "HOST_UNAVAILABLE", 0);
    }
    const body = await response.json().catch(() => null);
    if (response.ok && body?.result !== undefined)
      return body.result;
    throw new ServiceHostError(body?.error?.message ?? `OpenChamber answered HTTP ${response.status}.`, body?.error?.code ?? "HOST_UNAVAILABLE", response.status);
  };
  return {
    sessions: {
      start: (input) => call("sessions.start", input),
      send: (sessionId, prompt) => call("sessions.send", { sessionId, prompt }),
      retry: (sessionId) => call("sessions.retry", { sessionId }),
      status: (sessionId) => call("sessions.status", { sessionId }),
      lastReply: (sessionId) => call("sessions.lastReply", { sessionId }),
      stop: (sessionId) => call("sessions.stop", { sessionId }),
      answerPermission: (sessionId, requestId, answer) => call("sessions.answerPermission", { sessionId, requestId, ...answer }),
      answerForm: (sessionId, formId, values, message) => call("sessions.answerForm", { sessionId, formId, values, ...message === undefined ? {} : { message } })
    },
    setInstructions: (directory, text) => call("instructions.set", { directory, text }),
    emit: (topic, data) => call("panels.emit", { topic, data }),
    readSettings: () => call("settings.read", {}).then(({ settings }) => settings),
    needsConfiguration: (message) => call("status.set", { needsConfiguration: message }),
    setMark: (target, mark) => call("marks.set", { target, mark }),
    providerAccounts: {
      list: () => call("providerAccounts.list", {}).then(({ providers }) => providers),
      activate: (input) => call("providerAccounts.activate", input)
    }
  };
};
// ../../openchamber/packages/sdk/src/contract.ts
var GUEST_FILE_STAT_KINDS = ["file", "directory", "other", "missing"];
var GUEST_GENERATE_LATE_KEEP_MS = 60 * 60000;
var HOST_REQUEST_ERROR_CODES = [
  "HOST_UNAVAILABLE",
  "HOST_TIMEOUT",
  "HOST_REJECTED",
  "DISCONNECTED",
  "DISABLED",
  "BAD_PATH",
  "NO_INTEGRATION",
  "NO_SERVICE",
  "SERVICE_FAILED",
  "REQUEST_FAILED",
  "RESPONSE_TOO_LARGE",
  "NO_SESSION",
  "SESSION_BUSY",
  "NOT_GRANTED",
  "NO_DIRECTORY",
  "NOT_FOUND",
  "FILE_TOO_LARGE",
  "DENIED",
  "NO_MODEL",
  "MODEL_FAILED",
  "UNSUPPORTED"
];
var SERVICE_STATUS_VALUES = ["stopped", "starting", "ready", "failed"];
var hostRequestErrorCodeSet = new Set(HOST_REQUEST_ERROR_CODES);
var serviceStatusSet = new Set(SERVICE_STATUS_VALUES);
var fileStatKindSet = new Set(GUEST_FILE_STAT_KINDS);
var HOST_PUSH_TYPES = new Set([
  "workspace",
  "shells",
  "ready",
  "directory",
  "session",
  "connection",
  "settings",
  "session-lifecycle",
  "item",
  "resolve",
  "action",
  "service-event",
  "status-control-event",
  "popover-closed",
  "file-open",
  "file-snapshot",
  "file-saved",
  "generate-late",
  "microphone-audio",
  "microphone-ended"
]);

// ../../openchamber/packages/sdk/src/file-editor.ts
var patternExpressions = new Map;
// src/api.ts
class CallError extends Error {
  status;
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
var giteeFailure = (response) => {
  if (response.status === 401)
    return new CallError("Gitee refused the credential.", 401);
  if (response.status === 403)
    return new CallError("Gitee refused the request (rate limit or forbidden).", 403);
  let message = `Gitee answered ${response.status}.`;
  try {
    const parsed = JSON.parse(response.body);
    if (parsed.message)
      message = `Gitee answered ${response.status}: ${parsed.message}`;
  } catch {}
  return new CallError(message, response.status);
};
var giteeApi = (call, method, path, options = {}) => {
  const headers = { accept: "application/json" };
  let body;
  if (options.form) {
    headers["content-type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.form).toString();
  } else if (options.body) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const responseP = call.request({
    method,
    path,
    query: options.query,
    headers,
    body
  });
  return responseP.then((response) => {
    if (response.status >= 400)
      throw giteeFailure(response);
    if (response.status === 204)
      return;
    try {
      return JSON.parse(response.body);
    } catch {
      throw new CallError("Gitee answered with something other than JSON.", 502);
    }
  });
};
var orNull = async (request) => {
  try {
    return await request;
  } catch (error) {
    if (error instanceof CallError && error.status === 404)
      return null;
    throw error;
  }
};
var seg = encodeURIComponent;

// src/settings.ts
var MAX_REPOS = 20;
var MAX_ENTERPRISES = 5;
var DEFAULT_INSTANCE = "https://gitee.com";
var REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var ENTERPRISE_PATTERN = /^[A-Za-z0-9_.-]+$/;
var normalizeEntries = (entries, pattern, cap) => {
  const seen = new Set;
  const found = [];
  for (const entry of entries) {
    if (typeof entry !== "string")
      continue;
    const trimmed = entry.trim();
    if (!trimmed || !pattern.test(trimmed))
      continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key))
      continue;
    seen.add(key);
    found.push(trimmed);
    if (found.length >= cap)
      break;
  }
  return found;
};
var parseList = (value, pattern, cap) => {
  return normalizeEntries((value ?? "").split(/[\n,]+/), pattern, cap);
};
var normalizeRepos = (values) => normalizeEntries(values, REPO_PATTERN, MAX_REPOS);
var parseInstance = (value) => {
  const trimmed = (value ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/.test(trimmed))
    return DEFAULT_INSTANCE;
  try {
    return new URL(trimmed).origin;
  } catch {
    return DEFAULT_INSTANCE;
  }
};
var parseTrackerSettings = (settings) => ({
  repos: parseList(settings.repos, REPO_PATTERN, MAX_REPOS),
  enterprises: parseList(settings.enterprises, ENTERPRISE_PATTERN, MAX_ENTERPRISES),
  token: (settings.token ?? "").trim().slice(0, 4096),
  instance: parseInstance(settings.instance)
});
var repoRefOf = (repository) => {
  const owner = repository?.namespace?.path;
  const repo = repository?.path;
  if (owner && repo)
    return { owner, repo };
  const fullName = repository?.full_name;
  if (fullName && fullName.includes("/")) {
    const [head, ...tail] = fullName.split("/");
    if (head && tail.length > 0)
      return { owner: head, repo: tail.join("/") };
  }
  return null;
};

// src/enterprise-adapter.ts
var enterpriseContainerId = (enterprise) => `ent:${enterprise}`;
var COMMENTS_PAGE_SIZE = 50;

class EnterpriseAdapter {
  call;
  enterprise;
  container;
  supportsQuery = false;
  constructor(call, enterprise, name) {
    this.call = call;
    this.enterprise = enterprise;
    this.container = { id: enterpriseContainerId(enterprise), key: enterprise, name, kind: "project" };
  }
  listIssues(params) {
    return giteeApi(this.call, "GET", `/api/v5/enterprises/${seg(this.enterprise)}/issues`, {
      query: {
        state: params.state,
        page: String(params.page),
        per_page: String(params.perPage),
        sort: "created",
        direction: "desc",
        ...params.assignee ? { assignee: params.assignee } : {},
        ...params.creator ? { creator: params.creator } : {}
      }
    }).then((issues) => issues ?? []);
  }
  getIssue(number) {
    return orNull(giteeApi(this.call, "GET", `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}`));
  }
  async updateIssueState(number, stateId) {
    return orNull(giteeApi(this.call, "PATCH", `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}`, {
      form: { state: stateId }
    }));
  }
  listComments(number) {
    return giteeApi(this.call, "GET", `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}/comments`, {
      query: { page: "1", per_page: String(COMMENTS_PAGE_SIZE) }
    }).then((notes) => notes ?? []);
  }
  async addComment(number, body) {
    const issue = await this.getIssue(number);
    if (!issue)
      return null;
    const repoRef = repoRefOf(issue.repository);
    if (!repoRef)
      return null;
    return orNull(giteeApi(this.call, "POST", `/api/v5/repos/${seg(repoRef.owner)}/${seg(repoRef.repo)}/issues/${seg(number)}/comments`, {
      form: { body }
    }));
  }
  createIssue() {
    return Promise.resolve(null);
  }
}
var fetchEnterprise = async (call, enterprise) => orNull(giteeApi(call, "GET", `/api/v5/enterprises/${seg(enterprise)}`));

// src/gitee.ts
var TRACKER_PROVIDER_FIELDS_MAX = 20;
var PRIORITY_BY_GITEE = ["none", "low", "medium", "high", "urgent"];
var GITEE_PRIORITY_BY_NEUTRAL = {
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4
};
var PRIORITY_LABELS = ["不指定", "不重要", "次要", "主要", "严重"];
var STATE_CATEGORY = {
  open: "todo",
  progressing: "in-progress",
  closed: "done",
  rejected: "canceled"
};
var STATE_NAME = {
  open: "待办的",
  progressing: "进行中",
  closed: "已完成",
  rejected: "已拒绝"
};
var STATE_STREAMS = {
  open: ["open", "progressing"],
  all: ["all"],
  todo: ["open"],
  "in-progress": ["progressing"],
  done: ["closed"],
  canceled: ["rejected"]
};
var WORKFLOW_STATES = [
  { id: "open", name: "待办的", category: "todo", position: 0 },
  { id: "progressing", name: "进行中", category: "in-progress", position: 1 },
  { id: "closed", name: "已完成", category: "done", position: 2 },
  { id: "rejected", name: "已拒绝", category: "canceled", position: 3 }
];
var isWorkflowStateId = (value) => WORKFLOW_STATES.some((state) => state.id === value);
var encodeCursor = (value) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
var decodeCursor = (cursor) => {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (parsed.v !== 1)
      return null;
    if (typeof parsed.ci !== "number" || typeof parsed.si !== "number" || typeof parsed.pg !== "number")
      return null;
    return { v: 1, ci: parsed.ci, si: parsed.si, pg: parsed.pg, skip: typeof parsed.skip === "number" ? parsed.skip : 0 };
  } catch {
    return null;
  }
};
var instanceUrl = (instance, path) => `${instance.replace(/\/+$/, "")}${path}`;
var issueUrl = (raw, instance) => raw.html_url && /^https?:\/\//.test(raw.html_url) ? raw.html_url : instanceUrl(instance, `/issues/${encodeURIComponent(raw.number)}`);
var toPerson = (user) => user ? { name: user.name || user.login || null, avatarUrl: user.avatar_url ?? null } : null;
var toIssueState = (raw) => {
  const state = typeof raw.state === "string" ? raw.state : "";
  if (!state)
    return null;
  const name = (raw.issue_state ?? "").trim() || (raw.issue_state_detail?.title ?? "").trim() || STATE_NAME[state] || state;
  return { id: state, name, category: STATE_CATEGORY[state] ?? null };
};
var toIssueSummary = (raw, instance, container) => {
  const fields = [];
  const type = (raw.issue_type ?? "").trim() || (raw.issue_type_detail?.title ?? "").trim();
  if (type)
    fields.push({ id: "type", label: "Type", value: type.slice(0, 1024) });
  if (raw.priority != null) {
    fields.push({ id: "priority", label: "Priority", value: PRIORITY_LABELS[raw.priority] ?? String(raw.priority) });
  }
  if (raw.deadline)
    fields.push({ id: "deadline", label: "Deadline", value: raw.deadline.slice(0, 1024) });
  if (raw.plan_started_at)
    fields.push({ id: "plan-start", label: "Plan start", value: raw.plan_started_at.slice(0, 1024) });
  if (raw.scheduled_time != null) {
    fields.push({ id: "scheduled", label: "Estimated", value: `${raw.scheduled_time} days`.slice(0, 1024) });
  }
  return {
    id: raw.number,
    identifier: raw.number.toUpperCase(),
    title: raw.title,
    url: issueUrl(raw, instance),
    state: toIssueState(raw),
    priority: raw.priority != null ? PRIORITY_BY_GITEE[raw.priority] ?? "none" : "none",
    labels: (raw.labels ?? []).map((label) => ({ id: String(label.id), name: label.name, color: label.color ?? null })),
    ...fields.length > 0 ? { fields: fields.slice(0, TRACKER_PROVIDER_FIELDS_MAX) } : {},
    assignee: toPerson(raw.assignee),
    ...container ? { container } : {},
    ...typeof raw.updated_at === "string" ? { updatedAt: raw.updated_at } : {}
  };
};
var toNote = (raw) => ({
  id: String(raw.id),
  body: raw.body,
  createdAt: raw.created_at ?? null,
  author: toPerson(raw.user)
});
var toIssueItem = (raw, instance, container, full) => ({
  ...toIssueSummary(raw, instance, container),
  description: raw.body ?? null,
  comments: full.comments.map(toNote),
  ...full.children.length > 0 ? { children: full.children.map((child) => toIssueSummary(child, instance, container)), childrenMore: full.childrenMore } : {},
  ...full.parent ? { parent: toIssueSummary(full.parent, instance, container) } : {}
});
var toLiveSummary = (raw) => {
  const state = toIssueState(raw);
  return {
    identifier: raw.number.toUpperCase(),
    title: raw.title,
    state: { name: state?.name ?? raw.state, category: state?.category ?? "todo" }
  };
};

// src/repo-adapter.ts
var repoContainerId = (owner, repo) => `repo:${owner}/${repo}`;
var COMMENTS_PAGE_SIZE2 = 50;

class RepoAdapter {
  call;
  owner;
  repo;
  container;
  supportsQuery = true;
  constructor(call, owner, repo, name) {
    this.call = call;
    this.owner = owner;
    this.repo = repo;
    this.container = { id: repoContainerId(owner, repo), key: `${owner}/${repo}`, name };
  }
  listIssues(params) {
    return giteeApi(this.call, "GET", `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues`, {
      query: {
        state: params.state,
        page: String(params.page),
        per_page: String(params.perPage),
        sort: "created",
        direction: "desc",
        ...params.query ? { q: params.query } : {},
        ...params.assignee ? { assignee: params.assignee } : {},
        ...params.creator ? { creator: params.creator } : {}
      }
    }).then((issues) => issues ?? []);
  }
  getIssue(number) {
    return orNull(giteeApi(this.call, "GET", `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}`));
  }
  updateIssueState(number, stateId) {
    return orNull(giteeApi(this.call, "PATCH", `/api/v5/repos/${seg(this.owner)}/issues/${seg(number)}`, {
      form: { repo: this.repo, state: stateId }
    }));
  }
  listComments(number) {
    return giteeApi(this.call, "GET", `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}/comments`, {
      query: { page: "1", per_page: String(COMMENTS_PAGE_SIZE2), order: "asc" }
    }).then((notes) => notes ?? []);
  }
  addComment(number, body) {
    return orNull(giteeApi(this.call, "POST", `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}/comments`, {
      form: { body }
    }));
  }
  createIssue(input) {
    const form = { repo: this.repo, title: input.title, body: input.body };
    if (typeof input.parentId === "number" && input.parentId > 0)
      form.parent_id = String(input.parentId);
    if (input.issueType)
      form.issue_type = input.issueType;
    return orNull(giteeApi(this.call, "POST", `/api/v5/repos/${seg(this.owner)}/issues`, { form }));
  }
}
var fetchRepoProject = async (call, owner, repo) => orNull(giteeApi(call, "GET", `/api/v5/repos/${seg(owner)}/${seg(repo)}`));

// src/workflow-config.ts
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
var dataDirOf = (dataDir) => {
  const value = (dataDir ?? process.env.OPENCHAMBER_SERVICE_DATA_DIR ?? "").trim();
  return value || null;
};
var workflowConfigPath = (dataDir) => {
  const dir = dataDirOf(dataDir);
  return dir ? path.join(dir, "workflow-config.json") : null;
};
var readWorkflowConfig = async (dataDir) => {
  const file = workflowConfigPath(dataDir);
  if (!file)
    return null;
  let raw;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object")
    return null;
  const record = parsed;
  const token = typeof record.token === "string" ? record.token.trim().slice(0, 4096) : "";
  if (!token)
    return null;
  return {
    token,
    instance: parseInstance(typeof record.instance === "string" ? record.instance : undefined),
    repos: normalizeRepos(Array.isArray(record.repos) ? record.repos : [])
  };
};
var writeWorkflowConfig = async (config, dataDir) => {
  const file = workflowConfigPath(dataDir);
  if (!file)
    return false;
  const payload = JSON.stringify({
    token: config.token.trim().slice(0, 4096),
    instance: parseInstance(config.instance),
    repos: normalizeRepos(config.repos)
  }, null, 2) + `
`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, payload, { mode: 384 });
  await chmod(file, 384);
  return true;
};
var clearWorkflowConfig = async (dataDir) => {
  const file = workflowConfigPath(dataDir);
  if (!file)
    return false;
  await rm(file, { force: true });
  return true;
};

// service/main.ts
var LIST_PAGE_BUDGET = 24;
var SCAN_PAGE_BUDGET = 4;
var LIVE_SUMMARY_PAGE_BUDGET = 8;
var FALLBACK_REPOS_LIMIT = 20;
var GITEE_PER_PAGE = 50;
var WORKFLOW_PAGE_BUDGET = 2;
var WORKFLOW_ITEMS_MAX = 40;
var WORKFLOW_COMMENT_MAX = 60000;
var WORKFLOW_CHILDREN_MAX = 20;
var WORKFLOW_CHILD_TITLE_MAX = 200;
var WORKFLOW_CHILD_BODY_MAX = 20000;
var port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
var serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? "";
if (!port || !serviceToken) {
  console.error("OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required");
  process.exit(1);
}
var outbound = createTrackerOutbound({ env: process.env });
var host2 = createServiceHost({ env: process.env });
var readTrackerSettings = () => host2.readSettings().then(parseTrackerSettings).catch(() => parseTrackerSettings({}));
var accountEnterprises = async (gitee) => {
  const enterprises = await giteeApi(gitee, "GET", "/api/v5/user/enterprises", {
    query: { page: "1", per_page: String(FALLBACK_REPOS_LIMIT) }
  }).catch(() => []);
  const seen = new Set;
  const found = [];
  for (const enterprise of enterprises ?? []) {
    const path = (enterprise.path ?? enterprise.login ?? "").trim();
    if (!path || seen.has(path.toLowerCase()))
      continue;
    seen.add(path.toLowerCase());
    found.push({ path, name: (enterprise.name ?? "").trim() || path });
    if (found.length >= MAX_ENTERPRISES)
      break;
  }
  return found;
};
var loadAdapters = async (call, scope) => {
  const gitee = { instance: call.instance, request: call.request };
  const settings = scope ?? await readTrackerSettings();
  const adapters = [];
  if (settings.repos.length > 0) {
    for (const full of settings.repos) {
      const [owner, ...rest] = full.split("/");
      adapters.push(new RepoAdapter(gitee, owner, rest.join("/"), full));
    }
  } else {
    const repos = await giteeApi(gitee, "GET", "/api/v5/user/repos", {
      query: { page: "1", per_page: String(FALLBACK_REPOS_LIMIT) }
    }).catch(() => []);
    for (const project of repos ?? []) {
      const ref = repoRefOf(project);
      if (ref)
        adapters.push(new RepoAdapter(gitee, ref.owner, ref.repo, project.full_name));
    }
  }
  const enterprisePaths = settings.enterprises.length > 0 ? settings.enterprises : (await accountEnterprises(gitee)).map((enterprise) => enterprise.path);
  for (const enterprise of enterprisePaths) {
    adapters.push(new EnterpriseAdapter(gitee, enterprise, enterprise));
  }
  return adapters;
};
var resolveIssue = async (adapters, id) => {
  const variants = [...new Set([id, id.toUpperCase(), id.toLowerCase()])];
  for (const adapter of adapters) {
    for (const variant of variants) {
      const issue = await adapter.getIssue(variant);
      if (issue)
        return { adapter, issue };
    }
  }
  return null;
};
var giteePriorityOf = (priority) => {
  if (priority === "all")
    return null;
  if (priority === "none")
    return 0;
  return GITEE_PRIORITY_BY_NEUTRAL[priority] ?? null;
};
var scanIssues = async (adapter, budget, accept, stopAfter) => {
  const found = [];
  let page = 1;
  let exhausted = false;
  while (!exhausted && page <= budget && found.length < stopAfter) {
    const issues = await adapter.listIssues({ state: "all", page, perPage: GITEE_PER_PAGE });
    if (issues.length < GITEE_PER_PAGE)
      exhausted = true;
    for (const issue of issues) {
      if (accept(issue)) {
        found.push(issue);
        if (found.length >= stopAfter)
          break;
      }
    }
    if (!exhausted)
      page += 1;
  }
  return { found, more: !exhausted };
};
var WORKFLOW_TYPES = ["requirement", "task", "bug"];
var isWorkflowType = (value) => WORKFLOW_TYPES.includes(value);
var NOT_CONFIGURED_HINT = '在面板里点「配置」粘贴 Gitee 私人令牌（需要 issues、notes、projects、user_info 权限）；也可在 Settings → Integrations → Gitee 的 "Workflow panel Gitee access token" 中配置。';
var readWizardConfig = () => readWorkflowConfig().catch(() => null);
var readEffectiveWorkflowConfig = async () => {
  const [settings, wizard] = await Promise.all([readTrackerSettings(), readWizardConfig()]);
  if (wizard) {
    return {
      source: "wizard",
      token: wizard.token,
      instance: wizard.instance,
      repos: wizard.repos,
      enterprises: settings.enterprises,
      autoRepos: wizard.repos.length === 0,
      wizard
    };
  }
  return {
    source: settings.token ? "settings" : "none",
    token: settings.token,
    instance: settings.instance,
    repos: settings.repos,
    enterprises: settings.enterprises,
    autoRepos: settings.repos.length === 0,
    wizard: null
  };
};
var directGiteeCall = (instanceValue, token) => {
  const instance = instanceValue.replace(/\/+$/, "");
  return {
    instance,
    request: async (options) => {
      const target = new URL(`${instance}${options.path.startsWith("/") ? options.path : `/${options.path}`}`);
      for (const [name, value] of Object.entries(options.query ?? {}))
        target.searchParams.set(name, value);
      const headers = new Headers;
      for (const [name, value] of Object.entries(options.headers ?? {}))
        headers.set(name, value);
      headers.set("authorization", `token ${token}`);
      try {
        const response = await fetch(target, {
          method: options.method,
          headers,
          body: options.body,
          signal: AbortSignal.timeout(15000)
        });
        return {
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          body: await response.text()
        };
      } catch {
        throw new CallError("Gitee did not answer the Workflow panel request.", 502);
      }
    }
  };
};
var workflowGitee = async () => {
  const config = await readEffectiveWorkflowConfig();
  if (!config.token) {
    return {
      configured: false,
      message: "尚未配置 Gitee 访问令牌，下面显示示例工作流。",
      hint: NOT_CONFIGURED_HINT
    };
  }
  return {
    configured: true,
    call: directGiteeCall(config.instance, config.token),
    token: config.token,
    source: config.source === "wizard" ? "wizard" : "settings",
    repos: config.repos,
    enterprises: config.enterprises
  };
};
var workflowTypeOf = (issue) => {
  const type = `${issue.issue_type ?? ""} ${issue.issue_type_detail?.title ?? ""}`.trim();
  if (/需求|requirement|feature|story/i.test(type))
    return "requirement";
  if (/缺陷|bug|defect|故障/i.test(type))
    return "bug";
  return "task";
};
var issueTypeLabel = (issue) => (issue.issue_type ?? "").trim() || (issue.issue_type_detail?.title ?? "").trim() || "任务";
var workflowItemOf = (issue, instance, adapter) => {
  const summary = toIssueSummary(issue, instance, adapter.container);
  return {
    id: summary.id,
    number: issue.number,
    title: summary.title,
    description: issue.body ?? "",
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
    dueAt: issue.deadline ?? null
  };
};
var workflowStateRank = (item) => {
  const category = item.state?.category;
  if (category === "in-progress")
    return 0;
  if (category === "todo")
    return 1;
  if (category === "done")
    return 2;
  if (category === "canceled")
    return 3;
  return 4;
};
var workflowActiveStreams = ["open", "progressing"];
var workflowClosedStreams = ["closed", "rejected"];
var workflowItems = async (url) => {
  const type = url.searchParams.get("type") ?? "requirement";
  if (!isWorkflowType(type)) {
    return { status: 400, body: { ok: false, code: "BAD_TYPE", message: `Unknown workflow type ${type}.` } };
  }
  const scopeParam = url.searchParams.get("scope");
  if (scopeParam !== null && scopeParam !== "active" && scopeParam !== "all") {
    return { status: 400, body: { ok: false, code: "BAD_SCOPE", message: `Unknown workflow scope ${scopeParam}.` } };
  }
  const scope = scopeParam === "all" ? "all" : "active";
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: true, configured: false, type, scope, items: [], hiddenCount: 0, message: ready.message, hint: ready.hint } };
  }
  await giteeApi(ready.call, "GET", "/api/v5/user");
  const adapters = await loadAdapters({ instance: ready.call.instance, account: null, request: ready.call.request }, { repos: ready.repos, enterprises: ready.enterprises });
  const items = [];
  const seen = new Set;
  let partial = false;
  const streams = scope === "all" ? [...workflowActiveStreams, ...workflowClosedStreams] : [...workflowActiveStreams];
  for (const stream of streams) {
    for (const adapter of adapters) {
      for (let page = 1;page <= WORKFLOW_PAGE_BUDGET && items.length < WORKFLOW_ITEMS_MAX; page += 1) {
        const issues = await adapter.listIssues({ state: stream, page, perPage: GITEE_PER_PAGE });
        for (const issue of issues) {
          if (workflowTypeOf(issue) !== type)
            continue;
          const item = workflowItemOf(issue, ready.call.instance, adapter);
          const category = item.state?.category;
          if (scope === "active" && category !== "todo" && category !== "in-progress")
            continue;
          const key = `${item.containerId}:${item.number}`;
          if (seen.has(key))
            continue;
          seen.add(key);
          items.push(item);
          if (items.length >= WORKFLOW_ITEMS_MAX) {
            partial = true;
            break;
          }
        }
        if (items.length >= WORKFLOW_ITEMS_MAX)
          break;
        if (issues.length < GITEE_PER_PAGE)
          break;
      }
      if (items.length >= WORKFLOW_ITEMS_MAX)
        break;
    }
    if (items.length >= WORKFLOW_ITEMS_MAX)
      break;
  }
  items.sort((left, right) => workflowStateRank(left) - workflowStateRank(right));
  let hiddenCount = items.filter((item) => {
    const category = item.state?.category;
    return category === "done" || category === "canceled";
  }).length;
  if (scope === "active") {
    const hiddenSeen = new Set;
    for (const stream of workflowClosedStreams) {
      for (const adapter of adapters) {
        for (let page = 1;page <= WORKFLOW_PAGE_BUDGET; page += 1) {
          const issues = await adapter.listIssues({ state: stream, page, perPage: GITEE_PER_PAGE });
          for (const issue of issues) {
            if (workflowTypeOf(issue) !== type)
              continue;
            const item = workflowItemOf(issue, ready.call.instance, adapter);
            const category = item.state?.category;
            if (category !== "done" && category !== "canceled")
              continue;
            const key = `${item.containerId}:${item.number}`;
            if (seen.has(key) || hiddenSeen.has(key))
              continue;
            hiddenSeen.add(key);
            hiddenCount += 1;
          }
          if (issues.length < GITEE_PER_PAGE)
            break;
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
      message: items.length === 0 ? `没有找到类型为「${type}」的 Gitee 事项。` : undefined
    }
  };
};
var workflowComment = async (rawBody) => {
  let input;
  try {
    input = JSON.parse(rawBody || "{}");
  } catch {
    return { status: 400, body: { ok: false, code: "BAD_JSON", message: "The comment request is not JSON." } };
  }
  const text = typeof input.body === "string" ? input.body.trim() : "";
  if (!text)
    return { status: 400, body: { ok: false, code: "EMPTY_COMMENT", message: "评论内容不能为空。" } };
  if (text.length > WORKFLOW_COMMENT_MAX) {
    return { status: 400, body: { ok: false, code: "COMMENT_TOO_LONG", message: "评论内容过长。" } };
  }
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: false, code: "NOT_CONFIGURED", message: ready.message, hint: ready.hint } };
  }
  const adapters = await loadAdapters({ instance: ready.call.instance, account: null, request: ready.call.request }, { repos: ready.repos, enterprises: ready.enterprises });
  let resolved = null;
  if (typeof input.containerId === "string" && typeof input.number === "string" && input.number.trim()) {
    const adapter = adapters.find((candidate) => candidate.container.id === input.containerId);
    if (adapter) {
      const issue = await adapter.getIssue(input.number.trim());
      if (issue)
        resolved = { adapter, issue };
    }
  } else if (typeof input.identifier === "string" && input.identifier.trim()) {
    resolved = await resolveIssue(adapters, input.identifier.trim());
  } else {
    return { status: 400, body: { ok: false, code: "MISSING_ISSUE", message: "需要 containerId + number 或 identifier。" } };
  }
  if (!resolved) {
    return { status: 404, body: { ok: false, code: "NOT_FOUND", message: "找不到对应的 Gitee 事项。" } };
  }
  const note = await resolved.adapter.addComment(resolved.issue.number, text);
  if (!note) {
    return { status: 502, body: { ok: false, code: "COMMENT_FAILED", message: "Gitee 没有返回新评论。" } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      comment: { id: String(note.id) },
      containerId: resolved.adapter.container.id,
      number: resolved.issue.number
    }
  };
};
var parseChildInputs = (value) => {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: { status: 400, body: { ok: false, code: "EMPTY_CHILDREN", message: "children 必须是非空数组。" } } };
  }
  if (value.length > WORKFLOW_CHILDREN_MAX) {
    return { error: { status: 400, body: { ok: false, code: "CHILDREN_TOO_MANY", message: `一次最多创建 ${WORKFLOW_CHILDREN_MAX} 个子任务。` } } };
  }
  const children = [];
  for (const raw of value) {
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (!title) {
      return { error: { status: 400, body: { ok: false, code: "CHILD_TITLE_EMPTY", message: "子任务标题不能为空。" } } };
    }
    if (title.length > WORKFLOW_CHILD_TITLE_MAX) {
      return { error: { status: 400, body: { ok: false, code: "CHILD_TITLE_TOO_LONG", message: `子任务标题不能超过 ${WORKFLOW_CHILD_TITLE_MAX} 字符。` } } };
    }
    const body = typeof record.body === "string" ? record.body.trim() : "";
    if (body.length > WORKFLOW_CHILD_BODY_MAX) {
      return { error: { status: 400, body: { ok: false, code: "CHILD_BODY_TOO_LONG", message: "子任务描述过长。" } } };
    }
    const rawType = typeof record.issue_type === "string" ? record.issue_type : typeof record.issueType === "string" ? record.issueType : "";
    const issueType = rawType.trim();
    children.push({ title, body, ...issueType ? { issueType } : {} });
  }
  return { children };
};
var workflowChildren = async (rawBody) => {
  let input;
  try {
    input = JSON.parse(rawBody || "{}");
  } catch {
    return { status: 400, body: { ok: false, code: "BAD_JSON", message: "The children request is not JSON." } };
  }
  const parsed = parseChildInputs(input.children);
  if (parsed.error)
    return parsed.error;
  const children = parsed.children ?? [];
  const ready = await workflowGitee();
  if (!ready.configured) {
    return { status: 200, body: { ok: false, code: "NOT_CONFIGURED", message: ready.message, hint: ready.hint } };
  }
  const adapters = await loadAdapters({ instance: ready.call.instance, account: null, request: ready.call.request }, { repos: ready.repos, enterprises: ready.enterprises });
  let resolved = null;
  if (typeof input.containerId === "string" && typeof input.number === "string" && input.number.trim()) {
    const adapter = adapters.find((candidate) => candidate.container.id === input.containerId);
    if (adapter) {
      const issue = await adapter.getIssue(input.number.trim());
      if (issue)
        resolved = { adapter, issue };
    }
  } else if (typeof input.identifier === "string" && input.identifier.trim()) {
    resolved = await resolveIssue(adapters, input.identifier.trim());
  } else {
    return { status: 400, body: { ok: false, code: "MISSING_ISSUE", message: "需要 containerId + number 或 identifier。" } };
  }
  if (!resolved) {
    return { status: 404, body: { ok: false, code: "NOT_FOUND", message: "找不到对应的 Gitee 事项。" } };
  }
  const parent = resolved;
  if (parent.adapter.container.id.startsWith("ent:")) {
    return {
      status: 400,
      body: { ok: false, code: "CREATE_UNSUPPORTED", message: "企业工作项没有创建接口，只能在仓库容器下创建子任务。" }
    };
  }
  const requestedType = typeof input.issueType === "string" ? input.issueType.trim() : "";
  const defaultType = requestedType || (parent.issue.issue_type ? "任务" : undefined);
  const created = [];
  const failed = [];
  for (const child of children) {
    try {
      const issue = await parent.adapter.createIssue({
        title: child.title,
        body: child.body,
        parentId: parent.issue.id,
        issueType: child.issueType ?? defaultType
      });
      if (!issue) {
        failed.push({ title: child.title, message: "Gitee 没有返回新事项。" });
        continue;
      }
      created.push({
        id: issue.id,
        number: issue.number,
        title: issue.title || child.title,
        ...issue.html_url ? { url: issue.html_url } : {}
      });
    } catch (error) {
      failed.push({ title: child.title, message: error instanceof Error ? error.message : String(error) });
    }
  }
  if (created.length === 0) {
    return { status: 502, body: { ok: false, code: "CREATE_FAILED", message: failed[0]?.message ?? "创建子任务失败。", failed } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      partial: failed.length > 0,
      created,
      failed,
      parent: { containerId: parent.adapter.container.id, number: parent.issue.number, id: parent.issue.id }
    }
  };
};
var workflowFailure = (error) => {
  const message = error instanceof Error ? error.message : String(error);
  const status = error instanceof CallError && error.status >= 400 && error.status < 500 ? error.status : 502;
  const authFailure = error instanceof CallError && error.status === 401;
  return {
    status,
    body: {
      ok: false,
      code: authFailure ? "AUTH" : "GITEE_ERROR",
      message: authFailure ? "Gitee 拒绝了访问令牌，请检查令牌是否过期或权限不足。" : message,
      ...authFailure ? { hint: NOT_CONFIGURED_HINT } : {}
    }
  };
};
var parseSetupBody = (rawBody) => {
  let parsed = {};
  try {
    parsed = JSON.parse(rawBody || "{}");
  } catch {
    return { ok: false, status: 400, body: { ok: false, code: "BAD_JSON", message: "请求内容不是 JSON。" } };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, status: 400, body: { ok: false, code: "BAD_JSON", message: "请求内容不是 JSON 对象。" } };
  }
  return { ok: true, input: parsed };
};
var setupTokenOf = (input, saved) => {
  const typed = typeof input.token === "string" ? input.token.trim().slice(0, 4096) : "";
  return typed || saved?.token || "";
};
var setupInstanceOf = (input, saved, settings) => {
  const typed = typeof input.instance === "string" ? input.instance.trim() : "";
  return parseInstance(typed || saved?.instance || settings.instance);
};
var setupFailure = (error) => {
  const authFailure = error instanceof CallError && error.status === 401;
  if (authFailure) {
    return {
      status: 401,
      body: { ok: false, code: "AUTH", message: "Gitee 拒绝了访问令牌，请检查令牌是否过期或权限不足。" }
    };
  }
  const status = error instanceof CallError && error.status >= 400 && error.status < 500 ? error.status : 502;
  const message = error instanceof Error ? error.message : String(error);
  return { status, body: { ok: false, code: "GITEE_ERROR", message } };
};
var setupProjectFullName = (project) => {
  if (typeof project.full_name === "string" && project.full_name.trim())
    return project.full_name.trim();
  const ref = repoRefOf(project);
  return ref ? `${ref.owner}/${ref.repo}` : "";
};
var workflowSetupStatus = async () => {
  const config = await readEffectiveWorkflowConfig();
  const body = {
    ok: true,
    configured: config.source !== "none",
    source: config.source,
    instance: config.instance,
    repos: config.repos,
    autoRepos: config.autoRepos
  };
  if (config.token) {
    try {
      const user = await giteeApi(directGiteeCall(config.instance, config.token), "GET", "/api/v5/user");
      if (typeof user?.login === "string" && user.login)
        body.login = user.login;
      if (typeof user?.name === "string" && user.name)
        body.name = user.name;
    } catch {}
  }
  return { status: 200, body };
};
var workflowSetupVerify = async (rawBody) => {
  const parsed = parseSetupBody(rawBody);
  if (!parsed.ok)
    return parsed;
  const input = parsed.input;
  const [saved, settings] = await Promise.all([readWizardConfig(), readTrackerSettings()]);
  const token = setupTokenOf(input, saved);
  if (!token) {
    return { status: 400, body: { ok: false, code: "MISSING_TOKEN", message: "需要 Gitee 私人令牌。" } };
  }
  const instance = setupInstanceOf(input, saved, settings);
  const call = directGiteeCall(instance, token);
  try {
    const user = await giteeApi(call, "GET", "/api/v5/user");
    const projects = await giteeApi(call, "GET", "/api/v5/user/repos", {
      query: { page: "1", per_page: "100" }
    });
    const repos = [];
    for (const project of Array.isArray(projects) ? projects : []) {
      const fullName = setupProjectFullName(project);
      if (!fullName)
        continue;
      const entry = { fullName, private: project.private === true };
      if (typeof project.html_url === "string" && project.html_url)
        entry.htmlUrl = project.html_url;
      if (typeof project.description === "string" && project.description.trim())
        entry.description = project.description.trim();
      repos.push(entry);
      if (repos.length >= 100)
        break;
    }
    const body = {
      ok: true,
      login: user.login,
      instance,
      repos
    };
    if (typeof user.name === "string" && user.name.trim())
      body.name = user.name;
    return { status: 200, body };
  } catch (error) {
    return setupFailure(error);
  }
};
var workflowSetupSave = async (rawBody) => {
  const parsed = parseSetupBody(rawBody);
  if (!parsed.ok)
    return parsed;
  const input = parsed.input;
  const [saved, settings] = await Promise.all([readWizardConfig(), readTrackerSettings()]);
  const token = setupTokenOf(input, saved);
  if (!token) {
    return { status: 400, body: { ok: false, code: "MISSING_TOKEN", message: "需要 Gitee 私人令牌。" } };
  }
  const instance = setupInstanceOf(input, saved, settings);
  let user;
  try {
    user = await giteeApi(directGiteeCall(instance, token), "GET", "/api/v5/user");
  } catch (error) {
    return setupFailure(error);
  }
  const repos = Array.isArray(input.repos) ? normalizeRepos(input.repos) : saved?.repos ?? [];
  let written = false;
  try {
    written = await writeWorkflowConfig({ token, instance, repos });
  } catch {
    written = false;
  }
  if (!written) {
    return { status: 500, body: { ok: false, code: "STORAGE_UNAVAILABLE", message: "无法保存向导配置：扩展数据目录不可用。" } };
  }
  return {
    status: 200,
    body: { ok: true, configured: true, source: "wizard", login: user.login, instance, repos }
  };
};
var workflowSetupClear = async () => {
  try {
    await clearWorkflowConfig();
  } catch {
    return { status: 500, body: { ok: false, code: "STORAGE_UNAVAILABLE", message: "无法清除向导配置。" } };
  }
  const settings = await readTrackerSettings();
  const configured = Boolean(settings.token);
  return {
    status: 200,
    body: {
      ok: true,
      configured,
      source: configured ? "settings" : "none",
      repos: settings.repos,
      instance: settings.instance
    }
  };
};
var handlers = {
  "auth.probe": async (call) => {
    let response;
    try {
      response = await call.request({ method: "GET", path: "/api/v5/user", headers: { accept: "application/json" } });
    } catch {
      return { supported: false, message: `${call.instance} did not answer.` };
    }
    if (response.status === 200 || response.status === 401) {
      try {
        JSON.parse(response.body);
        return { supported: true };
      } catch {}
    }
    return { supported: false, message: `${call.instance} did not answer like a Gitee API v5 server.` };
  },
  "auth.verify": async (call) => {
    const me = await giteeApi({ instance: call.instance, request: call.request }, "GET", "/api/v5/user");
    const account = { id: String(me.id), login: me.login };
    if (me.name)
      account.name = me.name;
    if (me.avatar_url)
      account.avatarUrl = me.avatar_url;
    return { account };
  },
  "items.list": async (call, input) => {
    const adapters = await loadAdapters(call);
    const selected = input.containerId != null ? adapters.filter((adapter) => adapter.container.id === input.containerId) : adapters;
    if (selected.length === 0)
      return { items: [], cursor: null, hasMore: false };
    const streams = STATE_STREAMS[input.state] ?? STATE_STREAMS.all;
    let ci = 0;
    let si = 0;
    let pg = 1;
    let skip = 0;
    if (input.cursor) {
      const parsed = decodeCursor(input.cursor);
      if (!parsed)
        throw new CallError("The cursor is not one this service issued.", 400);
      ({ ci, si, pg, skip } = parsed);
    }
    let budget = LIST_PAGE_BUDGET;
    const items = [];
    const login = call.account?.login ?? null;
    const assignee = input.people === "me" && login ? login : undefined;
    const creator = input.people === "created" && login ? login : undefined;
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
          perPage: GITEE_PER_PAGE
        });
        budget -= 1;
        const matches = page.filter((issue) => {
          if (priorityTarget != null && (issue.priority ?? 0) !== priorityTarget)
            return false;
          if (query && !adapter.supportsQuery) {
            const needle = query.toLowerCase();
            if (!`${issue.title}
${issue.body ?? ""}`.toLowerCase().includes(needle))
              return false;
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
  "items.get": async (call, input) => {
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.id);
    if (!resolved)
      return { item: null };
    const { adapter, issue } = resolved;
    const comments = await adapter.listComments(issue.number);
    const children = await scanIssues(adapter, SCAN_PAGE_BUDGET, (candidate) => candidate.parent_id === issue.id, 50);
    const parent = issue.parent_id ? (await scanIssues(adapter, SCAN_PAGE_BUDGET, (candidate) => candidate.id === issue.parent_id, 1)).found[0] ?? null : null;
    return {
      item: toIssueItem(issue, call.instance, adapter.container, {
        comments,
        children: children.found,
        childrenMore: children.more,
        parent
      })
    };
  },
  "items.updateState": async (call, input) => {
    if (!isWorkflowStateId(input.stateId)) {
      throw new CallError(`Gitee has no workflow state ${input.stateId}.`, 400);
    }
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.id);
    if (!resolved)
      return { item: null };
    const updated = await resolved.adapter.updateIssueState(resolved.issue.number, input.stateId);
    if (!updated)
      return { item: null };
    const comments = await resolved.adapter.listComments(updated.number);
    return {
      item: toIssueItem(updated, call.instance, resolved.adapter.container, {
        comments,
        children: [],
        childrenMore: false,
        parent: null
      })
    };
  },
  "items.liveSummaries": async (call, input) => {
    const adapters = await loadAdapters(call);
    const wanted = new Map;
    let budget = LIVE_SUMMARY_PAGE_BUDGET;
    const targets = [...new Set(input.identifiers.map((identifier) => identifier.toUpperCase()))];
    for (const adapter of adapters) {
      if (targets.length === 0 || budget <= 0)
        break;
      let page = 1;
      for (;; ) {
        if (budget <= 0)
          break;
        const issues = await adapter.listIssues({ state: "all", page, perPage: GITEE_PER_PAGE });
        budget -= 1;
        for (const issue of issues) {
          const key = issue.number.toUpperCase();
          if (targets.includes(key) && !wanted.has(key))
            wanted.set(key, issue);
        }
        if (wanted.size >= targets.length || issues.length < GITEE_PER_PAGE)
          break;
        page += 1;
      }
    }
    return { items: input.identifiers.filter((identifier) => wanted.has(identifier.toUpperCase())).map((identifier) => toLiveSummary(wanted.get(identifier.toUpperCase()))) };
  },
  "states.list": async () => ({ states: WORKFLOW_STATES.map((state) => ({ ...state })) }),
  "containers.list": async (call) => {
    const gitee = { instance: call.instance, request: call.request };
    const settings = await readTrackerSettings();
    const containers = [];
    if (settings.repos.length > 0) {
      for (const full of settings.repos) {
        const [owner, ...rest] = full.split("/");
        const repo = rest.join("/");
        const project = await fetchRepoProject(gitee, owner, repo);
        if (project) {
          containers.push({ id: repoContainerId(owner, repo), key: full, name: project.human_name || project.name || full });
        }
      }
    } else {
      const repos = await giteeApi(gitee, "GET", "/api/v5/user/repos", {
        query: { page: "1", per_page: String(FALLBACK_REPOS_LIMIT) }
      }).catch(() => []);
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
          containers.push({ id: enterpriseContainerId(enterprise), key: enterprise, name: found.name || enterprise, kind: "project" });
        }
      }
    } else {
      for (const enterprise of await accountEnterprises(gitee)) {
        containers.push({ id: enterpriseContainerId(enterprise.path), key: enterprise.path, name: enterprise.name, kind: "project" });
      }
    }
    return { containers };
  },
  "comments.create": async (call, input) => {
    const adapters = await loadAdapters(call);
    const resolved = await resolveIssue(adapters, input.identifier);
    if (!resolved)
      return { comment: null };
    const note = await resolved.adapter.addComment(resolved.issue.number, input.body);
    return { comment: note ? { id: String(note.id) } : null };
  }
};
var failureOf = (error) => {
  const text = error.message;
  const failure = { message: text.slice(0, TRACKER_PROVIDER_ERROR_MESSAGE_MAX) || "Unexpected failure" };
  if (error instanceof TrackerOutboundError) {
    if (error.status >= 400 && error.status <= 599)
      failure.status = error.status;
    if (/^[A-Z_]{1,64}$/.test(error.code))
      failure.code = error.code;
  } else if (error instanceof CallError) {
    failure.status = error.status;
  }
  return failure;
};
var answer = async (method, call, input) => {
  try {
    const data = await handlers[method](call, input);
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: failureOf(error instanceof Error ? error : new Error(String(error))) };
  }
};
var send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
var readBody = (req) => new Promise((resolve, reject) => {
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
  });
  req.on("end", () => resolve(body));
  req.on("error", reject);
});
var server = http.createServer((req, res) => {
  if (req.headers.authorization !== `Bearer ${serviceToken}`) {
    send(res, 401, { error: "unauthorized" });
    return;
  }
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/health") {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname === "/workflow/setup") {
    if (req.method !== "GET") {
      send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "Use GET for /workflow/setup." });
      return;
    }
    workflowSetupStatus().then(({ status, body }) => send(res, status, body)).catch((error) => {
      const failure = workflowFailure(error);
      send(res, failure.status, failure.body);
    });
    return;
  }
  if (url.pathname === "/workflow/setup/verify" || url.pathname === "/workflow/setup/save" || url.pathname === "/workflow/setup/clear") {
    if (req.method !== "POST") {
      send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: `Use POST for ${url.pathname}.` });
      return;
    }
    const route = url.pathname === "/workflow/setup/verify" ? workflowSetupVerify : url.pathname === "/workflow/setup/save" ? workflowSetupSave : async (_body) => workflowSetupClear();
    readBody(req).then(route).then(({ status, body }) => send(res, status, body)).catch((error) => {
      const failure = workflowFailure(error);
      send(res, failure.status, failure.body);
    });
    return;
  }
  if (url.pathname === "/workflow/items") {
    if (req.method !== "GET") {
      send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "Use GET for /workflow/items." });
      return;
    }
    workflowItems(url).then(({ status, body }) => send(res, status, body)).catch((error) => {
      const failure = workflowFailure(error);
      send(res, failure.status, failure.body);
    });
    return;
  }
  if (url.pathname === "/workflow/comment") {
    if (req.method !== "POST") {
      send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "Use POST for /workflow/comment." });
      return;
    }
    readBody(req).then(workflowComment).then(({ status, body }) => send(res, status, body)).catch((error) => {
      const failure = workflowFailure(error);
      send(res, failure.status, failure.body);
    });
    return;
  }
  if (url.pathname === "/workflow/children") {
    if (req.method !== "POST") {
      send(res, 405, { ok: false, code: "METHOD_NOT_ALLOWED", message: "Use POST for /workflow/children." });
      return;
    }
    readBody(req).then(workflowChildren).then(({ status, body }) => send(res, status, body)).catch((error) => {
      const failure = workflowFailure(error);
      send(res, failure.status, failure.body);
    });
    return;
  }
  if (url.pathname !== TRACKER_PROVIDER_PATH || req.method !== "POST") {
    send(res, 404, { error: "not-found" });
    return;
  }
  readBody(req).then(async (body) => {
    const request = readTrackerProviderRequest(body);
    if (!request) {
      send(res, 400, { error: "not a tracker call this service understands" });
      return;
    }
    const call = {
      instance: request.session.instance,
      account: request.session.account,
      request: (options) => outbound.request(request.session.handle, options)
    };
    send(res, 200, await answer(request.method, call, request.input));
  }).catch(() => send(res, 500, { error: "could not read the request" }));
});
server.listen(port, "127.0.0.1");
