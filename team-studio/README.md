# team-studio（Bot Studio）

OpenChamber 面板扩展：管理 `.ocgi` 主理人团队的**名册、bot 编辑与 OpenCode 资源目录**。
它是纯 panel 扩展：没有 service、没有 tracker / source-control 角色、不调用其他扩展的 service。

- 扩展 id：`team-studio`；面板标题：**Bot Studio**（图标 `team-line`，`panel.entry = panel/index.html`）
- `engines.openchamber = ">=2.8.2"`；`contributes.capabilities = ["files"]`
- `contributes.filesystem = ["~/.config/opencode", "~/.config/opencode/**", "~/.config/magpie/library", "~/.config/magpie/library/**"]`（声明后自动带 `filesystem` 能力，用来读全局资源目录）

安装：Settings → Extensions → 本地文件夹选中 `team-studio/`（或打包后的 `team-studio/dist/team-studio/`），批准 `files` 与 `filesystem` 权限。升级到带 magpie scope 的版本后需重新批准一次 `filesystem` 权限。

**符号链接的 magpie 技能**：magpie 把技能真实目录放在 `~/.config/magpie/library/skills/`，并在 `~/.config/opencode/skills/` 里放指向它们的 symlink。宿主 `listDir` 会把 symlink 一律报成 `other`，且校验路径时先解析 symlink 到真实位置再匹配 filesystem globs —— 所以面板对 `kind === 'other'` 的条目用 `host.stat`（会跟随 symlink）探测真实类型，manifest 同时声明 magpie library 目录，两面配合才能把 magpie 管理的技能列出来。agents 目录的 symlink `.md` 同理。

## 三个页签

| 页签 | 读什么 | 做什么 |
| --- | --- | --- |
| **A 团队** | 项目 `.ocgi/team.yaml`、`.ocgi/templates/<id>.md`、`.opencode/agents/team/<id>.md` | roster 校验：运行文件存在 = **在岗**，否则 **缺员** 并按 `fallback_policy` 显示「本次降级：缺 {role} → {fallback}」；模板就绪但未上线可点「从模板上线」/「全部上线」；模板与运行文件不一致可「以模板为准同步」；`team.yaml` 的 `version` 低于扩展内置的 `SCAFFOLD_VERSION` 时显示「默认团队有新版本」横幅，可查看逐项对比并勾选采纳（见下文）；bot 卡片展示 `duty` + 细分职责 `duties`、边界 `boundaries`、技能 / MCP / 规则 `rules`、兜底与约束；展示 `flows` 每条步骤的承办角色与缺员兜底、`fallback_policy`、`conventions` |
| **B 编辑** | 选中的 bot：运行文件（没有则模板）解析出的 agent markdown | 表单编辑标题、模式、描述、职责（`duty` + 细分职责 `duties` 条目 + 边界 `boundaries` 条目）、技能、MCP、规则 `rules`、兜底、约束（代码编辑权限 / shell 逐次确认 / 仅放行本角色技能）、系统提示词 body；实时预览由约束推导出的 `permissions`；保存写回 3 个文件，其中 body 的「## 职责」「## 边界」「## 规则」三段按表单结构化字段重新生成（手改这三段会被覆盖，其余段保留）；「重置」丢弃未保存修改 |
| **C 资源** | `~/.config/opencode/opencode.json(c)`（`model`、`mcp.servers`）、`~/.config/opencode/skills`、项目 `.opencode/skills`、项目 `.ocgi/rules/*.md`、`~/.config/opencode/agents`、项目 `.opencode/agents`、在岗的 `team/*` bot | 展示模型、MCP 服务（及绑定它的角色）、技能（来源 global/project 与绑定角色数）、规则（项目 `.ocgi/rules/` 的标题与引用角色）、子代理 agents（含 mode 与 description）；读取失败只给提示不阻断团队页签 |

