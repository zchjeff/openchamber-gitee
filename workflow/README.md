# Gitee 工作流指令层

把 Gitee 工作项接入 OpenChamber 的团队约定。目录只有文档与可选命令模板，不含代码。

## 文件

| 文件 | 用途 |
| --- | --- |
| `AGENTS.md` | 工作流模板，复制到目标 Gitee 项目根目录（或合并进已有 `AGENTS.md`） |
| `commands/gitee-requirement.md` | 可选：`/gitee-requirement <编号>`，需求评估 + 拆分 + 排期 |
| `commands/gitee-task.md` | 可选：`/gitee-task <编号>`，任务七段分析 |
| `commands/gitee-bug.md` | 可选：`/gitee-bug <编号>`，缺陷定位与复现分岔 |
| `commands/gitee-review.md` | 可选：`/gitee-review <编号>`，由 `team/reviewer` 做双轴评审并起草 PR |
| `commands/gitee-test.md` | 可选：`/gitee-test <编号>`，由 `team/tester` 做自动化测试与回归 |
| `commands/gitee-deploy.md` | 可选：`/gitee-deploy <编号>`，由 `team/deployer` 按 `.ocgi/deploy.yaml` 部署 |

## 前置条件

- OpenChamber 2.8.2 及以上（`gitee-scm` 要求 ≥2.8.1，`gitee-tracker` 要求 ≥2.8.2）。
- 已安装并启用两个扩展：
  - `gitee-tracker`：tracker 角色（工作项、状态、评论、会话评论）+ Workflow 面板（扩展栏图标打开，A 需求 / B 任务 / C 缺陷 三个页签）；
  - `gitee-scm`：source-control 角色（PR、评论、状态、标签、评审人、合并、实时摘要）；不提供 CI/检查（未声明 `ci`，服务返回 `ci: null` / `checks: null`）。
- 安装入口：`Settings → Extensions` 的「Folder, ZIP, or URL」（可填本地文件夹路径、ZIP 或 Git 地址）点「Add」，在权限对话框点「Allow and enable」批准服务与能力；扩展的账号与权限在 `Settings → Integrations` 的 Gitee 卡片完成。
- 测试环境没有真实 Gitee 令牌时，用本地 fake forge（假 Gitee HTTP 服务）验证，不要把假数据当真实字段结论。

## 在 Gitee 项目启用

1. **放规则**：把 `AGENTS.md` 放到仓库根目录。已有 `AGENTS.md` 时，把「Gitee 工作流」各节合并进去，不要覆盖原有规则。首次接入也走 PR，不直接推默认分支。
2. **连账号**：
   - `Settings → Integrations` 的 **Gitee Issues** 卡片（tracker 角色）：填 Server address（`https://gitee.com`）与 API token，令牌至少能读工作项、写评论；
   - 同页的 **Gitee** 卡片（source-control 角色）：令牌范围按 `gitee-scm` 声明选择（`projects`、`pull_requests`、`issues`、`notes`、`user_info`）；
   - 在 **Gitee** 集成卡片的「Workflow panel Gitee access token」填同一个人令牌，Workflow 面板才读取真实事项并可贴回评论；同卡片的 `repos` / `enterprises` 是面板扫描的容器列表（留空则回退到令牌账号下的仓库/企业）；
   - 给 tracker 配项目映射（Default project / Projects by group），工作项才会落到正确的本地项目。
3. **开自动评论**：在 Gitee Issues（tracker）卡片打开 **Session comments**。新会话首次发送时登记工作项并评论「开始」，完成/失败沿用同一工作项；会话地址必须是公网可访问的 `http(s)` origin。
4. **可选命令**：把 `commands/*.md` 复制到目标仓库的 `.opencode/commands/`，提交后即可在聊天里输入 `/gitee-requirement I8UJ1K`、`/gitee-test I8UJ1K`、`/gitee-review I8UJ1K`、`/gitee-deploy I8UJ1K`。也可在 `Settings → Commands` 里查看 OpenChamber 识别到的命令。
5. **可选团队**：目标仓库有 `.ocgi/team.yaml` 与 `.opencode/agents/team/*.md` 时，主理人（`team/orchestrator`）按名册做 roster 校验并分派子 bot；缺员按兜底策略执行并标注 `本次降级：缺 <role> → <fallback>`。没有这些文件时三条流程照旧，只由当前会话的 agent 执行。`.ocgi/` 约定与 Bot Studio 面板（`team-studio` 扩展）见根 README「Bot Studio 面板」一节。

## 三条流程怎么触发

