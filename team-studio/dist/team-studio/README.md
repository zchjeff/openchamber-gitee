# team-studio（Bot Studio）

OpenChamber 面板扩展：管理 `.ocgi` 主理人团队的**名册、bot 编辑与 OpenCode 资源目录**。
它是纯 panel 扩展：没有 service、没有 tracker / source-control 角色、不调用其他扩展的 service。

- 扩展 id：`team-studio`；面板标题：**Bot Studio**（图标 `team-line`，`panel.entry = panel/index.html`）
- `engines.openchamber = ">=2.8.2"`；`contributes.capabilities = ["files"]`
- `contributes.filesystem = ["~/.config/opencode", "~/.config/opencode/**"]`（声明后自动带 `filesystem` 能力，用来读全局资源目录）

安装：Settings → Extensions → 本地文件夹选中 `team-studio/`（或打包后的 `team-studio/dist/team-studio/`），批准 `files` 与 `filesystem` 权限。

## 三个页签

| 页签 | 读什么 | 做什么 |
| --- | --- | --- |
| **A 团队** | 项目 `.ocgi/team.yaml`、`.ocgi/templates/<id>.md`、`.opencode/agents/team/<id>.md` | roster 校验：运行文件存在 = **在岗**，否则 **缺员** 并按 `fallback_policy` 显示「本次降级：缺 {role} → {fallback}」；模板就绪但未上线可点「从模板上线」/「全部上线」；模板与运行文件不一致可「以模板为准同步」；展示 `flows` 每条步骤的承办角色与缺员兜底、`fallback_policy`、`conventions` |
| **B 编辑** | 选中的 bot：运行文件（没有则模板）解析出的 agent markdown | 表单编辑标题、模式、描述、职责、技能、MCP、兜底、约束（代码编辑权限 / shell 逐次确认 / 仅放行本角色技能）、系统提示词 body；实时预览由约束推导出的 `permissions`；保存写回 3 个文件；「重置」丢弃未保存修改 |
| **C 资源** | `~/.config/opencode/opencode.json(c)`（`model`、`mcp.servers`）、`~/.config/opencode/skills`、项目 `.opencode/skills`、`~/.config/opencode/agents`、项目 `.opencode/agents`、在岗的 `team/*` bot | 展示模型、MCP 服务（及绑定它的角色）、技能（来源 global/project 与绑定角色数）、子代理 agents（含 mode 与 description）；读取失败只给提示不阻断团队页签 |

**新项目一键初始化**：项目还没有 `.ocgi/team.yaml` 时，空态卡提供「初始化默认团队」按钮 —— 写入 `.ocgi/team.yaml`（主理人 + 9 个角色、三条 flows、兜底策略）、`.ocgi/templates/*.md`（10 个通用模板）与 `.opencode/agents/team/*.md`（10 个运行文件），共 21 个文件，立即可用（OpenCode 热加载）。`project.name` 取当前项目目录名。默认团队是通用的（不绑定具体仓库的命令/端口），`.ocgi/deploy.yaml` 需按项目补充。

## 读写规则

面板只通过宿主文件 API 访问（`readFile / writeFile / stat / listDir`）：

- 项目相对路径（`.ocgi/...`、`.opencode/...`）走 `files` 能力；`~/` 开头的全局路径走 `filesystem` globs。
- 保存一个 bot 时会依次写：
  1. `.ocgi/templates/<id>.md`（或 `orchestrator.template` 指定的路径）——角色模板，含 frontmatter、body、末尾 `<!-- bot-meta ... -->`
  2. `.opencode/agents/team/<id>.md`——运行层 agent 文件（OpenCode **热加载**，无需重启）
  3. `.ocgi/team.yaml`——名册（规范化重写：字段顺序固定，超长字符串列表用块式，其余保持原值）
- 「从模板上线」「以模板为准同步」只写 `.opencode/agents/team/<id>.md`（内容 = 模板原文）。

### 约束 → permissions 映射

frontmatter 的 `permissions` 由约束推导（规则从上往下，末条匹配生效，宽规则在前）：

| 约束（team.yaml `constraints`） | 生成的权限规则 |
| --- | --- |
| `mode: primary` | `subagent * allow` |
| `deny-edit` | `edit * deny` |
| `edit-tests-only` | `edit * deny`、`edit test/** allow`、`edit docs/testing/** allow`、每个 skill `skill <name> allow` |
| `shell-ask` | `shell * ask` |
| `allow-own-skill` | 每个 skill `skill <name> allow` |

其余 `bot-meta`（role/title/skills/mcps/fallback/template）随保存写入。未知约束原样保留。

## 与 .ocgi 约定层的关系

- `.ocgi/team.yaml` 是名册与流程映射的事实来源；`orchestrator` 段 + `roles`（9 个）+ `flows`（需求 / 任务 / 缺陷）+ `fallback_policy` 由面板解析校验。
- 运行层 agent ID：`.opencode/agents/team/<id>.md` → `team/<id>`，主理人为 `team/orchestrator`。
- 目前只能编辑名册里已有的角色（主理人 + `roles`）；不支持在面板里新增/删除任意角色（可手改 team.yaml 与模板后点「刷新」）。
- 与 `gitee-tracker` 的整合靠约定层：同一份 `.ocgi/team.yaml` + 项目根 `AGENTS.md`（P3 会给三条流程标注承办角色）+ 命令模板；扩展之间不互调 service。

## 打包

```bash
bun run build      # bundle-guest → panel/main.js（browser IIFE）
bun test           # test/team.test.ts、panel-content、panel-theme、manifest
bun run package    # → dist/team-studio/{package.json, README.md, panel/}
```

打包产物 `dist/team-studio/` 可直接通过 Settings → Extensions 的「文件夹」安装。根目录 `scripts/build-all.sh all` 会一并构建、测试、打包、校验本扩展。

## 已知限制

- 读取 `~/.config/opencode` 依赖宿主授予的 `filesystem` globs 权限；未授权时资源页签只显示读取提示，团队/编辑页签仍可用。
- 编辑表单不覆盖 frontmatter 中未知的额外键之外的高级字段（如 `model`、`steps`、`hidden` 等），这些键若原文件存在会原样保留（extra），但没有表单控件。
- 「从模板上线」是覆盖运行文件的单向操作；运行文件有手工改动且与模板不一致时，如要以运行文件为准，请进编辑器保存（保存会把当前编辑内容写回模板 + 运行文件 + team.yaml 三处）。
- 独立浏览器打开（无宿主）只显示「未连接 OpenChamber 宿主」空态。