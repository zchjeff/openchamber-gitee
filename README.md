# OpenChamber Gitee 集成插件 v1

面向 [OpenChamber](https://openchamber.com) 2.8.2 的 **Gitee（码云）集成**，交付物包括：

- `gitee-tracker` 扩展：tracker 角色（Gitee Issues，仓库与企业工作项），以及 **Workflow 工作流面板**；
- `gitee-scm` 扩展：source-control 角色（Gitee Pull Request）；
- `team-studio` 扩展：**Bot Studio** 面板（.ocgi 主理人团队名册 / bot 编辑 / OpenCode 资源目录，纯 panel 扩展，无 service）；
- 工作流指令层：`AGENTS.md` 规则模板 + 三条项目级命令模板（需求 / 任务 / 缺陷）；
- 根目录统一构建/测试/打包脚本与一致性检查。

> 本交付在**没有真实 Gitee 令牌**的条件下完成：所有扩展测试都跑在本地 **fake forge**（假 Gitee v5 HTTP 服务）上，仅公共只读 API 用于字段核对。凡涉及生产 Gitee 写入的结论均标注为「未验证」。

## 组件清单

| 组件 | 位置 | 角色 | 主要能力 |
| --- | --- | --- | --- |
| `gitee-tracker` | `gitee-tracker/` | `provides: ["tracker"]`（标签 **Gitee Issues**） | 仓库 `owner/repo` 与企业 `enterprise` 两类容器；列表/详情/过滤（人、优先级、状态、搜索）；状态更新（`open` / `progressing` / `closed` / `rejected`）；父子关联；标签/优先级/字段；评论；会话评论；实时摘要。标识符为 Gitee 短码（`short-code`，如 `I8UJ1K`）。要求 OpenChamber `>=2.8.2`。 |
| `gitee-scm` | `gitee-scm/` | `provides: ["source-control"]`（标签 **Gitee**） | PR 列表/详情/文件与 diff/补丁；分支状态与实时摘要；评论读取/发表/编辑/删除；标签；评审人（Gitee `testers`）；开关 PR；合并（`merge` / `squash` / `rebase`）；创建与更新 PR（同仓库/ fork）；项目识别与分支列表。**不支持** issues、reviews、CI、draft。要求 OpenChamber `>=2.8.1`。 |
| `team-studio` | `team-studio/` | 纯 panel 扩展，无 service、无 tracker/source-control 角色（图标 `team-line`，标题 **Bot Studio**） | 三个页签：**A 团队**（读 `.ocgi/team.yaml` + `.ocgi/templates/` + `.opencode/agents/team/`，roster 校验「在岗/缺员」、缺员兜底行、模板上线/同步、flows 映射、fallback_policy、conventions）、**B 编辑**（bot 表单：标题/模式/描述/职责/技能/MCP/兜底/约束/系统提示词；派生 permissions 预览；保存写回模板 + 运行文件 + team.yaml，OpenCode 热加载）、**C 资源**（`~/.config/opencode` 与项目 `.opencode` 的模型、MCP、技能、agents，以及绑定了它们的团队角色）。要求 OpenChamber `>=2.8.2`。 |
| Workflow 面板 | `gitee-tracker/panel/`（`panel.entry = panel/index.html`） | `gitee-tracker` 的扩展面板（标题「Gitee 工作流」，扩展栏 **Gitee Tracker** 图标） | 三个页签：**A 需求**（评估/拆分/排期；「以评论贴回 Gitee」）、**B 任务**（七段分析 playbook；「按 playbook 开工（New Worktree）」）、**C 缺陷**（可复现卡「开会话修复」先弹确认框；不可复现卡「发送给测试（贴回缺陷）」）。通过服务路由 `GET /workflow/items?type=requirement\|task\|bug`、`POST /workflow/comment` 读写 Gitee；未配置令牌或独立打开时显示示例数据。 |
| 工作流指令层 | `workflow/` | 纯文档，无代码 | `workflow/AGENTS.md`（复制/合并到目标 Gitee 仓库根目录的规则模板）、`workflow/README.md`（接入与说明）、`workflow/commands/gitee-requirement.md` / `gitee-task.md` / `gitee-bug.md`（可选 `/` 命令模板）。 |

扩展清单要点：

- `gitee-tracker`：`openchamber.apiVersion = 1`，`engines.openchamber = ">=2.8.2"`；`contributes.service` 声明 `provides: ["tracker"]`；`contributes.tracker` 使用 token 认证（`header: authorization`、`scheme: token`、创建令牌路径 `/profile/personal_access_tokens`）；`contributes.panel` 有 `id: "gitee-tracker"`、`name: "Gitee Tracker"`、`icon: "gitee-fill"`、`entry: "panel/index.html"`；`contributes.capabilities = ["prompt", "sessions"]`（面板的 `startSession` 新建 worktree 需要）；`contributes.integration` 名为 **Gitee**，声明 `token`（Workflow 面板 secret）、`instance`、`repos`、`enterprises` 四个设置项。
- `gitee-scm`：`openchamber.apiVersion = 1`，`engines.openchamber = ">=2.8.1"`；`contributes.service` 声明 `provides: ["source-control"]`，`permissions.exec = ["git"]`；`contributes.panel` 仅 `id: "gitee-scm"`、`name: "Gitee"`、`icon: "gitee-logo"`（无面板页）；`contributes.sourceControl` 能力含 `projects`、`changeRequests`、`comments`、`commentEdit`、`state`、`labels`、`reviewers`、`merge`（`merge`/`squash`/`rebase`）、`changeRequestPatch`、`liveSummaries`；PR URL 模板为 `/{owner}/{repo}/pulls/{number}`；token scheme 为 `bearer`，scopes 为 `projects`、`pull_requests`、`issues`、`notes`、`user_info`。
- `team-studio`：`openchamber.apiVersion = 1`，`engines.openchamber = ">=2.8.2"`；**无 `contributes.service`**；`contributes.panel` 有 `id: "team-studio"`、`name: "Bot Studio"`、`icon: "team-line"`、`entry: "panel/index.html"`；`contributes.capabilities = ["files"]`（项目内 `.ocgi/` 与 `.opencode/agents/team/` 相对路径读写）；`contributes.filesystem = ["~/.config/opencode", "~/.config/opencode/**"]`（自动带 `filesystem` 能力，用于读全局 agents/skills/mcp.servers 资源目录）。

## 目录结构

```text
openchamber-gitee/
├── README.md                     # 本文件：总览、安装、工作流用法、约束与未验证项
├── package.json                  # 根脚本入口（build / test / package / verify）
├── scripts/
│   ├── build-all.sh              # 一键构建 + 类型检查 + 全部测试 + 打包 + 产物校验
│   ├── setup-shims.sh            # 重建 node_modules 下的 @openchamber/sdk 本地 shim
│   └── check-consistency.sh      # 扩展 id/角色/面板/文档/工作流一致性检查
├── workflow/
│   ├── AGENTS.md                 # 工作流规则模板（复制到目标 Gitee 仓库根目录）
│   ├── README.md                 # 工作流指令层说明
│   └── commands/                 # 可选项目命令：gitee-requirement / gitee-task / gitee-bug
├── gitee-tracker/                # tracker 扩展 + Workflow 面板（OpenChamber >= 2.8.2）
│   ├── package.json              # 扩展 manifest（openchamber 块）
│   ├── service/main.ts|main.js   # 宿主托管的 tracker 服务（构建产物 main.js，零运行时依赖）
│   ├── panel/index.html|main.ts|main.js  # Workflow 面板（main.js 为浏览器 IIFE 产物）
│   ├── src/                      # Gitee v5 API、仓库/企业适配器、设置解析
│   ├── test/                     # fake Gitee v5 forge + 服务/面板路由 + manifest 合规测试
│   ├── scripts/package.ts        # 打包到 dist/gitee-tracker/
│   ├── README.md                 # 扩展文档（安装、令牌、面板、未验证项）
│   └── dist/gitee-tracker/       # 可安装产物：package.json、service/、panel/、README.md
├── gitee-scm/                    # source-control 扩展（OpenChamber >= 2.8.1）
│   ├── package.json              # 扩展 manifest（openchamber 块）
│   ├── service/main.ts|main.js   # 宿主托管的 source-control 服务
│   ├── test/                     # fake Gitee v5 forge + 服务 + manifest/URL 模板测试
│   ├── scripts/package.ts        # 打包到 dist/gitee-scm/
│   ├── README.md                 # 扩展文档（能力、不支持项、未验证 Gitee API）
│   └── dist/gitee-scm/           # 可安装产物：package.json、service/、README.md
└── team-studio/                  # Bot Studio 面板扩展（OpenChamber >= 2.8.2，纯 panel）
    ├── package.json              # 扩展 manifest（capabilities: files + filesystem globs）
    ├── panel/team.ts|main.ts|main.js  # 纯逻辑（YAML/agent markdown/perms 往返）+ 面板 UI + 浏览器 IIFE 产物
    ├── panel/index.html          # 面板页（宿主 --oc-* 主题变量）
    ├── test/                     # roster/往返逻辑 + 面板文案 + 主题 + manifest 测试
    ├── scripts/package.ts        # 打包到 dist/team-studio/
    ├── README.md                 # 扩展文档（三页签、读写规则、约束映射、已知限制）
    └── dist/team-studio/         # 可安装产物：package.json、panel/、README.md
```

## 快速开始

### 环境要求

- **OpenChamber ≥ 2.8.2**（`gitee-scm` 要求 ≥ 2.8.1，`gitee-tracker` 要求 ≥ 2.8.2；严格校验 `openchamber.engines.openchamber`）。
- **Bun ≥ 1.4**（构建与测试）、**Node.js ≥ 20**（服务进程、打包校验脚本）。
- **OpenChamber 参考源码**放在本仓库同级目录 `../openchamber`（构建脚本 `packages/sdk/scripts/bundle-guest.ts`、SDK 运行时与 manifest parser 来自这里；也可用环境变量 `OPENCHAMBER_REF` 指向别的路径）。
- 无 Gitee 令牌即可完成全部构建与测试。

### 构建 / 测试 / 打包（一键）

```bash
# 全新 clone 时先安装各扩展 devDependencies（node_modules 被 .gitignore 忽略）
(cd gitee-tracker && bun install)
(cd gitee-scm && bun install)
(cd team-studio && bun install)

# 一键：必要时重建 SDK shim → 构建三扩展 → scm 类型检查 → 跑全部测试 → 打包 → 校验产物与文档一致性
bash scripts/build-all.sh          # 等价于根目录 `bun run verify`

# 分步模式
bash scripts/build-all.sh build    # 只构建（+ typecheck）
bash scripts/build-all.sh test     # 只跑测试（依赖已构建的 service/main.js）
bash scripts/build-all.sh package  # 只打包并校验 dist 产物与一致性
```

`scripts/build-all.sh` 会依次执行：

1. 若 `node_modules/@openchamber/sdk` 本地 shim 缺失（例如刚 `bun install` 完），运行 `scripts/setup-shims.sh` 重建（shim 把 `@openchamber/sdk` 指向 `../openchamber/packages/sdk/src/` 的零 zod 运行时模块）；
2. `gitee-tracker`：`bun run build`（`service/main.ts → service/main.js`，`panel/main.ts → panel/main.js`）、`bun test test/`、`bun run package`；
3. `gitee-scm`：`bun run build`（`service/main.ts → service/main.js`）、`bun run typecheck`（`tsc --noEmit`）、`bun test test/`、`bun run package`；
4. `team-studio`：`bun run build`（`panel/main.ts → panel/main.js`）、`bun test test/`、`bun run package`（→ `dist/team-studio/`）；
5. 校验 `dist/` 必需文件齐全，且 `dist/*/service/main.js`、`dist/gitee-tracker/panel/main.js`、`dist/team-studio/panel/main.js` 与源码构建字节一致；
6. 运行 `scripts/check-consistency.sh`（扩展 id/角色/面板/能力/manifest 与 dist 一致性、team-studio 能力与 globs、工作流文件与根 README 关键内容检查）。

也可进入各扩展目录单独执行（与扩展 README 一致）：

```bash
cd gitee-tracker && bun run build && bun test && bun run package
cd gitee-scm && bun run build && bun run typecheck && bun test test/ && bun run package
cd team-studio && bun run build && bun test test/ && bun run package
```

最近一次全量自测结果（`bash scripts/build-all.sh`）：`gitee-tracker` 66 pass / 0 fail / 471 expects（4 文件）；`gitee-scm` 38 pass / 0 fail / 126 expects（2 文件）；`team-studio` 30 pass / 0 fail / 250 expects（4 文件）；`tsc --noEmit` 无错误；三扩展打包与一致性检查通过。

### 安装扩展（Settings → Extensions，本地文件夹 + 批准权限）

对 `gitee-tracker`、`gitee-scm` 与 `team-studio` 重复以下步骤（`team-studio` 的打包产物在 `team-studio/dist/team-studio`）：

1. 打开 **Settings → Extensions**，在「**Folder, ZIP, or URL**」输入框填入打包产物的**绝对路径**（例如 `/Users/…/openchamber-gitee/gitee-tracker/dist/gitee-tracker`，`gitee-scm` 用 `dist/gitee-scm`），点 **Add**；也可以点 **Browse folder** 选目录，或把 `dist/gitee-tracker` 压成 ZIP 后用 **Browse ZIP archive** / 直接拖入。注意要包含构建后的 JS（`dist/` 里已经是构建产物）。
2. 宿主弹出权限复核对话框（**Allow {name}?** → **Review permissions** / **Allow and enable**），确认并启用：
   - **gitee-tracker** 申请：本地服务（`service`，以当前用户权限运行）、`prompt`（在会话中发消息，消耗 token 且可运行工具）、`sessions`（访问项目与会话，可在任意已注册项目/新 worktree 创建并打开会话）、`network`（通过 Settings → Integrations 连接的账号访问外部服务）；并说明其作为 tracker **Gitee Issues** 的读写（改状态、发会话评论，令牌留在 OpenChamber）。
   - **gitee-scm** 申请：本地服务（`service`）以及 `exec` 权限 `git`（服务会调用 `git` 二进制）；并说明其作为 Git 主机 **Gitee** 的 PR 操作。
   - **team-studio** 申请：`files`（读写当前项目内的 `.ocgi/` 与 `.opencode/agents/team/`，无 `..` 逃逸）与 `filesystem`（只读 `~/.config/opencode` 下 `/agents`、`/skills`、`opencode.json(c)` 的资源目录）；**不申请**本地服务、`prompt`、`sessions` 或网络。
   - 安装后可在扩展卡片的 **Review permissions** 再次复核；以后版本若申请更多能力，需要重新批准。
3. 安装完成后确认扩展卡片为启用状态；`gitee-tracker` 会在侧栏/扩展栏出现 **Gitee Tracker** 图标（打开 Workflow 面板）。

### 配置 Gitee PAT 与容器映射（面板向导 / Settings → Integrations）

先在 Gitee 创建个人访问令牌：<https://gitee.com/profile/personal_access_tokens/new>，勾选 scopes：`projects`、`pull_requests`、`issues`、`notes`、`user_info`（见各扩展 manifest 的 token 声明）。

**Workflow 面板配置（推荐，面板内向导）**：打开 Workflow 面板 → 在「连接 Gitee」卡片粘贴一次 Gitee 私人令牌（密码框，需要 `issues`、`notes`、`projects`、`user_info` 权限）→ 点「连接并读取仓库」验证令牌并读取该账号可见仓库 → 勾选要关注的仓库（可搜索、全选/清空；不选 = 自动使用账号下前 20 个仓库）→ 点「保存并开始」。令牌只保存到扩展自己的数据目录 `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json`（目录不存在会自动创建，文件权限 `0o600`，结构 `{ token, instance, repos }`），无需进设置页；保存后页头显示「已连接 <login> · <N 个仓库|自动>」与「配置」按钮，可随时修改令牌/仓库或「断开向导配置」。`/workflow/*` 路由优先使用这份向导配置（含 token、instance、repos），调用 Gitee 时直连配置的实例（15 s 超时）。

**Settings → Integrations 配置（tracker / source-control，以及 Workflow 卡片回退）**：

1. **Gitee Issues** 卡片（tracker 角色）：填写 **Server address** = `https://gitee.com`，**API token** 粘贴 PAT → 连接。主机以 `authorization: token <PAT>` 附加令牌，服务本身不接触令牌，只通过宿主出站代理调用 Gitee。连接后：
   - **项目映射**：`Default project` 指定默认本地项目；`Projects by group` 可按容器/分组映射到不同本地项目，决定 Source Board 里 `New session in worktree…` 的工作项落到哪个本地项目。
   - **Session comments**（可选）：打开后，新会话首次发送时登记一个工作项并评论，完成/失败沿用同一工作项；要求 OpenChamber 会话地址是公网可访问的 `http(s)` origin。
2. **Gitee** 卡片（source-control 角色）：粘贴同一 PAT（服务端以 `Authorization: Bearer <PAT>` 调用 Gitee API v5）。默认实例 `https://gitee.com`，可添加企业版自定义实例。
3. **Gitee** 集成卡片设置（Workflow 面板回退，`contributes.integration.settings`）：向导配置不存在时 `/workflow/*` 路由回退使用这里的字段；向导配置存在时 `enterprises` 仍沿用这里（或 `/user/enterprises` 回退）：
   - **Workflow panel Gitee access token**（secret）：Workflow 面板读写 Gitee 用的 PAT（scope 同上）；不填且没有向导配置则面板停留在示例模式并提示配置；
   - **Gitee server address (optional, default https://gitee.com)**：Workflow 面板调用的 Gitee 实例地址；
   - **Repositories (owner/repo, comma or newline separated)**：Workflow 面板扫描的仓库容器（最多 20 个）；
   - **Enterprises (comma or newline separated)**：Workflow 面板扫描的企业容器（最多 5 个）；
   - 仓库/企业留空时，服务回退到当前令牌账号的 `GET /api/v5/user/repos`（首页、最多 20 个）与 `GET /api/v5/user/enterprises`。

> 容器映射有两层：tracker 的 **Default project / Projects by group**（工作项 → 本地 OpenChamber 项目，作用于 Source Board / New worktree）；Workflow 面板的 **repos / enterprises**（面板扫描哪些 Gitee 容器，由面板向导或 Settings 回退决定）。两者独立配置。向导配置只影响 `/workflow/*` 与 Workflow 面板，不改变 tracker provider（`POST /tracker` 仍由宿主出站代理注入令牌并使用 Settings 卡片设置）。

### 启用工作流指令层

1. 把 `workflow/AGENTS.md` 复制到目标 Gitee 仓库根目录；若已有 `AGENTS.md`，把「Gitee 工作流」各节合并进去，不要覆盖原有规则。首次接入也走 PR，不直接推默认分支。
2. 可选：把 `workflow/commands/*.md` 复制到目标仓库的 `.opencode/commands/`，提交后在聊天里输入 `/gitee-requirement I8UJ1K`、`/gitee-task I8UJ1K`、`/gitee-bug I8UJ1K`（`Settings → Commands` 可查看 OpenChamber 识别到的命令）。
3. 详见 [`workflow/README.md`](workflow/README.md)。

## 三条工作流用法

所有流程由 Gitee Issue 的 `issue_type` 分派，**按前缀/包含匹配**（Gitee 线上值可能带后缀，fake forge 为「需求（问题或诉求）」），不要用全等匹配；类型未设置或无法判断时先问清楚。

### 需求（`issue_type` 前缀「需求」）

- **入口**：Source Board（Issues and PRs）Tracker 列表选中需求 → `New session in worktree…`；或 Workflow 面板 **A 需求** 页签；或 `/gitee-requirement <编号>`。
- **步骤**：① 对照现有代码评估（影响范围 / 可复用 / 风险 / 依赖）→ ② 任务拆分（子任务表，单任务 ≤3 人日，写前置依赖编号）→ ③ 排期建议（执行顺序、日期区间、总人日与假设）→ ④ 把三部分作为**一条评论**贴回原需求（Workflow 面板点「以评论贴回 Gitee」，或代理按 `AGENTS.md` 模板回帖），不改需求正文、不擅自改状态 → ⑤（可选，涉及 UI/交互时）原型交互师出交互原型（artifact 页链接贴回评论），辅助用户确认排期。
- **门禁**：只分析不写代码；等用户确认排期后，才从需求用 `New Worktree` 发起实现（见「任务」与分支约定）。
- **子任务创建（需最小 `issues` 写权限令牌）**：拆分后点面板「自动建子任务（parent_id）」，服务路由 `POST /workflow/children` 在原需求下逐个创建子任务（`parent_id` 关联父级，`issue_type` 默认沿用「任务」）并把创建结果拼进评论贴回；企业工作项没有创建接口（`CREATE_UNSUPPORTED`），子任务只作为评论清单存在。与真实 Gitee 的创建行为待令牌实测（见「已知限制」）。

### 任务（`issue_type` 前缀「任务」）

- **入口**：Source Board Tracker 列表选中任务 → `New session in worktree…`；或 Workflow 面板 **B 任务** 页签（「按 playbook 开工（New Worktree）」）；或 `/gitee-task <编号>`。
- **步骤**：先产出固定的**七段分析**（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化；某段确实不适用时写「不适用」+ 理由，不能省略）→ 把报告贴回任务评论（PR 描述链接该评论或摘要关键结论）→ 含 UI 的任务由原型交互师出交互原型（artifact 页链接贴回评论），主理人发确认卡，用户确认后才进入实现（纯后端任务在评论写明「原型：不适用」+ 理由）→ 用 `New Worktree` 在独立分支实现 → 实现偏离分析时先更新报告 → 测试命令与结果写进 PR/评论，未验证点单独列出。
- **门禁**：分析先于编码；含 UI 的任务须经「交互原型 → 用户明确确认」门禁（确认后的原型即前端实现规格）；禁止在默认分支直接提交/推送。

### 缺陷（`issue_type` 前缀「缺陷」）

- **入口**：Source Board Tracker 列表选中缺陷 → `New session in worktree…`；或 Workflow 面板 **C 缺陷** 页签；或 `/gitee-bug <编号>`。
- **步骤**：① 先定位不改代码（根因、影响文件/函数、触发条件、修复面、可能回归的功能，带代码/日志证据）→ ② 分岔：
  - **A. 100% 可复现且改动范围明确**：先在聊天里发确认卡（复现命令/步骤与复现率、根因与证据、计划改动文件与行为变化、风险与回滚方式），得到用户明确确认后，才在新会话/新分支修复（Workflow 面板「开会话修复」先弹出确认框展示建议分支与提示词，确认后创建新 worktree 会话）。**未确认不得改代码。**
  - **B. 不能 100% 复现（或无法判断）**：不改代码，产出一份「复现步骤示例」评论贴回缺陷（前置条件 / 步骤 / 预期 / 实际 / 观察点 / 复现率 / 已排除；无法判断时写明还缺哪些信息），交给测试跟进（Workflow 面板「发送给测试（贴回缺陷）」）。

### 分支、多工作项与合并

- **分支**：用 OpenChamber 原生 `New Worktree` 从工作项发起，默认分支名为 `issue-<编号>-<随机词>`，创建时可按团队约定改成 `<type>/<编号>-<slug>`（如 `feat/I8UJ1K-export-csv`、`fix/I8UJ1K-null-owner`）；Workflow 面板的建议分支即 `feat/…` / `fix/…` 形式。**同一交付只用一个分支**，不得直接提交/推送到默认分支。
- **多工作项 → 一个 PR**：主工作项用 `New Worktree`，其余工作项用 `Attach to session` 关联到同一会话，在同一分支完成全部改动后只开一个 PR，描述逐行写 `closes I8AAAA` 等；合并后逐个把工作项状态改为「已完成」（Source Board 状态菜单）并在每个工作项评论合并链接（`closes` 是否自动关单未验证，不依赖）。
- **提交信息**：`<type>(<scope>): <摘要> (<编号>)`，如 `feat(export): add CSV export (I8UJ1K)`。
- **会话自动评论**：打开 Session comments 后，新会话首次发送登记一个工作项并评论「开始」，完成/失败沿用同一工作项；一个会话只记录一个工作项（通常是最后关联的），多工作项时其余由代理手动补评论；公网 `http(s)` origin 才会发送。

## Bot Studio 面板（`team-studio`）

`team-studio` 是独立于 Gitee 集成的纯 panel 扩展：管理 `.ocgi` 约定层的主理人团队（名册 / bot 编辑 / OpenCode 资源目录），不调用其他扩展的 service，与 Gitee 流程靠同一份 `.ocgi/team.yaml` 约定联动。

- **打开**：安装后在扩展栏点 **Bot Studio**（图标 `team-line`）。
- **A 团队**：读当前项目 `.ocgi/team.yaml`、`.ocgi/templates/<id>.md`、`.opencode/agents/team/<id>.md`；运行文件存在 = 「在岗」，否则「缺员」并按 `fallback_policy` 显示「本次降级：缺 {role} → {fallback}」；模板已就绪但未上线可「从模板上线」/「全部上线」，模板与运行文件不一致可「以模板为准同步」；展示 `flows`（需求 / 任务 / 缺陷）的每一步承办角色与缺员兜底、`fallback_policy`、`conventions`。项目还没有 `.ocgi/team.yaml` 时显示初始化引导（可复制试点仓库 `ethicall_aplo` 的 `.ocgi/`）。
- **B 编辑**：选一个 bot（主理人 + 9 个角色），表单编辑标题、模式、描述、职责、技能、MCP、兜底、约束（代码编辑权限 `edit` / `deny-edit` / `edit-tests-only`、`shell-ask`、`allow-own-skill`）与系统提示词 body；表单实时预览由约束推导的 `permissions`；「保存」依次写回 `.ocgi/templates/<id>.md` → `.opencode/agents/team/<id>.md` → `.ocgi/team.yaml`（OpenCode 热加载，无需重启）；「重置」丢弃未保存修改。
- **C 资源**：读 `~/.config/opencode/opencode.json(c)`（`model` 与 `mcp.servers`）、`~/.config/opencode/skills`、项目 `.opencode/skills`、`~/.config/opencode/agents`、项目 `.opencode/agents` 与在岗的 `team/*`；技能/MCP 标注来源与绑定了它的团队角色；读取失败只给提示、不阻断团队/编辑页签。
- **权限模型**：`contributes.capabilities = ["files"]` + `contributes.filesystem = ["~/.config/opencode", "~/.config/opencode/**"]`；无 `service`、无 `prompt` / `sessions`。项目相对路径只能落在当前打开的项目里，`..` 与越界 symlink 会被宿主拒绝。
- **约定 ↔ 权限**：`deny-edit` → `edit * deny`；`edit-tests-only` → `edit * deny` + `edit test/** allow` + `edit docs/testing/** allow` + 每个技能 `skill <name> allow`；`shell-ask` → `shell * ask`；`allow-own-skill` → 每个技能 `skill <name> allow`；`mode: primary` → `subagent * allow`（规则从上到下、末条匹配生效）。
- **已知限制**：只能编辑名册已有角色（不支持在面板里新增/删除角色，可手改 `team.yaml` 与模板后点「刷新」）；frontmatter 里未知的额外键会原样保留但没有表单控件（`model`、`steps`、`hidden` 等需手改或后续版本支持）；「以模板为准同步」是单向覆盖运行文件；独立浏览器（无宿主）只显示空态。详见 `team-studio/README.md`。

## 约束

1. **一个扩展一种角色**：`gitee-tracker` 只提供 `tracker` 角色（`service.provides = ["tracker"]`），`gitee-scm` 只提供 `source-control` 角色（`service.provides = ["source-control"]`）。宿主按角色分派能力，不要把两种角色的方法混进同一扩展，也不要声明不实现的角色。
2. **工作项字符串编号走 tracker**：Gitee 的 Issue 编号是字符串（如 `I6MXG` / `I8UJ1K`），OpenChamber 的 source-control issue 模型要求整数编号，因此 `gitee-scm` **不声明** `issues` 能力（`presentation.urls.issue = []`，服务对 `listIssues` / `getIssue` / `issueComments` 返回 `501 UNSUPPORTED`）。所有工作项读写（列表、详情、状态、评论、父子、会话评论）走 `gitee-tracker`（`identifier: "short-code"`）。PR 编号是整数，走 `gitee-scm`。
3. **PR 走 scm**：Pull Request 的浏览、评论、标签、评审人（testers）、开关、合并、创建/更新、diff、实时摘要只由 `gitee-scm` 负责；它不提供 reviews / review threads / CI / draft PR 能力。
4. **令牌只在 OpenChamber / 扩展数据目录**：tracker 与 scm 服务不直接联网，所有 Gitee 调用经宿主出站代理，PAT 由宿主附加；唯一例外是 Workflow 面板服务，它优先读取面板向导写入扩展数据目录的 `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json`（权限 `0o600`，不通过任何接口返回令牌），没有向导配置时回退读取 `contributes.integration.settings` 的 secret 字段 `token`，并直接调用配置的 Gitee 实例（15 s 超时），详见「已知限制与待验证项」。
5. **规则以 `AGENTS.md` 为准**：Workflow 面板、Source Board、命令模板都是入口或辅助视图，不替代 `AGENTS.md` 的门禁（分析先于编码、缺陷修复前确认、默认分支保护、PR 关联全部工作项）。面板分类是关键词启发式（需求/缺陷关键词，其余归任务），类型未知时仍应按 `AGENTS.md` 先问清楚。
6. **不提交敏感信息**：令牌、密钥、个人邮箱不写进仓库、评论或日志。

## 已知限制与待验证项

### 未用真实 Gitee 令牌验证（需 Day 0 / 真令牌实测）

- **企业工作台 API Day 0 实测**：Gitee 企业（Enterprise）工作项的列表、详情、搜索、评论、状态更新只按 v5 文档实现并用 fake forge 测试；上线首日（Day 0）需用真实企业令牌实测，包括：企业状态 `PATCH /api/v5/enterprises/{enterprise}/issues/{number}`（`rejected` 是否接受）、企业评论读取、企业评论创建回退到 `issue.repository` 的仓库评论端点、企业搜索无 `q` 参数而走客户端过滤、账号回退 `/api/v5/user/enterprises`（实现未传 `admin` 参数）。Workflow 面板对企业的评论贴回走同一条评论路径，同样适用。
- **Gitee 关单 / 写接口未验证**：PR 描述里的 `closes <编号>` 是否触发 Gitee 自动关单**未验证**，交付不依赖它，以合并后状态回写 + 合并链接评论兜底。以下写入接口按 v5 文档实现但未对生产验证：
  - tracker：仓库状态 `PATCH /api/v5/repos/{owner}/issues/{number}`（form 体 `repo=…&state=…`，swagger 状态枚举只列 `open`/`progressing`/`closed`，`rejected` 待确认）；企业状态 PATCH；评论创建。
  - scm：`PATCH /repos/{o}/{r}/pulls/{n}`（`state` 开关）、PR 评论 `PATCH`、`PUT /pulls/{n}/labels`（JSON 数组）、`POST`/`DELETE /pulls/{n}/testers`（逗号分隔字符串）、`PUT /pulls/{n}/merge`（`merge_method`/`squash`/`force_merge` 等）、`GET /pulls/{n}.diff`（失败时回退逐文件 patch 拼 diff）、`GET /contents/{path}?ref=`、`GET /pulls/option_testers`（404 回退 collaborators）。
  - 各扩展 README 的「Unverified」章节列有完整清单（`gitee-tracker/README.md`、`gitee-scm/README.md`），代码中相应位置标有 `TODO-verify`。
- **Workflow 面板 token 与宿主打包模式**：服务优先读取面板向导保存的 `$OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json`，没有时回退 integration settings 的 `token` secret，并**直连** Gitee（不走 tracker 的宿主出站代理）；需在真实安装的 OpenChamber 中确认宿主传入的扩展数据目录可写、文件权限为 `0o600`、settings secret 可读取，且打包模式允许访问所配置的实例。面板向导的 `serviceRequest` 配置流程与 `startSession`（新建 worktree 会话）仅对照 SDK 契约、服务集成测试与独立无头 Chrome 验证，未在真实宿主完整点测。向导配置的 token 未在真实 Gitee 上验证（全部测试基于 fake forge）。
- **面板数据是辅助生成**：面板从 `/workflow/items` 读取真实事项标题/类型/状态/正文后，评估结论、任务拆分、排期甘特、七段 playbook 文案与缺陷复现卡由前端按事项字段确定性生成，**不是**代理完成代码分析后的结论；正式交付仍以代理按 `AGENTS.md` 回帖的评论为准。未配置 token 或独立打开时面板显示内置示例数据。
- **会话自动评论**：仅在 OpenChamber 会话 origin 为公网 `http(s)` 时发送；服务端每个会话只记录一个工作项；实际自动评论文本为英文（`OpenChamber session started|completed|failed`），文档中的「开始/完成/失败」是行为描述。
- **`issue_type` / `issue_state` 字符串**：不在 Gitee swagger 的 `Issue` schema 中，服务做了防御式读取（回退到 `*_detail`）；线上自定义类型与权限需按实际字段调整，fake forge 只证明流程与字段映射。`scheduled_time`（预估工时）单位按天假定。
- **分页/预算**：评论只读每项前 50 条；父子解析扫描容器最多 4 页 × 50 条（超大容器可能 `childrenMore` 或漏父项）；Workflow 面板事项源每个容器最多 2 页 × 50 条并返回 `partial: true`。

### v1 能力边界

- **子任务创建走自有 service 路由**：OpenChamber tracker 扩展契约的写方法只有 `items.updateState` 与 `comments.create`，**宿主契约本身不提供创建 Issue**；子任务创建由 gitee-tracker 自己的服务路由 `POST /workflow/children` 调 Gitee `POST /api/v5/repos/{owner}/issues`（form：`repo`、`title`、`body`、`parent_id`，父需求有 `issue_type` 时带 `issue_type: 任务`）实现，需要带最小 `issues` 写权限的令牌；**企业工作项（`ent:` 容器）没有创建接口**，只作为评论清单贴回。无真实令牌，Gitee 创建行为（尤其 `parent_id`/`issue_type`）标注为未验证。需求评估/拆分/排期仍作为一条评论贴回原需求（面板「以评论贴回 Gitee」或代理回帖）；任务七段报告、合并结果等需在 Gitee 网页评论区或由代理回帖。
- 会话自动评论一个会话只覆盖一个工作项；多工作项需手动补齐。
- `gitee-scm` 不支持 issues / reviews / CI / draft PR（原因见 `gitee-scm/README.md`）；Gitee issues 由 tracker 承担。
- `gitee-tracker` 的 `capabilities.fields` 依赖参考 checkout（2.8.2 之后提交）的 tracker fields 支持；公开 npm 的 `@openchamber/sdk@2.8.2` 尚无该能力，需在公开发布的宿主上复核 manifest 能否安装。
- 构建依赖同级 `../openchamber` 参考源码（`bundle-guest.ts`、manifest parser、SDK 运行时 shim）；本地 `@openchamber/sdk` shim 位于被 `.gitignore` 忽略的 `node_modules/` 下，缺失时运行 `scripts/setup-shims.sh` 重建。manifest 合规测试需要 `zod`，按 `gitee-tracker/node_modules/zod` → `gitee-scm/node_modules/zod` → `/Users/zhangchanghong/.opencode/node_modules/zod` 顺序回退（新机器可在一个扩展目录执行 `bun add -d zod`）。

## 待用户提供项

| 项 | 需要的输入 | 用途 |
| --- | --- | --- |
| **测试仓库** | 至少一个可写的 Gitee 测试仓库 `owner/repo`（以及可选的企业路径 `enterprise`）；真实 PAT（scope：`projects`、`pull_requests`、`issues`、`notes`、`user_info`） | Day 0 用真实令牌验证企业工作台 API、issue 状态/评论写入、PR 写接口与 Workflow 面板读写；请勿使用生产仓库试写 |
| **分支命名约定** | 团队约定的分支命名格式（默认 `issue-<编号>-<随机词>`，面板建议 `feat/<编号>-<slug>` / `fix/<编号>-<slug>`） | 固化到目标仓库的 `AGENTS.md` 与命令模板，避免每个会话临时改名 |
| **测试角色** | 缺陷流程中负责复现跟进的测试角色/人员（Gitee 账号或团队）；以及是否启用 Session comments、OpenChamber 的公网会话地址 | 不可复现缺陷的复现步骤评论移交对象与通知方式 |

## 相关文档

- [`gitee-tracker/README.md`](gitee-tracker/README.md)：tracker 能力、Workflow 面板、令牌与服务路由、构建/测试、未验证项。
- [`gitee-scm/README.md`](gitee-scm/README.md)：source-control 能力与不支持项、安装、构建/测试、未验证的 Gitee API。
- [`workflow/README.md`](workflow/README.md)：工作流指令层接入步骤、三条流程触发方式、可视化入口关系、事实依据。
- [`workflow/AGENTS.md`](workflow/AGENTS.md)：复制到目标仓库的工作流规则模板。
