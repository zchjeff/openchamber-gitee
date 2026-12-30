// Workflow panel design-alignment regression test: locks the approved
// design (v5) tab copy, requirement/task/bug structure and demo examples.

import path from 'node:path';
import { describe, expect, test } from 'bun:test';

const root = path.resolve(import.meta.dir, '..');
const panelDir = path.join(root, 'panel');

describe('workflow panel design alignment', () => {
  test('tab copy includes the full labels and subtitles', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const label of ['需求', '评估→拆分→排期', '任务', '分析 playbook', '缺陷', '处置流']) {
      expect(source).toContain(label);
    }
    expect(source).toContain("meta.label + '：' + meta.subtitle");
  });

  test('requirement page uses side-by-side cards, kv rows and dated gantt', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const text of [
      '评估结论 · ', '对照仓库现有代码', '影响范围', '可复用', '风险', '依赖',
      '回写：评论贴回 Gitee', '以评论贴回 Gitee', '自动建子任务（parent_id）',
      'create-children', '/workflow/children', '已创建',
      'req-grid', 'formatMonthDay', '项任务 · 总人日',
    ]) {
      expect(source).toContain(text);
    }
    expect(source).not.toContain('需最小令牌 · 规划中');
    const html = await Bun.file(path.join(panelDir, 'index.html')).text();
    expect(html).toContain('.req-grid');
  });

  test('task page uses issue title and the fixed seven playbook sections', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const text of [
      "item.number + ' · ' + item.title", '分析产物 · 固定七段结构',
      "title: '架构'", "title: 'API 设计'", "title: '前后端划分'", "title: '实现要点'",
      "title: '集成'", "title: '测试'", "title: '部署自动化'",
      '按 playbook 开工（New Worktree）',
      // playbook prompt starts with the orchestrator instruction for .ocgi teams
      '你是主理人 team/orchestrator',
      '.ocgi/team.yaml',
      '本次降级：缺 <role> → <fallback>',
    ]) {
      expect(source).toContain(text);
    }
  });

  test('bug page shows reproducible/non-reproducible cards and confirmation prompt', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const text of [
      "item.number + ' · 可复现'", "item.number + ' · 不可复现'",
      '确认后才会开修复会话 · 分支', '开会话修复', '稍后',
      '复现步骤示例', '发送给测试（贴回缺陷）',
    ]) {
      expect(source).toContain(text);
    }
  });

  test('demo mode matches the approved examples', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const text of [
      'IL82FB', '订单导出：支持异步任务与失败重试',
      '新增 export/ 模块 · 改 repository 3 文件', '已有 quartz 调度器与重试队列',
      '中 — 导出事务边界与幂等', '无外部依赖',
      'ICK440', '表结构设计与迁移', 'ICK441', '调度与失败重试逻辑',
      'ICK442', '导出 API 与权限校验', 'ICK443', '前端导出中心页面', 'ICK444', '部署与监控埋点',
      '2026-12-20', '2026-12-31',
      'ExportController→ExportService', 'export_task 表', '复用调度器',
      'POST /api/orders/export', 'GET /api/exports/{id}', 'export:read',
      'pending→running→succeeded/failed', '指数退避×3', '10次/分/用户',
      'export_duration/export_fail', '失败率>2% 告警',
      'ICK455', '导出 CSV 金额列千分位丢失', 'export/csv/Formatter.java#formatAmount',
      '金额格式化未走千分位模板', '1 文件 1 处 + 回归用例 2 条', 'fix/ick455-csv-format',
      'IL9D2K', '大表导出超时后任务偶发卡在进行中',
      '测试环境 · 订单 > 50万行 · 并发导出 ≥ 3', 'export_task.state', 'retry 计数', '调度日志',
      '工作流面板 · 评论回写通过本地服务的 Gitee 适配器完成',
      'IL7A0K', '导出中心原型评审', '表结构设计与迁移',
    ]) {
      expect(source).toContain(text);
    }
    expect(source).not.toContain('优化移动端登录流程');
    expect(source).not.toContain('支付回调偶发重复入账');
  });

  test('panel defaults to active items with a hidden-count toggle and state-marked options', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    for (const text of [
      "showClosed: { requirement: false, task: false, bug: false }",
      '显示已完成/已关闭 (', 'data-action="toggle-closed"',
      "state.showClosed[tab] ? 'all' : 'active'",
      'scope',
      'stateLabelOf', '进行中', '待办', '已完成', '已拒绝',
      'selectAfterLoad', 'hiddenCount',
    ]) {
      expect(source).toContain(text);
    }
    const html = await Bun.file(path.join(panelDir, 'index.html')).text();
    expect(html).toContain('.toggle');
  });

  test('issue bar and hidden toggle stay rendered while loading or when active items are empty', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    expect(source).toContain('item: WorkflowItem | null');
    expect(source).toContain('if (!item) return issueBar;');
    expect(source).toContain('const issueBar = renderIssueBar(tab, data, item);');
    expect(source).toContain('body = issueBar + \'<div class="loading">');
    expect(source).toContain('body = issueBar + \'<div class="empty">');
    expect(source).toContain('勾选上方「显示已完成/已关闭 (');
    expect(source).toContain('暂无待办/进行中事项');
  });
});