| 类型 | 触发方式 | 产出 |
| --- | --- | --- |
| 需求 | `Source Board`（Issues and PRs）的 Tracker 列表选中需求 → `New session in worktree…`；或 Workflow 面板 A 需求页签（「以评论贴回 Gitee」）；或 `/gitee-requirement I8…` | 对照代码评估 + 子任务拆分 + 排期，一条评论贴回需求 |
| 任务 | `Source Board` 的 Tracker 列表选中任务 → `New session in worktree…`；或 Workflow 面板 B 任务页签（「按 playbook 开工（New Worktree）」）；或 `/gitee-task I8…` | 七段分析（架构/API/前后端/实现/集成/测试/部署）后实现 |
| 缺陷 | `Source Board` 的 Tracker 列表选中缺陷 → `New session in worktree…`；或 Workflow 面板 C 缺陷页签（可复现卡确认后开会话修复 / 不可复现卡贴回复现步骤）；或 `/gitee-bug I8…` | 先定位；100% 可复现且范围明确 → 聊天确认后才修；否则产出复现步骤交测试 |

也可以不建 worktree，先在普通会话里用 composer 的「Link {provider} Issue」引用选择器（provider 为 tracker 名称）选中工作项做分析；进入实现前必须按第 4 节建分支。

### 三个独立环节命令（团队角色）

| 命令 | 承办（缺员兜底） | 产出 |
| --- | --- | --- |
| `/gitee-test I8…` | `team/tester`（`backend` 兼任 tdd） | 测试命令与结果、回归范围，失败贴回工作项；只改 `test/**` 与 `docs/testing/**` |
| `/gitee-review I8…` | `team/reviewer`（`oracle` + `code-review`） | 规格轴 + 标准轴评审结论、PR 标题/描述/`closes`；PR 与评审人走 gitee-scm；不改码 |
| `/gitee-deploy I8…` | `team/deployer`（`wizard` 人工向导） | 按 `.ocgi/deploy.yaml` 的环境步骤执行；`gate: true` 步骤先确认；结果与未验证项贴回工作项 |

命令模板里的角色名只在仓库存在 `.ocgi/team.yaml` 时生效；缺员时首行标注降级行，与 `AGENTS.md`「主理人团队」节一致。

## 主理人团队与 Bot Studio

- `.ocgi/team.yaml` 是约定层（名册、`flows`、`fallback_policy`、`conventions`），`.ocgi/deploy.yaml` 是部署约定，`.ocgi/templates/` 是角色模板；运行层的 `.opencode/agents/team/<id>.md` 由 OpenCode 热加载。主理人入口是 `team/orchestrator`。
- `AGENTS.md`「主理人团队」节规定了开工必做（读约定 → 认工作项 → roster 校验 → 运行时校验模型/MCP → 开工卡片）、承办角色与降级行；DoD 含 roster 自检项。
- `team-studio` 扩展（Bot Studio 面板）提供三页签：**团队**（在岗/缺员、从模板上线、流程映射）、**编辑**（表单改 bot 并写回模板、运行文件与 `team.yaml`）、**资源**（全局与项目 agents / skills / MCP）。它与 tracker/scm 不互调服务，只通过 `.ocgi/` 约定与 `AGENTS.md` 联动。

## 与可视化入口的关系

`gitee-tracker` 有两个可视化入口，二者都不改变规则：

- **Workflow 面板**（扩展栏 Gitee Tracker 图标）：`contributes.panel.entry = panel/index.html`，页签 A 需求 / B 任务 / C 缺陷。需求页签的「以评论贴回 Gitee」把评估、拆分、排期写回原需求；任务页签的「按 playbook 开工（New Worktree）」把七段 playbook 带进新 worktree 会话；缺陷页签的「开会话修复」先弹确认框再在新 worktree 开会话，「发送给测试（贴回缺陷）」把复现步骤写回缺陷。面板经服务路由 `GET /workflow/items`、`POST /workflow/comment` 读写 Gitee，需要在 `Settings → Integrations → Gitee` 的「Workflow panel Gitee access token」填个人令牌；未填或在宿主外独立打开时显示示例数据。面板只是辅助视图，不替代本流程与 `AGENTS.md` 的门禁（例如缺陷修复前的聊天确认、任务报告先贴回再实现）。
- **宿主的 Source Board（Issues and PRs）**：在 Tracker 列表按类型浏览需求/任务/缺陷，对选中项执行 `New session in worktree…`（打开 `New worktree` 对话框）、`Attach to session`、改状态等操作。

流程、评论模板、分支与 PR 约定都以项目根目录的 `AGENTS.md` 为准。不用这两个入口时，用 composer 的「Link {provider} Issue」引用选择器或命令模板同样能走完流程。

## 评论与回写