**新项目一键初始化**：项目还没有 `.ocgi/team.yaml` 时，空态卡提供「初始化默认团队」按钮 —— 写入 `.ocgi/team.yaml`（主理人 + 9 个角色、三条 flows、兜底策略，`version: SCAFFOLD_VERSION`）、`.ocgi/deploy.yaml`（部署阶段骨架）、`.ocgi/rules/*.md`（10 条默认规则）、`.ocgi/templates/*.md`（10 个通用模板）与 `.opencode/agents/team/*.md`（10 个运行文件），共 32 个文件，立即可用（OpenCode 热加载）。`project.name` 取当前项目目录名。默认团队是通用的（不绑定具体仓库的命令/端口），`.ocgi/deploy.yaml` 的各 stage 命令需按项目补充。

**职责三层与资源三类**：team.yaml 每个角色有 `duty`（一句话定位）+ `duties[]`（细分职责）+ `boundaries[]`（提示词层边界，可与 `constraints` 权限层重叠）；资源分 `skills[]`、`mcps[]`、`rules[]` 三类。规则文件放 `.ocgi/rules/<id>.md`（首行 `# 标题` 为显示名，其余为正文），保存 bot 时按勾选的 `rules[]` 把规则内容内联进 agent body 的「## 规则」段（OpenCode 没有按 agent 挂规则的原生机制；全员公约仍写在仓库根 `AGENTS.md`，由 OpenCode 自动继承）。

### 默认团队从哪来（开发仓库 `.ocgi` + `.opencode` → 构建时内嵌）

默认团队**不再硬编码在源码里**，而是以本开发仓库自己的约定层为唯一事实源，构建时用 `scripts/embed-scaffold.ts` 读入并生成 `panel/scaffold-data.ts`：

- 名册（`version`、`roles`、`flows`、`fallback_policy`、`conventions`）来自仓库根的 `.ocgi/team.yaml`；
- 规则库来自 `.ocgi/rules/*.md`，部署骨架来自 `.ocgi/deploy.yaml`；
- 每个 bot 的内容**取自 `.opencode/agents/team/<id>.md` 运行文件**（live 缺失时才回退 `.ocgi/templates/<id>.md` 并给出 warning）；
- 生成的模块随 `panel/main.js` 打包进扩展，`defaultTeamScaffold()` 用它初始化新项目（模板与运行文件写入相同内容）；`SCAFFOLD_VERSION` 直接取 `.ocgi/team.yaml` 的 `version`。

因此：在本仓库面板里改 bot（写 `.ocgi/templates` + `.opencode/agents/team` + `.ocgi/team.yaml`）→ 重新 `bun run build && bun run package` → 这次改动就成为扩展的默认值。`bun run embed` 可单独重新生成 `scaffold-data.ts`；`bun test` 会校验它与 `.ocgi` + `.opencode` 同步（过期即红）。

**两层管理**：扩展默认层（本仓库，随扩展版本发布）→ 项目层（各项目自己的 `.ocgi`/`.opencode`）。默认值只单向流向项目，项目内改动不会回写默认；发布新默认 = 本仓库改 bot 后把 `.ocgi/team.yaml` 的 `version` +1 再打包，其他项目打开面板即收到升级提示。

**扩展默认源识别**：面板检测 `team-studio/package.json` 是否存在来判断当前项目就是本开发仓库 —— 团队页签显示「扩展默认源」徽章与发布提示，并**抑制升级横幅**（源仓库自己不该被构建时内嵌的旧默认反过来提示升级）。

### 默认团队版本与升级（脚手架演进）

扩展内置默认团队的版本号记在 `SCAFFOLD_VERSION`（即开发仓库 `.ocgi/team.yaml` 的 `version`），初始化时写入项目 `team.yaml` 的 `version`。已初始化的项目打开面板时，扩展把项目与内置默认逐项对比：

