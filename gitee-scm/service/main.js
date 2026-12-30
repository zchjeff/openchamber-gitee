// service/main.ts
import { execFile } from "node:child_process";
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
var SOURCE_CONTROL_PROVIDER_PATH = "/source-control";
var SOURCE_CONTROL_PROVIDER_WIRE_VERSION = 1;
var SOURCE_CONTROL_PROVIDER_METHODS = [
  "auth.verify",
  "auth.probe",
  "auth.status",
  "changeRequestStatus",
  "listChangeRequests",
  "changeRequestContext",
  "listIssues",
  "getIssue",
  "issueComments",
  "projectUpstream",
  "projectBranches",
  "listLabels",
  "listReviewerCandidates",
  "readChangeRequestPatch",
  "readChangeRequestFile",
  "liveSummaries",
  "readChangeRequestHead",
  "resolveChangeRequestSource",
  "reviewState",
  "mutation.resolveTarget",
  "mutation.perform",
  "mutation.reconcile"
];
var SOURCE_CONTROL_PROVIDER_ERROR_MESSAGE_MAX = 2000;
var SOURCE_CONTROL_PROVIDER_IDLE_MS = 10 * 60000;
var OPENCHAMBER_HOST_CALLBACK_URL = "OPENCHAMBER_HOST_CALLBACK_URL";
var SOURCE_CONTROL_OUTBOUND_PATH = "/source-control/outbound";
var SOURCE_CONTROL_OUTBOUND_TIMEOUT_MS = 20000;
var isSourceControlProviderMethod = (value) => SOURCE_CONTROL_PROVIDER_METHODS.some((method) => method === value);
var readSessionUser = (user) => {
  if (user === null)
    return null;
  if (Object(user) !== user || user === undefined)
    return;
  const { id, login } = user;
  const isPositiveSafeIntegerId = typeof id === "number" && Number.isSafeInteger(id) && id > 0;
  const isBoundedStringId = typeof id === "string" && id.length > 0 && id.length <= 256;
  const validId = isPositiveSafeIntegerId || isBoundedStringId;
  if (!validId || String(login) !== login || login.length === 0)
    return;
  return { id, login };
};
var readSession = (session) => {
  if (session === null)
    return null;
  if (Object(session) !== session || session === undefined)
    return;
  const { instance, handle } = session;
  if (String(instance) !== instance || instance.length === 0 || String(handle) !== handle || handle.length === 0)
    return;
  const user = readSessionUser(session.user);
  if (user === undefined)
    return;
  return { instance, handle, user };
};
var readSourceControlProviderRequest = (body) => {
  let wire;
  try {
    const parsed = JSON.parse(body);
    if (Object(parsed) !== parsed || parsed === null)
      return null;
    wire = parsed;
  } catch {
    return null;
  }
  const { v, requestId, method, provider, input } = wire;
  if (v !== SOURCE_CONTROL_PROVIDER_WIRE_VERSION)
    return null;
  if (String(requestId) !== requestId || requestId.length === 0)
    return null;
  if (String(provider) !== provider || provider.length === 0)
    return null;
  if (String(method) !== method || !isSourceControlProviderMethod(method))
    return null;
  if (Object(input) !== input || Array.isArray(input))
    return null;
  const session = readSession(wire.session);
  if (session === undefined)
    return null;
  return { v: SOURCE_CONTROL_PROVIDER_WIRE_VERSION, requestId, method, provider, session, input };
};

class SourceControlForgeError extends Error {
  code;
  status;
  constructor(message, code, status) {
    super(message);
    this.name = "SourceControlForgeError";
    this.code = code;
    this.status = status;
  }
}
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
var createSourceControlForge = ({ env }) => {
  const base = env[OPENCHAMBER_HOST_CALLBACK_URL];
  if (!base)
    throw new Error(`${OPENCHAMBER_HOST_CALLBACK_URL} is not set: only a service that provides "source-control" can reach a forge.`);
  const url = `${base.replace(/\/+$/, "")}${SOURCE_CONTROL_OUTBOUND_PATH}`;
  return {
    request: (handle, request) => postOutbound(url, handle, request, SOURCE_CONTROL_OUTBOUND_TIMEOUT_MS, (message, code, status) => new SourceControlForgeError(message, code, status))
  };
};
var NOTIFICATIONS_PROVIDER_IDLE_MS = 10 * 60000;
var TRACKER_PROVIDER_IDLE_MS = 10 * 60000;
var QUOTA_PROVIDER_IDLE_MS = 10 * 60000;
// service/main.ts
var port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
var serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? "";
if (!port || !serviceToken) {
  console.error("OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required");
  process.exit(1);
}
var forge = createSourceControlForge({ env: process.env });
var PAGE_SIZE = 20;
var SCAN_SIZE = 50;
var STATUS_SCAN_PAGES = 5;
var FILE_SCAN_PAGES = 10;

