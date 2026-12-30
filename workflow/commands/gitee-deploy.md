---
description: 按 .ocgi/deploy.yaml 执行部署与校验
---
读取仓库根目录的 `AGENTS.md`（第 2 节第 7 段「部署自动化」、第 4 节、第 7 节 DoD）与 `.ocgi/deploy.yaml`（环境、步骤、gate、verify、rollback、secrets）。
工作项：$ARGUMENTS（未提供编号或链接时，先用会话关联的 Gitee 工作项；仍没有就问用户）
环境：未指定时先问用户选哪个（`deploy.yaml` 的 environments 键，如 dev-240 / k8s-prod）。

由 `team/deployer` 承办（缺员兜底：`wizard` 生成人工向导逐步执行，跑完提醒用户把本次步骤沉淀成 deployer bot；输出首行标注 `本次降级：缺 deployer → wizard`）。

规则：
1. **只执行 `deploy.yaml` 中列出的命令**，不即兴发明构建或发布命令；环境变量取该环境的 `env`。
2. 标记 `gate: true` 的步骤执行前，必须先在聊天里说明将执行的命令与影响范围并得到用户明确确认。
3. `secrets` 只以 `ocgi-secret:<名称>` 引用，实际值由 OpenChamber secret 注入，不写入文件、日志或评论。
4. 每步结束后按 `verify` 校验；失败时按 `rollback` 说明处置，不要反复盲目重试。
5. **回写**：把环境、执行步骤、校验结果、未验证项与回滚信息贴回工作项评论，并附在 PR 描述中。没有执行的步骤写「未执行」并说明原因。
6. 有分支改动未合并/未评审时先提醒用户，不擅自部署未评审的代码。
