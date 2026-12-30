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

The Workflow panel is opened from the extension's rail icon. It follows the
host theme tokens (`--oc-*`, with dark fallbacks) so light and dark host themes
stay readable, and has three tabs:

- **A 需求：评估→拆分→排期**：步骤条（①需求评估 ②任务拆分 ③排期 ④就绪，开工）；
  「评估结论 · <编号>」卡（副标题「对照仓库现有代码」，键值行：影响范围 / 可复用 / 风险 / 依赖）
  与「任务拆分」卡（右侧标注「回写：评论贴回 Gitee」，任务编号、标题、人日）在宽屏并排、
  窄屏堆叠；「以评论贴回 Gitee」把评估、拆分与排期文本作为评论写回原需求；「自动建子任务（parent_id）」用最小 `issues` 写权限令牌在原需求下逐个创建子任务（`parent_id` 关联父级）并把创建结果拼进评论贴回（服务路由 `POST /workflow/children`；企业工作项无创建接口，会提示 `CREATE_UNSUPPORTED`）；下方全宽「排期建议」卡显示真实日期（月-日）四刻度甘特轴、
  每任务「编号 任务名」条（宽度按人日）与页脚「共 N 项任务 · 总人日 X 人日」。
- **B 任务：分析 playbook**：步骤条（①读取 ②逐项分析 ③产出 playbook ④New Worktree 开工）、
  卡片标题「<编号> · <标题>」与副标题「分析产物 · 固定七段结构」，七段可折叠内容
  （架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化，首段默认展开），以及
  「按 playbook 开工（New Worktree）」——通过宿主 `startSession` 在新 worktree 中开工。
- **C 缺陷：处置流**：步骤条（①定位 ②可复现判定 ③确认 / 复现步骤 ④修复或移交测试）、
  宽屏两列卡片：「<编号> · 可复现」卡（定位 / 根因 / 改动范围，确认提示框「确认后才会开修复会话 ·
  分支 <branch>」+「开会话修复」先弹出确认框展示分支名建议与修复提示词，确认后在新 worktree
  开会话修复；「稍后」延后处理）与「<编号> · 不可复现」卡（「复现步骤示例」：前置条件 /
  步骤 1..n / 预期 / 实际 / 观察点，「发送给测试（贴回缺陷）」把内容作为评论写回缺陷）。

The 「当前事项」 bar lists active (待办 / 进行中) items by default, with
进行中 first and then 待办; a checkbox 「显示已完成/已关闭 (N)」 (unchecked by
default) switches the request to `scope=all` so 已完成 / 已拒绝 items are also
shown after the active ones, while option text carries the state mark
（进行中 / 待办 / 已完成 / 已拒绝）. The bar and toggle stay rendered while a
page is loading and when active results are empty but `hiddenCount > 0`, so a
list containing only completed/closed items can be revealed with the toggle. The selection is kept when the same issue
is still in the list after toggling or refreshing, otherwise it falls back to
the first item. Example mode includes a closed requirement and a completed task
so the hidden count and toggle can be exercised without a token.

The panel reads issue lists through `GET /workflow/items?type=requirement|task|bug&scope=active|all`,
writes comments through `POST /workflow/comment`, and manages its own
configuration through `GET /workflow/setup` and `POST /workflow/setup/{verify,save,clear}`
on its own service (via host `serviceRequest`).

**Configuration wizard (recommended).** Open the panel, paste a Gitee personal
access token in the 「连接 Gitee」 card (password field, scopes `issues`, `notes`,
`projects`, `user_info`), click 「连接并读取仓库」 to verify the token and list
the account's repositories (up to 100 shown with search, select all/clear,
private/public tag and description), tick the repositories to follow (none =
automatic: the first 20 account repositories), and click 「保存并开始」. The
configuration is written to `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json`
as `{ token, instance, repos }` with mode `0o600`; the token stays in the
extension data directory and is never returned by the setup routes. Once saved,
the panel header shows 「已连接 <login> · <N 个仓库|自动>」 with a 「配置」 button
(edit mode: change token, adjust repositories, or 「断开向导配置」 to delete the
wizard file and fall back to settings). The Settings card remains a supported
fallback. When the panel page is opened standalone (outside the host iframe)
or no Gitee token is configured, it runs with built-in example data and offers
「暂时跳过」 to keep viewing the demo.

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

For the **Workflow panel**, the recommended entry is the in-panel
configuration wizard: open the Workflow panel, paste the token into 「连接
Gitee」 (no need to visit Settings), verify and select repositories, then save.
The service stores `{ token, instance, repos }` in
`$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json` (directory created if
needed; file mode `0o600`). When this wizard config exists it takes priority for
all `/workflow/*` routes (token, instance and repositories; `repos: []` means
automatic fallback to the first 20 account repositories). Enterprises remain
outside the wizard and keep using the Settings card's `enterprises` or
`GET /api/v5/user/enterprises`.

**Fallback:** open **Settings → Integrations → Gitee** and paste the same PAT
into the secret field **Workflow panel Gitee access token** (and optionally
server address, repositories, enterprises). This still works when no wizard
config file exists. The service calls Gitee directly with
`authorization: token <token>` (15 s timeout) for `/workflow/items` and
`/workflow/comment`. Without either source the panel stays in example mode.
The tracker role's `POST /tracker` provider always uses the host outbound
settings/credentials and is not affected by the wizard config.