class CallError extends Error {
  status;
  code;
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
var forgeFailure = (response) => {
  let message = `The forge answered ${response.status}`;
  try {
    const parsed = JSON.parse(response.body);
    if (parsed.message)
      message = String(parsed.message);
  } catch {}
  return new CallError(message, response.status);
};
var api = async (call, method, path, options = {}) => {
  const response = await forge.request(call.session.handle, {
    method,
    path: `/api/v5${path}`,
    query: options.query,
    headers: options.body !== undefined ? { accept: "application/json", "content-type": "application/json" } : { accept: "application/json" },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  if (response.status >= 400)
    throw forgeFailure(response);
  const total = response.headers["x-total-count"];
  const data = response.body ? JSON.parse(response.body) : null;
  return { data, total: total === undefined ? null : Number(total) };
};
var apiText = async (call, path, query) => {
  const response = await forge.request(call.session.handle, { method: "GET", path: `/api/v5${path}`, query, headers: { accept: "text/plain" } });
  if (response.status >= 400)
    throw forgeFailure(response);
  return response.body;
};
var seg = encodeURIComponent;
var repoPath = (repo) => `/repos/${seg(repo.owner)}/${seg(repo.name)}`;
var remoteUrl = (directory, remote) => new Promise((resolve, reject) => {
  execFile("git", ["-C", directory, "remote", "get-url", "--", remote], { timeout: 5000 }, (error, stdout) => {
    if (error)
      reject(new CallError(`The remote "${remote}" could not be read`, 404, "REMOTE_NOT_FOUND"));
    else
      resolve(stdout.trim());
  });
});
var repositoryOfRemote = (raw, instance) => {
  const origin = new URL(instance);
  let host;
  let path;
  const scp = raw.includes("://") ? null : raw.match(/^(?:[^@\s]+@)?([^:/\s]+):(?!\/)(.+)$/);
  if (scp) {
    host = scp[1].toLowerCase();
    path = scp[2];
    if (host !== origin.hostname.toLowerCase())
      return null;
  } else {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    const web = url.protocol === "https:" || url.protocol === "http:";
    if (web && url.host.toLowerCase() !== origin.host.toLowerCase())
      return null;
    if (!web && url.hostname.toLowerCase() !== origin.hostname.toLowerCase())
      return null;
    path = decodeURIComponent(url.pathname);
  }
  const segments = path.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").split("/");
  if (segments.length !== 2 || segments.some((segment) => !/^[A-Za-z0-9_.-]+$/.test(segment) || segment === "." || segment === ".."))
    return null;
  return { owner: segments[0], name: segments[1] };
};
var repoOwner = (raw) => raw?.namespace?.path ?? raw?.owner?.login ?? (raw?.full_name ? raw.full_name.split("/")[0] : "");
var repoName = (raw) => raw?.path ?? raw?.name ?? "";
var mapProject = (call, raw, remoteName) => {
  const html = raw.html_url ?? "";
  const project = {
    ...call.identity,
    id: String(raw.id),
    owner: repoOwner(raw),
    name: repoName(raw),
    url: html || `${call.session.instance.replace(/\/+$/, "")}/${repoOwner(raw)}/${repoName(raw)}`,
    cloneUrl: html ? `${html.replace(/\/+$/, "")}.git` : undefined
  };
  if (raw.default_branch)
    project.defaultBranch = raw.default_branch;
  if (remoteName !== undefined)
    project.remoteName = remoteName;
  return project;
};
var compact = (project) => ({ id: project.id, owner: project.owner, name: project.name });
var resolveRepo = async (call, directory, remote, selector) => {
  const named = selector ?? repositoryOfRemote(await remoteUrl(directory, remote), call.session.instance);
  if (!named)
    throw new CallError(`The remote "${remote}" is not a repository on ${call.session.instance}`, 404, "REMOTE_NOT_ON_INSTANCE");
  const { data } = await api(call, "GET", repoPath(named));
  return { raw: data, project: mapProject(call, data, selector ? undefined : remote) };
};
var WIP = /^\s*(?:wip:|\[wip\])\s*/i;
var mapUser = (call, raw) => {
  if (!raw)
    return null;
  const user = { ...call.identity, id: String(raw.id), username: raw.login };
  if (raw.name)
    user.name = raw.name;
  if (raw.avatar_url)
    user.avatarUrl = raw.avatar_url;
  return user;
};
var stamp = (target, raw) => {
  if (raw.created_at)
    target.createdAt = raw.created_at;
  if (raw.updated_at)
    target.updatedAt = raw.updated_at;
};
var pullState = (raw) => raw.state === "merged" || raw.merged_at ? "merged" : raw.state === "closed" ? "closed" : "open";
var mapPull = (call, raw, project) => {
  const request = {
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
    labels: (raw.labels ?? []).map((label) => ({ name: label.name, ...label.color ? { color: label.color } : {} }))
  };
  if (raw.body !== undefined)
    request.body = raw.body;
  stamp(request, raw);
  if (request.state === "open" && raw.mergeable !== undefined) {
    request.mergeable = raw.mergeable;
    request.mergeableState = raw.mergeable ? "clean" : "dirty";
  }
  return request;
};
var mapComment = (call, raw, fallbackUrl) => {
  const comment = {
    ...call.identity,
    id: String(raw.id),
    url: fallbackUrl,
    body: raw.body,
    author: mapUser(call, raw.user)
  };
  const mine = call.session.user !== null && raw.user !== undefined && call.session.user.login.toLowerCase() === raw.user.login.toLowerCase();
  comment.canUpdate = mine;
  comment.canDelete = mine;
  stamp(comment, raw);
  return comment;
};
var listState = (state) => ["open", "closed", "merged", "all"].includes(state) ? state : "open";
var pageQuery = (page, state) => ({ state: listState(state), page: String(page), per_page: String(PAGE_SIZE) });
var hasMore = (page, count, total) => total === null ? count === PAGE_SIZE : page * PAGE_SIZE < total;
var text = (input, key) => {
  const value = input[key];
  return String(value) === value ? value : "";
};
var integer = (input, key) => {
  const value = input[key];
  return Number.isSafeInteger(value) ? Number(value) : 0;
};
var selectorOf = (input, key) => {
  const value = input[key];
  if (Object(value) !== value || Array.isArray(value) || value === null)
    return;
  const object = Object(value);
  const owner = text(object, "owner");
  const name = text(object, "name") || text(object, "repo");
  return owner && name ? { owner, name } : undefined;
};
var objectOf = (input, key) => {
  const value = input[key];
  return Object(value) === value && !Array.isArray(value) && value !== null ? Object(value) : {};
};
var readPull = async (call, repo, number) => (await api(call, "GET", `${repoPath(repo)}/pulls/${number}`)).data;
var changeRequestRepo = async (call, input) => {
  const { raw, project } = await resolveRepo(call, text(input, "directory"), text(input, "remote"));
  const source = objectOf(input, "sourceRepo");
  const owner = text(source, "owner").toLowerCase();
  const name = text(source, "repo").toLowerCase();
  const names = (repo) => repoOwner(repo).toLowerCase() === owner && repoName(repo).toLowerCase() === name;
  if (!owner || !name || names(raw))
    return project;
  if (raw.fork && raw.parent && names(raw.parent))
    return mapProject(call, raw.parent);
  throw new CallError(`${owner}/${name} is not in this project's repository network`, 404, "NOT_IN_NETWORK");
};
var contentPath = (repo, filePath) => {
  const segments = filePath.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === ".."))
    throw new CallError(`"${filePath}" is not a file path`, 400);
  return `${repoPath(repo)}/contents/${segments.map(seg).join("/")}`;
};
var readRepoFile = async (call, repo, filePath, ref) => {
  const { data } = await api(call, "GET", contentPath(repo, filePath), { query: { ref } });
  if (data.type && data.type !== "file")
    throw new CallError(`"${filePath}" is not a file`, 400);
  if (typeof data.content === "string" && data.encoding === "base64")
    return Buffer.from(data.content.replace(/\s+/g, ""), "base64").toString("utf8");
  return "";
};
var mapChangedFile = (raw) => {
  const patch = raw.patch ?? {};
  const path = patch.new_path ?? raw.filename ?? "";
  const status = patch.new_file ? "added" : patch.deleted_file ? "removed" : patch.renamed_file ? "renamed" : "modified";
  const file = { path, status };
  const additions = Number(raw.additions ?? 0) || 0;
  const deletions = Number(raw.deletions ?? 0) || 0;
  file.additions = additions;
  file.deletions = deletions;
  file.changes = additions + deletions;
  if (patch.diff)
    file.patch = patch.diff;
  return file;
};
var splitUnifiedDiff = (diff) => {
  const patches = new Map;
  if (!diff)
    return patches;
  const chunks = diff.split(/^(?=diff --git )/m).filter((chunk) => chunk.trim() !== "");
  for (const chunk of chunks) {
    const lines = chunk.split(`
`);
    let path = null;
    for (const line of lines) {
      const plus = /^\+\+\+ b\/(.+?)(?:\t|$)/.exec(line);
      if (plus) {
        path = plus[1];
        break;
      }
    }
    if (path === null)
      for (const line of lines) {
        const minus = /^--- a\/(.+?)(?:\t|$)/.exec(line);
        if (minus) {
          path = minus[1];
          break;
        }
      }
    if (path === null)
      for (const line of lines) {
        const rename = /^rename to (.+)$/.exec(line);
        if (rename) {
          path = rename[1].trim();
          break;
        }
      }
    if (path === null) {
      const header = /^diff --git a\/(.+) b\/(.+)$/.exec(lines[0] ?? "");
      if (header)
        path = header[2];
    }
    if (path !== null)
      patches.set(path.trim(), chunk);
  }
  return patches;
};
var readChangedFiles = async (call, repo, number) => {
  const files = [];
  for (let page = 1;page <= FILE_SCAN_PAGES; page += 1) {
    const { data, total } = await api(call, "GET", `${repo}/pulls/${number}/files`, {
      query: { page: String(page), per_page: String(SCAN_SIZE) }
    });
    files.push(...data);
    if (data.length < SCAN_SIZE || total !== null && files.length >= total)
      return files;
  }
  throw new CallError(`The pull request changes more files than this Git host reads (${FILE_SCAN_PAGES * SCAN_SIZE})`, 502, "SCAN_LIMIT");
};
var readPullPatch = async (call, repo, number, files) => {
  try {
    const body = await apiText(call, `${repo}/pulls/${number}.diff`);
    if (body.includes("diff --git") || body.trim() === "")
      return body;
  } catch {}
  return files.map((file) => file.patch?.diff ?? "").filter(Boolean).join(`
`);
};
var COMMIT_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
var branchRepoId = (ref) => ref.repo_id ?? ref.repo?.id;
var findBranchPull = async (call, repo, branch) => {
  const base = repoPath({ owner: repoOwner(repo), name: repoName(repo) });
  const matches = (pull) => pull.head.ref === branch && String(branchRepoId(pull.head) ?? "") === String(repo.id);
  for (let page = 1;page <= STATUS_SCAN_PAGES; page += 1) {
    const { data } = await api(call, "GET", `${base}/pulls`, {
      query: { state: "open", page: String(page), per_page: String(SCAN_SIZE) }
    });
    const open = data.find(matches);
    if (open)
      return open;
    if (data.length < SCAN_SIZE)
      break;
  }
  const settled = [];
  for (const state of ["closed", "merged"]) {
    const { data } = await api(call, "GET", `${base}/pulls`, {
      query: { state, page: "1", per_page: String(SCAN_SIZE) }
    });
    settled.push(...data.filter(matches));
  }
  return settled.reduce((newest, pull) => !newest || pull.number > newest.number ? pull : newest, null);
};
var unsupported = async (_call, _input, request) => {
  throw new CallError(`${request.method} is not something this Git host offers`, 501, "UNSUPPORTED");
};
var handlers = {
  "auth.status": unsupported,
  reviewState: unsupported,
  "auth.verify": async (call) => {
    const { data } = await api(call, "GET", "/user");
    const user = { id: String(data.id), login: data.login };
    if (data.name)
      user.name = data.name;
    if (data.email)
      user.email = data.email;
    if (data.avatar_url)
      user.avatarUrl = data.avatar_url;
    return { user };
  },
  "auth.probe": async (call) => {
    try {
      await api(call, "GET", "/user");
      return { supported: true };
    } catch (error) {
      if (error instanceof CallError && error.status === 404)
        return { supported: false, message: "This server does not answer the Gitee v5 API." };
      if (error instanceof CallError && error.status === 401)
        return { supported: true };
      throw error;
    }
  },
  changeRequestStatus: async (call, input) => {
    const { raw, project } = await resolveRepo(call, text(input, "directory"), text(input, "remote"));
    const branch = text(input, "branch");
    const found = await findBranchPull(call, raw, branch);
    const status = {
      identity: call.identity,
      project,
      branch,
      changeRequest: found ? mapPull(call, found, project) : null,
      ci: null,
      resolvedRemoteName: text(input, "remote") || null,
      defaultBranch: raw.default_branch ?? null
    };
    if (found)
      status.canMerge = pullState(found) === "open" && found.mergeable === true;
    return status;
  },
  listChangeRequests: async (call, input) => {
    const { project } = await resolveRepo(call, text(input, "directory"), text(input, "remote"));
    const page = integer(input, "page") || 1;
    const state = text(input, "state");
    const { data, total } = await api(call, "GET", `${repoPath(project)}/pulls`, { query: pageQuery(page, state) });
    const items = data.map((pull) => mapPull(call, pull, project));
    return { items, page, hasMore: hasMore(page, data.length, total) };
  },
  listIssues: unsupported,
  getIssue: unsupported,
  issueComments: unsupported,
  changeRequestContext: async (call, input) => {
    const { project } = await resolveRepo(call, text(input, "directory"), text(input, "remote"), selectorOf(input, "project"));
    const number = integer(input, "number"), repo = repoPath(project), includeDiff = input.includeDiff === true;
    const [raw, { data: comments }, files] = await Promise.all([
      readPull(call, project, number),
      api(call, "GET", `${repo}/pulls/${number}/comments`),
      includeDiff ? readChangedFiles(call, repo, number) : Promise.resolve([])
    ]);
    const pull = mapPull(call, raw, project);
    const diff = includeDiff ? await readPullPatch(call, repo, number, files) : "";
    const patches = splitUnifiedDiff(diff);
    const changed = files.map((file) => {
      const mapped = mapChangedFile(file);
      const patch = patches.get(mapped.path);
      if (patch)
        mapped.patch = patch;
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
      ci: null
    };
  },
  projectUpstream: async (call, input) => {
    const { raw } = await resolveRepo(call, text(input, "directory"), text(input, "remote"));
    const parent = raw.fork && raw.parent ? mapProject(call, raw.parent) : null;
    return { identity: call.identity, isFork: Boolean(parent), upstream: parent };
  },
  projectBranches: async (call, input) => {
    const selector = selectorOf(input, "project");
    if (!selector)
      throw new CallError("project is required", 400);
    const names = [];
    for (let page = 1;page <= STATUS_SCAN_PAGES; page += 1) {
      const { data } = await api(call, "GET", `${repoPath(selector)}/branches`, {
        query: { page: String(page), per_page: String(SCAN_SIZE) }
      });
      names.push(...data.map((branch) => branch.name));
      if (data.length < SCAN_SIZE)
        return names;
    }
    return names;
  },
  listLabels: async (call, input) => {
    const selector = selectorOf(input, "project");
    if (!selector)
      throw new CallError("project is required", 400);
    const { data } = await api(call, "GET", `${repoPath(selector)}/labels`, { query: { per_page: String(SCAN_SIZE) } });
    return data.map((label) => ({ name: label.name, ...label.color ? { color: label.color } : {} }));
  },
  listReviewerCandidates: async (call, input) => {
    const selector = selectorOf(input, "project");
    if (!selector)
      throw new CallError("project is required", 400);
    const role = text(input, "role");
    let users = [];
    if (role !== "assignee") {
      try {
        users = (await api(call, "GET", `${repoPath(selector)}/pulls/option_testers`)).data;
      } catch (error) {
        if (!(error instanceof CallError) || error.status !== 404)
          throw error;
        users = [];
      }
    }
    if (users.length === 0)
      users = (await api(call, "GET", `${repoPath(selector)}/collaborators`)).data;
    return users.map((user) => ({ id: String(user.id), login: user.login, ...user.avatar_url ? { avatarUrl: user.avatar_url } : {} }));
  },
  readChangeRequestPatch: async (call, input) => {
    const project = await changeRequestRepo(call, input);
    const number = integer(input, "number");
    const files = await readChangedFiles(call, repoPath(project), number);
    const patch = await readPullPatch(call, repoPath(project), number, files);
    return { patch, meta: { owner: project.owner, repo: project.name, number } };
  },
  readChangeRequestFile: async (call, input) => {
    const project = await changeRequestRepo(call, input);
    const pull = await readPull(call, project, integer(input, "number"));
    const baseSha = pull.base.sha;
    const headSha = pull.head.sha;
    if (!COMMIT_SHA.test(baseSha) || !COMMIT_SHA.test(headSha))
      throw new CallError("The forge returned invalid pull request refs", 502);
    const path = text(input, "path");
    const status = text(input, "status");
    const [original, modified] = await Promise.all([
      status === "A" ? "" : readRepoFile(call, project, text(input, "previousPath") || path, baseSha),
      status === "D" ? "" : readRepoFile(call, project, path, headSha)
    ]);
    return { original, modified };
  },
  liveSummaries: async (call, input) => {
    const refsOf = (key) => {
      const value = input[key];
      return (Array.isArray(value) ? value : []).flatMap((ref) => {
        if (Object(ref) !== ref || Array.isArray(ref) || ref === null)
          return [];
        const object = Object(ref);
        const owner = text(object, "owner");
        const repo = text(object, "repo");
        const number = integer(object, "number");
        return owner && repo && number ? [{ owner, repo, number }] : [];
      });
    };
    const skipUnknown = async (task) => {
      try {
        return await task();
      } catch (error) {
        if (error instanceof CallError && error.status === 401)
          throw error;
        return null;
      }
    };
    const summaries = await Promise.all(refsOf("refs").map((ref) => skipUnknown(async () => {
      const pull = await readPull(call, { owner: ref.owner, name: ref.repo }, ref.number);
      const state = pullState(pull);
      return {
        owner: ref.owner,
        repo: ref.repo,
        number: pull.number,
        state,
        draft: pull.draft === true || WIP.test(pull.title),
        title: pull.title,
        mergeable: state === "open" && pull.mergeable !== undefined ? pull.mergeable : null,
        mergeableState: state === "open" && pull.mergeable !== undefined ? pull.mergeable ? "clean" : "dirty" : null,
        checks: null,
        headSha: pull.head.sha,
        base: pull.base.ref
      };
    })));
    return { summaries: summaries.filter((item) => item !== null), issueSummaries: [] };
  },
  readChangeRequestHead: async (call, input) => {
    const { project } = await resolveRepo(call, text(input, "directory"), text(input, "remote"));
    const pull = await readPull(call, project, integer(input, "number"));
    return { project: compact(project), headSha: pull.head.sha.toLowerCase(), headBranch: pull.head.ref, headOwner: repoOwner(pull.head.repo) || project.owner };
  },
  resolveChangeRequestSource: async (call, input) => {
    const target = selectorOf(input, "project");
    if (!target)
      throw new CallError("project is required", 400);
    const pull = await readPull(call, target, integer(input, "number"));
    const expected = text(input, "expectedHeadSha").toLowerCase();
    if (pull.head.sha.toLowerCase() !== expected)
      throw new CallError("The pull request head changed", 409, "SOURCE_CONTROL_CHANGE_REQUEST_STALE");
    const targetProject = mapProject(call, pull.base.repo ?? (await api(call, "GET", repoPath(target))).data);
    const headProject = pull.head.repo ? mapProject(call, pull.head.repo) : targetProject;
    return {
      sourceProject: compact(headProject),
      targetProject: compact(targetProject),
      classification: headProject.id === targetProject.id ? "same-repository" : "contributor-fork",
      headSha: expected,
      headRef: `refs/heads/${pull.head.ref}`,
      endpoint: headProject.cloneUrl ?? `${headProject.url}.git`
    };
  },
  "mutation.resolveTarget": async (call, input) => resolveTarget(call, input),
  "mutation.perform": async (call, input) => perform(call, input),
  "mutation.reconcile": async (call, input) => reconcile(call, input)
};
var TARGET_KEYS = ["number", "head", "base", "headSha"];
var mutationTarget = (context, project, fields) => {
  const target = {
    repositoryId: text(context, "repositoryId"),
    bindingRevision: integer(context, "bindingRevision"),
    primaryRemote: text(context, "primaryRemote"),
    project: compact(project)
  };
  for (const key of TARGET_KEYS) {
    const value = fields[key];
    if (value === undefined)
      continue;
    if (key === "number")
      target.number = Number(value);
    else
      target[key] = String(value);
  }
  return target;
};
var asJson = (resolution) => ({
  providerTarget: resolution.providerTarget,
  target: { ...resolution.target, project: { ...resolution.target.project } }
});
var resolveHeadSource = async (call, directory, primaryRemote, target, normalized) => {
  const remote = text(normalized, "remote");
  if (remote && remote !== primaryRemote) {
    throw new CallError(`Pull requests open on the bound remote "${primaryRemote}", not "${remote}"`, 409, "SOURCE_CONTROL_MUTATION_REMOTE_MISMATCH");
  }
  const headRemote = text(normalized, "headRemote");
  if (!headRemote || headRemote === primaryRemote)
    return target;
  const { raw: head } = await resolveRepo(call, directory, headRemote);
  if (head.id !== target.id && head.parent?.id !== target.id) {
    throw new CallError(`The remote "${headRemote}" is neither ${repoOwner(target)}/${repoName(target)} nor a fork of it on this forge`, 409, "SOURCE_CONTROL_MUTATION_REMOTE_MISMATCH");
  }
  return head;
};
var resolveTarget = async (call, input) => {
  const context = objectOf(input, "context");
  const expected = objectOf(context, "target");
  const kind = text(input, "kind");
  const replayOf = objectOf(input, "replayOf");
  const primaryRemote = text(context, "primaryRemote");
  const { raw, project } = await resolveRepo(call, text(context, "directory"), primaryRemote);
  const providerTarget = { repoId: raw.id, owner: project.owner, name: project.name };
  if (kind === "change-request-create") {
    const source = await resolveHeadSource(call, text(context, "directory"), primaryRemote, raw, objectOf(input, "input"));
    return asJson({
      providerTarget: { ...providerTarget, sourceRepoId: source.id, sourceOwner: repoOwner(source) },
      target: mutationTarget(context, project, { head: text(expected, "head"), base: text(expected, "base") })
    });
  }
  const replayTarget = objectOf(replayOf, "target");
  const number = integer(replayTarget, "number") || integer(expected, "number");
  if (!number)
    throw new CallError("target number is required", 400, "INVALID_SOURCE_CONTROL_MUTATION_CONTEXT");
  if (Object.keys(replayTarget).length > 0) {
    return { providerTarget: { ...providerTarget, number }, target: replayTarget };
  }
  const pull = await readPull(call, project, number);
  for (const [key, actual] of [["head", pull.head.ref], ["base", pull.base.ref], ["headSha", pull.head.sha]]) {
    const wanted = text(expected, key);
    if (wanted && wanted !== actual)
      throw new CallError(`The pull request ${key} changed`, 409, "SOURCE_CONTROL_MUTATION_TARGET_MISMATCH");
  }
  return asJson({
    providerTarget: { ...providerTarget, number },
    target: mutationTarget(context, project, { number, head: pull.head.ref, base: pull.base.ref, headSha: pull.head.sha })
  });
};
var readResolved = (input) => {
  const resolved = objectOf(input, "resolved");
  const providerTarget = objectOf(resolved, "providerTarget");
  return {
    providerTarget: {
      repoId: integer(providerTarget, "repoId"),
      owner: text(providerTarget, "owner"),
      name: text(providerTarget, "name"),
      number: integer(providerTarget, "number") || undefined,
      sourceRepoId: integer(providerTarget, "sourceRepoId") || undefined,
      sourceOwner: text(providerTarget, "sourceOwner") || undefined
    },
    target: objectOf(resolved, "target")
  };
};
var itemCommentPath = async (call, providerTarget, commentId) => {
  const path = `${repoPath(providerTarget)}/pulls/comments/${seg(commentId)}`;
  const { data } = await api(call, "GET", path);
  const target = data.target;
  if (target && target.pull_request != null && Number(target.pull_request.number) === providerTarget.number)
    return path;
  if (providerTarget.number) {
    const { data: list } = await api(call, "GET", `${repoPath(providerTarget)}/pulls/${providerTarget.number}/comments`);
    if (list.some((comment) => String(comment.id) === String(commentId)))
      return path;
  }
  throw new CallError("The comment is not on this pull request", 409, "SOURCE_CONTROL_MUTATION_TARGET_INVALID");
};
var mergePayload = (method) => {
  if (method === "squash")
    return { squash: true };
  if (method === "rebase")
    return { merge_method: "rebase" };
  return {};
};
var nameList = (normalized) => {
  const value = normalized.names;
  return (Array.isArray(value) ? value : []).map(String).filter(Boolean);
};
var perform = async (call, input) => {
  const kind = text(input, "kind");
  const normalized = objectOf(input, "input");
  const { providerTarget, target } = readResolved(input);
  const repo = repoPath(providerTarget);
  switch (kind) {
    case "change-request-create": {
      const sourceRepoId = providerTarget.sourceRepoId ?? providerTarget.repoId;
      const fork = sourceRepoId !== providerTarget.repoId;
      const head = text(target, "head");
      const title = normalized.draft === true ? `WIP: ${text(normalized, "title")}` : text(normalized, "title");
      const payload = {
        head: fork ? `${providerTarget.sourceOwner}:${head}` : head,
        base: text(target, "base"),
        title
      };
      const body = text(normalized, "body");
      if (body)
        payload.body = body;
      const { data } = await api(call, "POST", `${repo}/pulls`, { body: payload });
      if (branchRepoId(data.base) !== providerTarget.repoId || branchRepoId(data.head) !== sourceRepoId) {
        throw new CallError("The forge opened the pull request somewhere other than asked", 502);
      }
      return { number: data.number };
    }
    case "change-request-update": {
      const payload = { title: text(normalized, "title") };
      if (Object.hasOwn(normalized, "body"))
        payload.body = text(normalized, "body");
      await api(call, "PATCH", `${repo}/pulls/${providerTarget.number}`, { body: payload });
      return {};
    }
    case "change-request-merge": {
      const headSha = text(target, "headSha");
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      if (headSha && pull.head.sha !== headSha) {
        throw new CallError("The pull request head changed", 409, "SOURCE_CONTROL_MUTATION_TARGET_MISMATCH");
      }
      if (pullState(pull) !== "open")
        throw new CallError("The pull request is not open", 409, "SOURCE_CONTROL_MUTATION_TARGET_MISMATCH");
      await api(call, "PUT", `${repo}/pulls/${providerTarget.number}/merge`, { body: mergePayload(text(normalized, "method") || "merge") });
      const merged = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return { merged: pullState(merged) === "merged" };
    }
    case "change-request-comment":
      await api(call, "POST", `${repo}/pulls/${providerTarget.number}/comments`, { body: { body: text(normalized, "body") } });
      return {};
    case "change-request-comment-update":
      await api(call, "PATCH", await itemCommentPath(call, providerTarget, text(normalized, "commentId")), { body: { body: text(normalized, "body") } });
      return {};
    case "change-request-comment-delete":
      await api(call, "DELETE", await itemCommentPath(call, providerTarget, text(normalized, "commentId")));
      return {};
    case "change-request-state": {
      const state = text(normalized, "state");
      const { data } = await api(call, "PATCH", `${repo}/pulls/${providerTarget.number}`, { body: { state } });
      if (pullState(data) !== state)
        throw new CallError("The forge did not change the state", 502);
      return { state };
    }
    case "change-request-labels": {
      await api(call, "PUT", `${repo}/pulls/${providerTarget.number}/labels`, { body: nameList(normalized) });
      return {};
    }
    case "change-request-reviewers": {
      const wanted = nameList(normalized).map((name) => name.toLowerCase());
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.testers ?? []).map((user) => user.login);
      const added = wanted.filter((name) => !current.some((login) => login.toLowerCase() === name));
      const removed = current.filter((login) => !wanted.some((name) => name === login.toLowerCase()));
      if (added.length)
        await api(call, "POST", `${repo}/pulls/${providerTarget.number}/testers`, { body: { testers: added.join(",") } });
      if (removed.length)
        await api(call, "DELETE", `${repo}/pulls/${providerTarget.number}/testers`, { body: { testers: removed.join(",") } });
      return {};
    }
    default:
      throw new CallError(`${kind} is not something this Git host offers`, 501, "UNSUPPORTED");
  }
};
var NOT_APPLIED = { state: "failed", result: { failureStatus: 409, failureCode: "SOURCE_CONTROL_MUTATION_NOT_APPLIED" } };
var sameSet = (left, right) => {
  const a = left.map((value) => value.toLowerCase()).sort();
  const b = right.map((value) => value.toLowerCase()).sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
};
var reconcile = async (call, input) => {
  const kind = text(input, "kind");
  const normalized = objectOf(input, "input");
  const { providerTarget, target } = readResolved(input);
  const repo = repoPath(providerTarget);
  switch (kind) {
    case "change-request-create": {
      const sourceRepoId = providerTarget.sourceRepoId ?? providerTarget.repoId;
      const { data } = await api(call, "GET", `${repo}/pulls`, { query: { state: "all", page: "1", per_page: String(SCAN_SIZE) } });
      const matches = data.filter((pull) => pull.head.ref === text(target, "head") && pull.base.ref === text(target, "base") && branchRepoId(pull.head) === sourceRepoId && branchRepoId(pull.base) === providerTarget.repoId);
      return matches.length === 1 ? { state: "succeeded", result: { number: matches[0].number } } : { state: "outcome-unknown" };
    }
    case "change-request-update": {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const landed = pull.title === text(normalized, "title") && (!Object.hasOwn(normalized, "body") || (pull.body ?? "") === text(normalized, "body"));
      return landed ? { state: "succeeded", result: {} } : { state: "outcome-unknown" };
    }
    case "change-request-merge": {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return pullState(pull) === "merged" ? { state: "succeeded", result: { merged: true } } : NOT_APPLIED;
    }
    case "change-request-state": {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      return pullState(pull) === text(normalized, "state") ? { state: "succeeded", result: { state: pullState(pull) } } : NOT_APPLIED;
    }
    case "change-request-labels": {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.labels ?? []).map((label) => label.name);
      return sameSet(current, nameList(normalized)) ? { state: "succeeded", result: {} } : NOT_APPLIED;
    }
    case "change-request-reviewers": {
      const pull = await readPull(call, providerTarget, providerTarget.number ?? 0);
      const current = (pull.testers ?? []).map((user) => user.login);
      return sameSet(current, nameList(normalized)) ? { state: "succeeded", result: {} } : NOT_APPLIED;
    }
    default:
      return { state: "outcome-unknown" };
  }
};
var failureOf = (error) => {
  const message = error.message.slice(0, SOURCE_CONTROL_PROVIDER_ERROR_MESSAGE_MAX) || "Unexpected failure";
  if (error instanceof SourceControlForgeError)
    return { message, status: 502, code: "FORGE_UNREACHABLE" };
  if (!(error instanceof CallError))
    return { message, status: 500 };
  const failure = { message, status: error.status };
  if (error.code)
    failure.code = error.code;
  return failure;
};
var answer = async (request) => {
  if (!request.session)
    return { ok: false, error: { message: "Every call to this Git host needs a session", status: 400 } };
  const call = { session: request.session, identity: { provider: request.provider, instance: request.session.instance } };
  try {
    return { ok: true, data: await handlers[request.method](call, request.input, request) };
  } catch (error) {
    return { ok: false, error: failureOf(error instanceof Error ? error : new Error(String(error))) };
  }
};
var send = (response, status, body) => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};
var server = http.createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${serviceToken}`) {
    send(response, 401, { error: "unauthorized" });
    return;
  }
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  if (request.method === "GET" && path === "/health") {
    send(response, 200, { ok: true });
    return;
  }
  if (request.method !== "POST" || path !== SOURCE_CONTROL_PROVIDER_PATH) {
    send(response, 404, { error: "not found" });
    return;
  }
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    const call = readSourceControlProviderRequest(Buffer.concat(chunks).toString("utf8"));
    if (!call) {
      send(response, 400, { error: "not a source-control call" });
      return;
    }
    answer(call).then((result) => send(response, 200, result), () => send(response, 500, { error: "unexpected failure" }));
  });
});
server.listen(port, "127.0.0.1");