- **有可采纳项**（`team.yaml` 的 `version` 低于 `SCAFFOLD_VERSION`）：团队页签显示「默认团队有新版本」横幅 → 「查看升级」打开逐项 diff 列表（角色 / 规则文件 / `.ocgi/deploy.yaml` / 配置项；新增 / 有变更 / 自定义（保留）），「查看对比」并排显示项目现状与新默认内容。
  - 默认勾选：**新增项** ✓（直接补上）；**有变更项** ✗（尊重项目自己的改动，需手动勾选采纳）。
  - 「升级所选」只写勾选项对应的文件（角色 = 模板 + 运行文件；规则 = `.ocgi/rules/<id>.md`；部署 = `.ocgi/deploy.yaml`），并合并 `team.yaml` 对应条目与 `version`；`@config`（flows / 兜底策略 / 约定）作为一项单独列出，默认不勾选。
  - 项目自加的角色与项目自加的规则文件标为「自定义（保留）」，永不被删除或覆盖。
- **内容已经完全一致、只是版本号落后**：自动只把 `team.yaml` 的 `version` 提到 `SCAFFOLD_VERSION`（不改其他文件）；写入失败时仍显示横幅，可在升级面板点「仅更新版本号」重试。

## 读写规则

面板只通过宿主文件 API 访问（`readFile / writeFile / stat / listDir`）：

- 项目相对路径（`.ocgi/...`、`.opencode/...`）走 `files` 能力；`~/` 开头的全局路径走 `filesystem` globs。
- 保存一个 bot 时会依次写：
  1. `.ocgi/templates/<id>.md`（或 `orchestrator.template` 指定的路径）——角色模板，含 frontmatter、body、末尾 `<!-- bot-meta ... -->`
  2. `.opencode/agents/team/<id>.md`——运行层 agent 文件（OpenCode **热加载**，无需重启）
  3. `.ocgi/team.yaml`——名册（规范化重写：字段顺序固定，超长字符串列表用块式，其余保持原值）

  模板与运行文件内容相同：body 的「## 职责」「## 边界」「## 规则」三段由 team.yaml 的 `duty`/`duties`/`boundaries` 与 `.ocgi/rules/<id>.md` 重新生成，其余段（工作方式等）保留 body 原文；选中的规则文件缺失时跳过并在保存提示里列出。
- 「从模板上线」「以模板为准同步」只写 `.opencode/agents/team/<id>.md`（内容 = 模板原文）。
- **外部改动冲突保护**：面板记住每次加载/保存后的文件内容基线（`state.baselines`）。保存或上线前先重读目标文件，若磁盘内容与基线不一致（`git pull`、其他编辑器改过），不直接写入，而是弹出冲突提示：
  - 编辑器保存：可「覆盖（用我的）」/「重新加载（丢弃我的编辑）」/「取消」；
  - 上线 / 全部上线：确认「仍要覆盖」才写运行文件；
  - 点「刷新」会重新读取磁盘并重置基线。

### 约束 → permissions 映射

frontmatter 的 `permissions` 由约束推导（规则从上往下，末条匹配生效，宽规则在前）：

| 约束（team.yaml `constraints`） | 生成的权限规则 |
| --- | --- |
| `mode: primary` | `subagent * allow` |
| `deny-edit` | `edit * deny` |
| `edit-tests-only` | `edit * deny`、`edit test/** allow`、`edit docs/testing/** allow`、每个 skill `skill <name> allow` |
| `shell-ask` | `shell * ask` |
| `allow-own-skill` | 每个 skill `skill <name> allow` |

其余 `bot-meta`（role/title/skills/mcps/rules/fallback/template）随保存写入。未知约束原样保留。

### 模型（model）配置

每个 bot 可配 `model`（`providerID/modelID[#variant]`，如 `magpie/auto/glm-5.3`）：

- `team.yaml`：`roles[].model` / `orchestrator.model`（键缺席 = 继承全局默认模型，即 `~/.config/opencode/opencode.json` 的 `model`）。
- agent frontmatter：`model:` 行（在 `mode:` 之后；留空不输出该行），OpenCode 热加载生效。
- 面板：编辑页签「模型（model）」输入框 + 候选 datalist（全局默认 → `opencode.json` 的 `providers.*.models` → 内置推荐）；团队卡片显示模型 chip（短名，悬停看全称；空显示「继承默认」）；资源页签列出「默认模型 / 可用模型」。
- 保存时同一份 model 写入 `team.yaml` + 模板 + 运行文件；清空 = 继承（`team.yaml` 键与 frontmatter `model:` 行一并移除）。
- 默认团队分层：`magpie/auto/glm-5.3` → orchestrator / planner / architect / prototyper / investigator / reviewer；`magpie/group/stable-dp-v4.1-flash` → backend / frontend / tester / deployer。