The tracker manifest declares a user-supplied instance origin, so a
self-hosted Gitee-compatible API v5 server can be used if its paths match.

### Fallback settings and containers

The integration card declares these optional fallback settings (used when no
wizard config file exists; `enterprises` also applies to wizard configs):

- `token` — secret Gitee access token used by the Workflow panel service
- `instance` — Gitee server address (default `https://gitee.com`; http/https)
- `repos` — comma or newline separated `owner/repo` entries (up to 20)
- `enterprises` — comma or newline separated enterprise paths (up to 5)

If no repositories/enterprises are configured (neither wizard nor settings),
the service serves the first page (up to 20) of `GET /api/v5/user/repos` and
the enterprises from `GET /api/v5/user/enterprises` for the effective token.
Wizard repository normalization trims entries, accepts only `owner/repo`
matching the settings pattern, deduplicates case-insensitively, ignores invalid
entries and caps the list at 20.

## Workflow service routes

All routes require the host's `Authorization: Bearer <service token>` and
return JSON. Setup responses and error messages never include the token.

- `GET /workflow/items?type=requirement|task|bug&scope=active|all` — verifies
  the effective token (wizard first, Settings fallback) with
  `GET /api/v5/user`, scans the effective containers up to 2 pages × 50 issues
  each, filters by issue type, and answers
  `{ok: true, configured, type, scope, items, hiddenCount, partial, message}`.
  `scope` defaults to `active`: only `todo` / `in-progress` items are returned
  (ordered in-progress first, then todo), while `hiddenCount` reports matching
  done/canceled issues for the panel toggle. `scope=all` returns every matching
  item ordered in-progress, todo, done, canceled (Gitee order preserved within
  a state). Unclosed streams (`open` + `progressing`) are always fetched before
  `closed` / `rejected`, so `WORKFLOW_ITEMS_MAX` cannot be consumed by
  completed/closed issues before active ones. Without a token it answers
  `{ok: true, configured: false, items: [], hiddenCount: 0, message, hint}`
  guiding the user to the panel 「配置」 wizard (or the Settings fallback).
- `POST /workflow/comment` with `{containerId, number, body}` or
  `{identifier, body}` — resolves the issue through the tracker adapter and
  posts the body as a Gitee comment; answers `{ok: true, comment: {id}, ...}`
  or a structured error (`NOT_CONFIGURED`, `NOT_FOUND`, `AUTH`, `EMPTY_COMMENT`).
- `GET /workflow/setup` — answers
  `{ok: true, configured, source: 'wizard'|'settings'|'none', login?, name?, instance, repos, autoRepos}`
  without the token (login/name are fetched from `GET /api/v5/user` best-effort).
- `POST /workflow/setup/verify` with `{token?, instance?}` — uses the stored
  wizard token when `token` is omitted, calls `GET /api/v5/user` and
  `GET /api/v5/user/repos?page=1&per_page=100`, and answers
  `{ok: true, login, name?, instance, repos: [{fullName, private, htmlUrl?, description?}]}`;
  invalid tokens answer 401 `{ok: false, code: 'AUTH', message}` and network /
  upstream failures answer 502-style `GITEE_ERROR`.
- `POST /workflow/setup/save` with `{token?, instance?, repos?}` — verifies the
  token first (401 refuses without writing), normalizes repositories, writes
  `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json` (mode `0o600`) and
  answers `{ok: true, configured: true, source: 'wizard', login, instance, repos}`.
- `POST /workflow/setup/clear` — deletes the wizard config file and answers
  `{ok: true, configured, source: 'settings'|'none', repos, instance}` for the
  Settings fallback state.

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
`OPENCHAMBER_HOST_CALLBACK_URL`, `OPENCHAMBER_SERVICE_DATA_DIR` pointing at a
temporary directory), stand up a fake Gitee v5 forge and an outbound proxy that
mirrors the host contract, and cover auth, listing, filters, pagination cursor,
issue details, children/parents, state updates, comments, container fallback,
read-only handle refusal, the workflow routes (item feeds, no-token/license
states, token errors, repo and enterprise comment write-back, validation) and
the setup wizard (three setup states without token leaks, verify valid/401,
save file mode `0o600` and repo normalization, stored-token reuse, refusal to
write on invalid token, clear fallback, wizard priority over Settings and that
the tracker provider still follows Settings). The manifest test parses both
`package.json` and the packaged `dist/gitee-tracker/package.json` with the
reference SDK parser at host version `2.8.2`.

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
- **Workflow panel token**: the service reads the token from the wizard file
  `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json` first, then falls back
  to the `token` secret from the extension integration settings, and calls
  Gitee directly (not via the host outbound tracker proxy); confirm that
  direct access to the configured `instance` is allowed in packaged mode and
  that the host-provided `OPENCHAMBER_SERVICE_DATA_DIR` is writable by the
  service. The integration's `token` declaration (raw scheme) is separate from
  this secret setting and is not used by the workflow routes. The wizard file
  is stored with mode `0o600`; verify host backup/permission behavior in a real
  install.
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
