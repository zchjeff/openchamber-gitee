# gitee-tracker

An [OpenChamber](https://openchamber.com) tracker extension for
[Gitee](https://gitee.com) Issues (码云). It serves repository issue boards
(`owner/repo`) and Gitee Enterprise issues (`enterprise`) as tracker
containers, and ships a **工作流 (Workflow)** panel with three guided playbooks
for requirements, tasks, and bugs.

The extension declares the OpenChamber tracker role (`provides: ["tracker"]`),
a host-run service, and a panel entry (`contributes.panel.entry` =
`panel/index.html`).

## Features

### Tracker

- **List and inspect issues** — neutral state filters (`open`, `all`, `todo`,
  `in-progress`, `done`, `canceled`), people filters (`me` / `created`),
  priority filters, and search (server-side `q` for repositories, client-side
  post-filtering for enterprises, whose API has no `q` parameter).
- **State updates** — `states.list` answers Gitee's four workflow states
  (`open`, `progressing`, `closed`, `rejected`); `items.updateState` writes
  them back.
- **Children and parents** — issue parent/child relationships are resolved by
  scanning the container (Gitee's list API has no parent filter).
- **Labels, priority, fields** — labels, Gitee priority 0–4 mapped to the
  neutral priorities, and read-only detail fields (type, priority, deadline,
  plan start, estimated duration).
- **Comments** — read issue comments and post session comments.
- **Live summaries** — resolve identifiers to current title and state.
- **Containers** — configured repositories and enterprises, with a fallback
  to the token account's repositories and enterprises when no settings are
  stored.

Tracker provider calls go through the OpenChamber host's outbound proxy; the
service never opens a network connection to Gitee itself for tracker calls,
and the Gitee token is attached only by the host.

### Workflow panel

The Workflow panel is opened from the extension's rail icon. It has a dark
theme (gold primary, blue/green/coral accents; it follows host theme tokens
when embedded) and three tabs:

- **A 需求 — 评估 → 拆分 → 排期**：步骤条（①需求评估 ②任务拆分 ③排期 ④就绪，开工）、
  「评估结论」卡（影响范围 / 可复用 / 风险 / 依赖）、「任务拆分」卡（任务编号、标题、人日，
  「以评论贴回 Gitee」把评估、拆分与排期文本作为评论写回原需求；「自动建子任务（需最小令牌 ·
  规划中）」为禁用的规划占位）、「排期建议」卡（每任务甘特条、日期轴、总人日）。
- **B 任务 — 分析 playbook**：步骤条（①读取 ②逐项分析 ③产出 playbook ④New Worktree 开工）、
  七段可折叠内容（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化），以及
  「按 playbook 开工（New Worktree）」——通过宿主 `startSession` 在新 worktree 中开工。
- **C 缺陷 — 处置流**：步骤条（①定位 ②可复现判定 ③确认 / 复现步骤 ④修复或移交测试）、
  「可复现卡」（定位 / 根因 / 改动范围，「开会话修复」先弹出确认框展示分支名建议与修复提示词，
  确认后在新 worktree 开会话修复）、「不可复现卡」（前置条件 / 步骤 / 预期 / 实际 / 观察点的
  复现步骤示例，「发送给测试（贴回缺陷）」把内容作为评论写回缺陷）。

The panel reads issue lists through `GET /workflow/items?type=requirement|task|bug`
and writes comments through `POST /workflow/comment` on its own service (via
host `serviceRequest`). When the panel page is opened standalone (outside the
host iframe) or no Gitee token is configured, it runs with built-in example
data and shows a friendly setup hint.

## Install

Build and package the extension:

```sh
bun run build      # bundles service/main.ts -> service/main.js (node) and panel/main.ts -> panel/main.js (browser IIFE)
bun test           # service + panel route integration tests against a fake Gitee v5 forge
bun run package    # writes dist/gitee-tracker/ (service, panel, manifest, README)
```

Install `dist/gitee-tracker/` in OpenChamber under **Settings → Extensions →
Folder, ZIP, or URL**: paste the absolute path of `dist/gitee-tracker/` (or
zip the folder and pick it with **Browse ZIP archive**), click **Add**, and
approve the permissions in the review dialog. The manifest requests the
`prompt` and `sessions` capabilities (plus the local service) so the panel's
New Worktree actions can start sessions; approve them when installing, then
enable the tracker role and open the Workflow panel.

### Token

For the **tracker role**, create a Gitee personal access token at
[gitee.com/profile/personal_access_tokens](https://gitee.com/profile/personal_access_tokens/new)
with the `issues`, `notes`, `projects`, and `user_info` scopes and connect it
on the extension's tracker card. The tracker sends it as
`authorization: token <token>`; the instance is `https://gitee.com`.

For the **Workflow panel**, the service reads the Gitee token from the
extension's integration settings (`contributes.integration.settings`): open
**Settings → Integrations → Gitee** and paste the same PAT into the secret
field **Workflow panel Gitee access token**. The service calls Gitee directly
with `authorization: token <token>` (15 s timeout) for `/workflow/items` and
`/workflow/comment`. Without this secret the panel stays in example mode.

The tracker manifest declares a user-supplied instance origin, so a
self-hosted Gitee-compatible API v5 server can be used if its paths match.

### Settings and containers

The integration card declares these optional settings:

- `token` — secret Gitee access token used by the Workflow panel service
- `instance` — Gitee server address (default `https://gitee.com`; http/https)
- `repos` — comma or newline separated `owner/repo` entries (up to 20)
- `enterprises` — comma or newline separated enterprise paths (up to 5)

If no repositories/enterprises settings are stored, the service serves the
first page (up to 20) of `GET /api/v5/user/repos` and the enterprises from
`GET /api/v5/user/enterprises` for the connected tracker token.

## Workflow service routes

Both routes require the host's `Authorization: Bearer <service token>` and
return JSON.

- `GET /workflow/items?type=requirement|task|bug` — verifies the configured
  token with `GET /api/v5/user`, scans configured containers up to 2 pages ×
  50 issues each, filters by issue type, and answers
  `{ok: true, configured, type, items, partial, message}`. Without a token it
  answers `{ok: true, configured: false, items: [], message, hint}`.
- `POST /workflow/comment` with `{containerId, number, body}` or
  `{identifier, body}` — resolves the issue through the tracker adapter and
  posts the body as a Gitee comment; answers `{ok: true, comment: {id}, ...}`
  or a structured error (`NOT_CONFIGURED`, `NOT_FOUND`, `AUTH`, `EMPTY_COMMENT`).

## Build & test

Requires [Bun](https://bun.sh) ≥ 1.4 and Node.js ≥ 20 (the service runs on
Node; tests run on Bun). The reference OpenChamber SDK monorepo
(`../../openchamber`) provides `bundle-guest.ts` and the manifest parser used
by the compliance test; `@openchamber/sdk` resolves to its zod-free
provider/service-host/host/UI-theme sources through the local workspace shim.

```sh
bun run build      # service and panel bundles
bun run build:service
bun run build:panel
bun test
bun run package
```

The integration tests spawn the built `service/main.js` exactly like the host
does (`OPENCHAMBER_SERVICE_PORT`, `OPENCHAMBER_SERVICE_TOKEN`,
`OPENCHAMBER_HOST_CALLBACK_URL`), stand up a fake Gitee v5 forge and an
outbound proxy that mirrors the host contract, and cover auth, listing,
filters, pagination cursor, issue details, children/parents, state updates,
comments, container fallback, read-only handle refusal, and the workflow
routes (item feeds, no-token/license states, token errors, repo and enterprise
comment write-back, validation). The manifest test parses both `package.json`
and the packaged `dist/gitee-tracker/package.json` with the reference SDK
parser at host version `2.8.2`.

## Unverified against production Gitee

The work was built without a real Gitee token and verified only against a fake
v5 forge modeled on the Gitee swagger (`v5.4.93`). Points to confirm with a
real account:

- **Repo state update** uses the owner-level
  `PATCH /api/v5/repos/{owner}/issues/{number}` with form body
  `repo=...&state=...` (per swagger formData). The swagger state enum lists
  only `open` / `progressing` / `closed`; sending `rejected` is kept and needs
  confirmation.
- **Enterprise state update** uses
  `PATCH /api/v5/enterprises/{enterprise}/issues/{number}` with form body
  `state=...`; `rejected` acceptance is likewise unconfirmed.
- **Enterprise comments** have no documented create endpoint, so
  `comments.create` (and Workflow panel write-back) resolves the issue's
  repository from `issue.repository` and posts to the repository comments
  endpoint. Reads use the enterprise comments endpoint.
- **Enterprise search** has no `q` query parameter; search text is matched
  against title and body after fetching, within the service's page budgets.
- **Account fallback** assumes the token can list its repositories via
  `/api/v5/user/repos` and its enterprises via `/api/v5/user/enterprises`.
  The swagger marks `admin` true by default on the enterprise list
  (only enterprises the user manages); the service omits it.
- **Issue type/state strings** (`issue_type`, `issue_state`) are not in the
  swagger `Issue` schema but are read defensively (falling back to the
  `*_detail` objects). Workflow type categorization (`需求`/`任务`/`缺陷`) is a
  keyword heuristic over those strings.
- **Workflow panel token**: the service reads the `token` secret from the
  extension integration settings and calls Gitee directly (not via the host
  outbound tracker proxy); confirm the setting is preserved/read by the host
  and that direct access to the configured `instance` is allowed in packaged
  mode. The integration's `token` declaration (raw scheme) is separate from
  this secret setting and is not used by the workflow routes.
- **Workflow comment write-back** posts through the same repository /
  enterprise comment paths as the tracker `comments.create` call, so the
  enterprise caveat above applies. The panel's `startSession` new-worktree
  prompt is verified only against the SDK types, not a live host session.
- **Estimated duration** (`scheduled_time`) is presented in days; the unit is
  assumed from Gitee's UI.
- **Comment listing** reads only the first 50 comments per issue, and children
  / parent resolution scans a bounded number of issue pages (4 pages of 50 by
  default), so very large containers may report `childrenMore` or miss a
  parent beyond the budget. Workflow item feeds scan at most 2 pages × 50 per
  container and report `partial: true` beyond that.