- **子任务创建（可选，需最小 `issues` 写权限令牌）**：拆分后可在 Workflow 面板点「自动建子任务（parent_id）」，在原需求下逐个创建子任务（`parent_id` 关联父级）并把创建结果拼进评论贴回；企业工作项没有创建接口，子任务只作为评论清单。也可只用「以评论贴回 Gitee」把拆分作为评论清单贴回原需求。与真实 Gitee 的创建行为未验证。
- **会话自动评论**：打开 Session comments 后，新会话首次发送时登记一个工作项并评论「开始」，完成/失败沿用同一工作项。一个会话当前只记录一个工作项（通常是最后关联项）；同一会话关联多个工作项时，其余工作项要手动补评论。
- **状态回写**：合并后在 Source Board 的状态菜单改为「已完成」，并在每个工作项评论合并链接。Gitee 是否按 PR 里的 `closes <编号>` 自动关单**未验证**，不依赖它。
- **手动回帖入口**：Workflow 面板只能把需求评估/拆分/排期和缺陷复现步骤贴回对应工作项；任务七段报告、会话总结、合并结果等在 Gitee Issues 网页评论区或由代理写回。Source Board 可查看工作项、状态与关联，评论编辑以 Gitee 网页为准，不要假设宿主内一定有通用评论输入框。

## 已知限制（v1）

1. 不能从 OpenChamber 创建 Gitee Issue/子任务（tracker 扩展未提供创建接口）。
2. 会话状态自动评论一个会话只覆盖一个工作项；多工作项需手动补齐。
3. Gitee 的 `closes` 自动关单未验证；以状态回写兜底。
4. 自动评论要求公网可达的会话 origin，本地/内网不发送。
5. `issue_type` 可能是带后缀的标签：交付的 fake forge 用「需求（问题或诉求）」。`AGENTS.md` 已约定按前缀匹配；线上自定义类型与权限仍需按实际字段调整，fake forge 只证明流程与字段映射。
6. 扩展的构建、安装包与 fake forge 细节见仓库根 README 及各扩展说明，不在本目录重复。
7. 主理人与子 bot 的「运行时校验模型/MCP」靠会话中读取 `~/.config/opencode/opencode.json` 与 agent 列表完成，属于约定而非宿主强制；未配置 `.ocgi/team.yaml` 的项目不启用团队，只用原三条流程。

## 事实依据（OpenChamber 2.8.2）

写出这些名字前已对照源码，便于后续升级时复核：

| 约定 | 依据 |
| --- | --- |
| `New Worktree` 可从工作项发起，并把工作项附到新会话 | `packages/ui/src/components/session/NewWorktreeDialog.tsx` |
| 从工作项生成分支 `issue-<编号>-<随机词>` | `packages/ui/src/lib/trackers/presentation.ts`、`NewWorktreeDialog.tsx` |
| 会话开始/完成/失败评论、公网 origin 限制、每会话一个 identifier | `packages/ui/src/lib/trackers/sessionStatus.ts`、`packages/web/server/lib/trackers/extension-tracker.ts` |
| 项目级命令目录 `.opencode/commands/<name>.md` | `packages/web/server/lib/opencode/DOCUMENTATION.md` |
| `$ARGUMENTS` 在命令模板中被替换为输入 | `packages/web/server/lib/opencode/external-plugin-bridge.ts:310` |
| composer 的「Link {provider} Issue」引用选择器 | `packages/ui/src/components/chat/composer/input/useComposerReferenceActions.ts:216-226` |
| `@` 只打开 repository 引用选择器，不选 tracker 工作项 | `packages/ui/src/components/chat/composer/input/useComposerReferencePicker.ts:39` |
| Source Board（Issues and PRs）的 Tracker 列表、`New session in worktree…`、`Attach to session` | `packages/ui/src/components/sourceBoard/SourceBoardActions.tsx`、`packages/ui/src/lib/i18n/messages/source-board.i18n.ts:141,143` |
| Workflow 面板由 `panel.entry` 发布；服务路由 `/workflow/items`、`/workflow/comment`；`startSession` 建 worktree 会话 | `gitee-tracker/package.json`、`gitee-tracker/panel/main.ts`、`packages/sdk/src/manifest.ts:617` |
| gitee-scm 能力清单；无 CI（`ci: null` / `checks: null`） | `gitee-scm/package.json`、`gitee-scm/service/main.ts:496,545,649` |
| `issue_type` 可带后缀（fake forge 为「需求（问题或诉求）」） | `gitee-tracker/test/fake-gitee.ts:137` |
| tracker 能力（`stateUpdate`、`children`、`sessionComments` 等） | `gitee-tracker/package.json` 与 `packages/sdk/DOCUMENTATION.md` |

## 自检

本目录是纯文档，无需构建。改动后至少检查：

```bash
test -f workflow/AGENTS.md && test -f workflow/README.md
ls workflow/commands/gitee-{requirement,task,bug,review,test,deploy}.md
grep -n "issue_type\|New Worktree\|closes \|Session comments\|parent_id\|本次降级\|\.ocgi/team\.yaml\|team/orchestrator" workflow/AGENTS.md
```

三处内容要同步修改：本 README 的「已知限制」、`AGENTS.md` 的流程、扩展实际能力。