## 与 .ocgi 约定层的关系

- `.ocgi/team.yaml` 是名册与流程映射的事实来源；`orchestrator` 段 + `roles`（9 个）+ `flows`（需求 / 任务 / 缺陷）+ `fallback_policy` 由面板解析校验。
- `.ocgi/rules/<id>.md` 是 Bot 专属规则库（首行 `# 标题` + 正文），由 `roles[].rules` / `orchestrator.rules` 引用；全员公约仍写在仓库根 `AGENTS.md`（OpenCode 原生继承，面板不管理）。
- 运行层 agent ID：`.opencode/agents/team/<id>.md` → `team/<id>`，主理人为 `team/orchestrator`。
- 目前只能编辑名册里已有的角色（主理人 + `roles`）；不支持在面板里新增/删除任意角色（可手改 team.yaml 与模板后点「刷新」）。
- 与 `gitee-tracker` 的整合靠约定层：同一份 `.ocgi/team.yaml` + 项目根 `AGENTS.md`（P3 会给三条流程标注承办角色）+ 命令模板；扩展之间不互调 service。

## 打包

```bash
bun run embed      # .ocgi/team.yaml + .opencode/agents/team/*.md → panel/scaffold-data.ts
bun run build      # embed + bundle-guest → panel/main.js（browser IIFE）
bun test           # test/team.test.ts、panel-content、panel-theme、manifest
bun run package    # → dist/team-studio/{package.json, README.md, panel/}
```

改默认 bot 的发布流程：本仓库面板里改 bot（或直接改 `.opencode/agents/team/*.md`）→ 把 `.ocgi/team.yaml` 的 `version` +1 → `bun run build && bun run package`。

打包产物 `dist/team-studio/` 可直接通过 Settings → Extensions 的「文件夹」安装。根目录 `scripts/build-all.sh all` 会一并构建、测试、打包、校验本扩展。

## 已知限制

- 读取 `~/.config/opencode` 与 `~/.config/magpie/library` 依赖宿主授予的 `filesystem` globs 权限；未授权时资源页签只显示读取提示，团队/编辑页签仍可用。带 magpie scope 的版本升级后需重新批准 `filesystem` 权限，否则 magpie 技能仍不会出现在资源页签。
- 编辑表单不覆盖 frontmatter 中未知的额外键之外的高级字段（如 `steps`、`hidden` 等），这些键若原文件存在会原样保留（extra），但没有表单控件。
- 「从模板上线」「以模板为准同步」仍是覆盖运行文件的单向操作（模板原文 → 运行文件）；运行文件在面板外被改过时会先弹确认，运行文件有手工改动且与模板不一致时，如要以运行文件为准，请进编辑器保存（保存会把当前编辑内容写回模板 + 运行文件 + team.yaml 三处）。
- 默认团队升级不自动删除用户自加角色，也不在未勾选时覆盖已变更角色的模板 / 名册；`team.yaml` 的 `version` 目前只记 `SCAFFOLD_VERSION`，没有逐项迁移历史。升级选中 `@config` 会整体替换 `conventions` / `fallback_policy` / `flows` 三段，默认不勾选。
- 默认 bot 内容以开发仓库 `.opencode/agents/team/<id>.md` 为准（模板与运行文件由面板保存保持一致；直接手改 `.ocgi/templates` 而不改运行文件不会进入默认值）。默认源仓库识别基于 `team-studio/package.json` 存在与否，仅在本开发仓库生效。
- 独立浏览器打开（无宿主）只显示「未连接 OpenChamber 宿主」空态。