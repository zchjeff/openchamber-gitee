import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';

type TabKey = 'requirement' | 'task' | 'bug';
type Tone = 'info' | 'success' | 'warn' | 'error';
type Feedback = { tone: Tone; title: string; text: string };
type IssueState = { id?: string; name?: string; category?: string | null } | null;

type WorkflowItem = {
  id: string;
  number: string;
  title: string;
  description: string;
  url: string;
  state: IssueState;
  priority?: string;
  labels?: { id: string; name: string; color?: string | null }[];
  assignee?: { name?: string | null } | null;
  issueType: string;
  category: TabKey;
  containerId: string;
  containerKey: string;
  containerName: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  dueAt?: string | null;
};

type TabData = {
  loading: boolean;
  loaded: boolean;
  items: WorkflowItem[];
  configured: boolean;
  usingDemo: boolean;
  hiddenCount: number;
  message?: string;
  hint?: string;
  error?: string;
  feedback?: Feedback | null;
};

type ModalState = { item: WorkflowItem; branch: string; prompt: string; planText: string } | null;

type SetupRepo = { fullName: string; private: boolean; htmlUrl?: string; description?: string };

type SetupInfo = {
  loaded: boolean;
  configured: boolean;
  source: 'wizard' | 'settings' | 'none';
  login?: string;
  name?: string;
  instance: string;
  repos: string[];
  autoRepos: boolean;
};

type WizardState = {
  open: boolean;
  editing: boolean;
  step: 'token' | 'repos';
  token: string;
  changeToken: boolean;
  busy: boolean;
  loadingRepos: boolean;
  error: string;
  login: string;
  repos: SetupRepo[];
  selected: string[];
  search: string;
};

const SETUP_HINT =
  '在面板里点「配置」粘贴 Gitee 私人令牌（需要 issues、notes、projects、user_info 权限）；也可在 Settings → Integrations → Gitee 的 “Workflow panel Gitee access token” 填入个人访问令牌，保存后刷新本面板。';

const STEPS: Record<TabKey, string[]> = {
  requirement: ['需求评估', '任务拆分', '排期', '就绪，开工'],
  task: ['读取', '逐项分析', '产出 playbook', 'New Worktree 开工'],
  bug: ['定位', '可复现判定', '确认 / 复现步骤', '修复或移交测试'],
};

const TAB_META: Record<TabKey, { key: string; label: string; subtitle: string; activeStep: number; doneStep: number }> = {
  requirement: { key: 'A', label: '需求', subtitle: '评估→拆分→排期', activeStep: 2, doneStep: 1 },
  task: { key: 'B', label: '任务', subtitle: '分析 playbook', activeStep: 2, doneStep: 1 },
  bug: { key: 'C', label: '缺陷', subtitle: '处置流', activeStep: 2, doneStep: 1 },
};

const DEMO_ITEMS: Record<TabKey, WorkflowItem[]> = {
  requirement: [{
    id: 'IL82FB', number: 'IL82FB', title: '订单导出：支持异步任务与失败重试', issueType: '需求（问题或诉求）', category: 'requirement',
    description: '订单列表导出在大数据量下容易超时；希望改为异步导出任务，支持失败重试，并在导出中心查看进度与结果。',
    url: 'https://gitee.com/octo/tea/issues/IL82FB', state: { id: 'open', name: '待办的', category: 'todo' },
    priority: 'high', labels: [{ id: '1', name: 'enhancement', color: 'var(--oc-primary)' }], assignee: { name: 'Mona Gitee' },
    containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
    createdAt: '2026-12-18T10:00:00+08:00', updatedAt: '2026-12-19T09:30:00+08:00', dueAt: '2026-12-31T00:00:00+08:00',
  }, {
    id: 'IL7A0K', number: 'IL7A0K', title: '订单导出：导出中心原型评审', issueType: '需求（问题或诉求）', category: 'requirement',
    description: '完成导出中心页面原型与交互评审，作为异步导出需求的背景材料。',
    url: 'https://gitee.com/octo/tea/issues/IL7A0K', state: { id: 'closed', name: '已完成', category: 'done' },
    priority: 'medium', labels: [{ id: '1', name: 'enhancement', color: 'var(--oc-primary)' }], assignee: { name: 'Mona Gitee' },
    containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
    createdAt: '2026-12-10T10:00:00+08:00', updatedAt: '2026-12-16T09:30:00+08:00', dueAt: '2026-12-16T00:00:00+08:00',
  }],
  task: [{
    id: 'ICK442', number: 'ICK442', title: '导出 API 与权限校验', issueType: '任务', category: 'task',
    description: '实现订单导出 API：POST /api/orders/export 幂等提交、GET /api/exports/{id} 查询进度，以及 export:read 权限点校验。',
    url: 'https://gitee.com/octo/tea/issues/ICK442', state: { id: 'progressing', name: '进行中', category: 'in-progress' },
    priority: 'high', labels: [{ id: '2', name: 'backend', color: 'var(--oc-info)' }], assignee: { name: 'Octo Kettle' },
    containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
    createdAt: '2026-12-19T14:00:00+08:00', updatedAt: '2026-12-20T11:00:00+08:00', dueAt: '2026-12-25T00:00:00+08:00',
  }, {
    id: 'ICK440', number: 'ICK440', title: '表结构设计与迁移', issueType: '任务', category: 'task',
    description: '设计 export_task 表结构并编写迁移脚本，已随首版导出模块合入。',
    url: 'https://gitee.com/octo/tea/issues/ICK440', state: { id: 'closed', name: '已完成', category: 'done' },
    priority: 'medium', labels: [{ id: '2', name: 'backend', color: 'var(--oc-info)' }], assignee: { name: 'Octo Kettle' },
    containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
    createdAt: '2026-12-18T14:00:00+08:00', updatedAt: '2026-12-20T11:00:00+08:00', dueAt: '2026-12-20T00:00:00+08:00',
  }],
  bug: [
    {
      id: 'ICK455', number: 'ICK455', title: '导出 CSV 金额列千分位丢失', issueType: '缺陷', category: 'bug',
      description: '导出的订单 CSV 中金额列未按千分位格式化，例如 1234.50 应显示为 1,234.50。',
      url: 'https://gitee.com/octo/tea/issues/ICK455', state: { id: 'open', name: '待办的', category: 'todo' },
      priority: 'high', labels: [{ id: '1', name: 'bug', color: 'var(--oc-error)' }], assignee: { name: 'Mona Gitee' },
      containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
      createdAt: '2026-12-19T09:00:00+08:00', updatedAt: '2026-12-21T16:20:00+08:00', dueAt: '2026-12-27T00:00:00+08:00',
    },
    {
      id: 'IL9D2K', number: 'IL9D2K', title: '大表导出超时后任务偶发卡在进行中', issueType: '缺陷', category: 'bug',
      description: '大表导出触发网关 60s 超时后，导出中心任务偶发一直停留在「进行中」，重试计数也不再增加。',
      url: 'https://gitee.com/octo/tea/issues/IL9D2K', state: { id: 'open', name: '待办的', category: 'todo' },
      priority: 'urgent', labels: [{ id: '1', name: 'bug', color: 'var(--oc-error)' }], assignee: { name: 'Octo Kettle' },
      containerId: 'repo:octo/tea', containerKey: 'octo/tea', containerName: 'Tea Board',
      createdAt: '2026-12-20T09:00:00+08:00', updatedAt: '2026-12-21T17:10:00+08:00', dueAt: '2026-12-28T00:00:00+08:00',
    },
  ],
};

const initialTab = (): TabData => ({
  loading: false, loaded: false, items: [], configured: false, usingDemo: false, hiddenCount: 0, feedback: null,
});

const initialSetup = (): SetupInfo => ({
  loaded: false,
  configured: false,
  source: 'none',
  instance: '',
  repos: [],
  autoRepos: true,
});

const initialWizard = (): WizardState => ({
  open: false,
  editing: false,
  step: 'token',
  token: '',
  changeToken: false,
  busy: false,
  loadingRepos: false,
  error: '',
  login: '',
  repos: [],
  selected: [],
  search: '',
});

const state = {
  booted: false,
  hasHost: false,
  active: 'requirement' as TabKey,
  data: { requirement: initialTab(), task: initialTab(), bug: initialTab() } as Record<TabKey, TabData>,
  selected: { requirement: 0, task: 0, bug: 0 } as Record<TabKey, number>,
  showClosed: { requirement: false, task: false, bug: false } as Record<TabKey, boolean>,
  detailsOpen: new Set<string>(),
  modal: null as ModalState,
  setup: initialSetup(),
  wizard: initialWizard(),
  setupSkipped: false,
};

const host = connectHost();
const root = document.querySelector('#root');
if (!root) throw new Error('Missing #root');

const esc = (value: unknown): string =>
  String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const multiline = (value: string): string => esc(value).replace(/\n/g, '<br>');

const toast = (kind: 'info' | 'success' | 'error', message: string): void => {
  if (!state.hasHost) return;
  try {
    void host.toast({ kind, message }).catch(() => undefined);
  } catch {
    // The host toast is a convenience; inline feedback still shows the result.
  }
};

const copyText = async (text: string): Promise<boolean> => {
  if (state.hasHost) {
    try {
      await host.writeClipboard(text);
      return true;
    } catch {
      // Fall through to the browser clipboard in standalone previews.
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const slugOf = (item: WorkflowItem, fallback: string): string => {
  const ascii = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return ascii || fallback;
};

const selectedItem = (tab: TabKey): WorkflowItem | null => {
  const tabData = state.data[tab];
  return tabData.items[state.selected[tab]] ?? tabData.items[0] ?? null;
};

const setFeedback = (tab: TabKey, feedback: Feedback | null): void => {
  state.data[tab] = { ...state.data[tab], feedback };
  render();
};

const stateCategoryOf = (item: WorkflowItem): string => item.state?.category ?? '';
const isHiddenItem = (item: WorkflowItem): boolean => {
  const category = stateCategoryOf(item);
  return category === 'done' || category === 'canceled';
};
const stateRankOf = (item: WorkflowItem): number => {
  const category = stateCategoryOf(item);
  if (category === 'in-progress') return 0;
  if (category === 'todo') return 1;
  if (category === 'done') return 2;
  if (category === 'canceled') return 3;
  return 4;
};
const stateLabelOf = (item: WorkflowItem): string => {
  const category = stateCategoryOf(item);
  if (category === 'in-progress') return '进行中';
  if (category === 'todo') return '待办';
  if (category === 'done') return '已完成';
  if (category === 'canceled') return '已拒绝';
  return item.state?.name ?? '未知';
};
const sortWorkflowItems = (items: WorkflowItem[]): WorkflowItem[] =>
  items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => stateRankOf(left.item) - stateRankOf(right.item) || left.index - right.index)
    .map((entry) => entry.item);
const scopeOf = (tab: TabKey): 'active' | 'all' => (state.showClosed[tab] ? 'all' : 'active');
const selectAfterLoad = (tab: TabKey, items: WorkflowItem[], previous: WorkflowItem | null): void => {
  if (!previous) {
    state.selected[tab] = 0;
    return;
  }
  const index = items.findIndex((item) => item.number === previous.number && item.containerId === previous.containerId);
  state.selected[tab] = index >= 0 ? index : 0;
};

// ---------------------------------------------------------------------------
// Workflow content derived from the selected Gitee issue.

type ReqTask = { code: string; title: string; days: number };

const pad2 = (value: number): string => String(value).padStart(2, '0');
const parseIsoDate = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};
const isoDate = (date: Date): string => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const addDays = (date: Date, days: number): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const formatMonthDay = (date: Date): string => `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const requirementPlan = (item: WorkflowItem) => {
  const demo = item.number === 'IL82FB' || item.title.includes('订单导出');
  const tasks: ReqTask[] = demo
    ? [
        { code: 'ICK440', title: '表结构设计与迁移', days: 1 },
        { code: 'ICK441', title: '调度与失败重试逻辑', days: 1.5 },
        { code: 'ICK442', title: '导出 API 与权限校验', days: 1 },
        { code: 'ICK443', title: '前端导出中心页面', days: 1 },
        { code: 'ICK444', title: '部署与监控埋点', days: 0.5 },
      ]
    : [
        { code: 'T-01', title: '范围确认与方案设计（' + item.title + '）', days: 1.5 },
        { code: 'T-02', title: '核心实现与接口联调', days: 3 },
        { code: 'T-03', title: '测试、文档与验收', days: 1.5 },
      ];
  const total = tasks.reduce((sum, task) => sum + task.days, 0);
  let cursor = 0;
  const scheduled = tasks.map((task) => {
    const start = cursor;
    cursor += task.days;
    return { ...task, start };
  });
  const today = parseIsoDate(isoDate(new Date()));
  const startDate = demo ? '2026-12-20' : isoDate(today);
  const endDate = demo ? '2026-12-31' : isoDate(addDays(today, Math.max(1, Math.ceil(total))));
  return {
    assessment: {
      scope: demo ? '新增 export/ 模块 · 改 repository 3 文件' : item.title + ' 涉及的前端交互、接口契约与回归用例。',
      reuse: demo ? '已有 quartz 调度器与重试队列' : '复用现有 Gitee 适配器、工作流步骤条与评论回写链路。',
      risk: demo ? '中 — 导出事务边界与幂等' : '需求边界不清导致返工；Gitee API 限流与令牌权限不足。',
      dependencies: demo ? '无外部依赖' : 'Gitee 令牌（issues / notes）、设计与验收人确认。',
    },
    tasks,
    scheduled,
    total,
    startDate,
    endDate,
  };
};

const planComment = (item: WorkflowItem): string => {
  const plan = requirementPlan(item);
  const lines = [
    '【评估与拆分】' + item.title + '（' + item.number + '）',
    '',
    '一、评估结论',
    '影响范围：' + plan.assessment.scope,
    '可复用：' + plan.assessment.reuse,
    '风险：' + plan.assessment.risk,
    '依赖：' + plan.assessment.dependencies,
    '',
    '二、任务拆分',
    ...plan.tasks.map((task) => '- ' + task.code + ' ' + task.title + '（' + task.days + ' 人日）'),
    '',
    '三、排期建议',
    ...plan.scheduled.map((task) => '- ' + task.code + '：第 ' + (task.start + 1) + '–' + (task.start + task.days) + ' 天，' + task.days + ' 人日'),
    '总人日：' + plan.total + ' 人日',
  ];
  return lines.join('\n');
};

const playbookSections = (item: WorkflowItem): { title: string; bullets: string[] }[] => {
  const demo = item.number === 'ICK442' || item.title.includes('导出 API 与权限校验');
  if (demo) {
    return [
      { title: '架构', bullets: ['ExportController→ExportService', 'export_task 表', '复用调度器'] },
      { title: 'API 设计', bullets: ['POST /api/orders/export（幂等键）', 'GET /api/exports/{id}', '权限点 export:read'] },
      { title: '前后端划分', bullets: ['轮询导出任务状态', '导出中心页'] },
      { title: '实现要点', bullets: ['状态机：pending→running→succeeded/failed', '失败重试：指数退避×3'] },
      { title: '集成', bullets: ['权限中间件', '限流 10次/分/用户', '签名 URL'] },
      { title: '测试', bullets: ['单测：状态机/重试', '50万行集成测试', '3 并发幂等'] },
      { title: '部署自动化', bullets: ['迁移入发布步骤', '监控 export_duration/export_fail', '失败率>2% 告警'] },
    ];
  }
  return [
    {
      title: '架构',
      bullets: [
        '目标：' + item.title + '。先确认改动边界与现有模块的归属，避免跨层修改。',
        '保持 Gitee 适配器与 UI 层解耦：服务端统一做数据映射，面板只负责状态与展示。',
        '新增逻辑放在独立函数中，保持现有 tracker provider 契约不变。',
      ],
    },
    {
      title: 'API 设计',
      bullets: [
        '读取：GET /workflow/items?type=… 返回当前类型的 Gitee 事项与容器信息。',
        '写入：POST /workflow/comment { containerId, number, body } 复用 Gitee 评论接口，失败时返回可读错误。',
        '所有请求沿用 Authorization: Bearer 服务令牌；Gitee 令牌仅保存在服务端设置。',
      ],
    },
    {
      title: '前后端划分',
      bullets: [
        '服务端：Gitee 请求、类型归一化、错误转换（401/限流/网络超时）。',
        '面板：三页签状态机、步骤条、折叠 playbook、确认弹窗与回写反馈。',
        '独立预览：无宿主或无令牌时展示示例数据与配置提示，不发起外网请求。',
      ],
    },
    {
      title: '实现要点',
      bullets: [
        '先读现有实现与测试，再按最小改动补齐功能；不要破坏已有 tracker 路由。',
        '对 issue 的 title/body/number 做稳定派生，重复打开结果一致。',
        '所有按钮提供禁用/加载/成功/失败反馈，错误信息避免泄露令牌。',
      ],
    },
    {
      title: '集成',
      bullets: [
        '确认 manifest 的 service、panel.entry、integration.settings 字段一致。',
        '验证 serviceRequest 代理路径只允许 /，不携带 scheme 或跨域地址。',
        '重新打包 dist/gitee-tracker，确认 panel/index.html 与 panel/main.js 都在包内。',
      ],
    },
    {
      title: '测试',
      bullets: [
        '为 /workflow/items 覆盖三种类型、无令牌提示、令牌拒绝与空结果。',
        '为 /workflow/comment 覆盖仓库事项、企业事项、空评论与未找到事项。',
        '运行 bun test 与 manifest 解析测试，确认原有 34 个测试仍通过。',
      ],
    },
    {
      title: '部署自动化',
      bullets: [
        'bun run build 同时构建 service/main.js 与 panel/main.js。',
        'bun run package 输出 dist/gitee-tracker/；发布前校验 package.json 可被 2.8.2 解析。',
        '在 Settings → Integrations 配置令牌与仓库/企业范围，先做一次只读列表冒烟。',
      ],
    },
  ];
};

const playbookPrompt = (item: WorkflowItem, branch: string): string => {
  const sections = playbookSections(item);
  return [
    '你是主理人 team/orchestrator（不是则先说明并提示切换 agent）。开工先读仓库 AGENTS.md；若存在 .ocgi/team.yaml 则做 roster 校验，按 flows 分派子 bot，缺员按兜底策略执行并在首行标注「本次降级：缺 <role> → <fallback>」。',
    '',
    '请按下面的 playbook 实现并验证 Gitee 事项 ' + item.number + '：' + item.title,
    '事项链接：' + item.url,
    '建议分支：' + branch,
    '',
    ...sections.flatMap((section) => ['## ' + section.title, ...section.bullets.map((b) => '- ' + b), '']),
  ].join('\n');
};

const bugDisposition = (item: WorkflowItem) => {
  const csvBug = item.number === 'ICK455' || item.title.includes('千分位');
  const hangBug = item.number === 'IL9D2K' || item.title.includes('大表导出超时');
  const slug = slugOf(item, 'bug');
  const branch = csvBug ? 'fix/ick455-csv-format' : 'fix/' + item.number.toLowerCase() + '-' + slug;
  const location = csvBug
    ? 'export/csv/Formatter.java#formatAmount'
    : hangBug
      ? '导出任务调度与超时状态更新路径'
      : '根据「' + item.title + '」定位到相关请求处理与数据写入路径';
  const rootCause = csvBug
    ? '金额格式化未走千分位模板'
    : hangBug
      ? '待确认：网关超时后任务状态更新与重试登记存在竞态'
      : '待确认：先对照日志时间线检查重复请求、并发写入与缺失的幂等键校验。';
  const scope = csvBug
    ? '1 文件 1 处 + 回归用例 2 条'
    : hangBug
      ? '待确认：先限定在导出任务状态更新链路与对应测试'
      : '先限定在单条处理链路与对应测试，不扩散到其他模块。';
  const repro = csvBug
    ? {
        preconditions: '测试环境 · 存在金额 ≥ 1000 的订单',
        steps: ['打开导出中心并发起订单 CSV 导出', '下载导出文件并查看金额列', '对照原始订单金额格式'],
        expected: '金额列按千分位格式化（如 1,234.50）',
        actual: '金额列千分位丢失（如 1234.50）',
        watch: ['Formatter.java#formatAmount', '导出文件金额列', '回归用例 2 条'],
      }
    : hangBug
      ? {
          preconditions: '测试环境 · 订单 > 50万行 · 并发导出 ≥ 3',
          steps: ['后台同时发起 3 个大表导出', '其中 1 个达到网关超时（60s）', '观察导出中心任务状态与调度日志', '记录 export_task.state 与 retry 计数'],
          expected: '超时任务标记 failed，可重试',
          actual: '偶发一直停留在「进行中」',
          watch: ['export_task.state', 'retry 计数', '调度日志'],
        }
      : {
          preconditions: '使用与报告一致的环境与版本；准备可重复的请求或操作数据。',
          steps: ['按「' + item.title + '」描述执行前置操作。', '在关键入口处连续执行两次或模拟异常中断。', '观察接口响应、日志与持久化结果。'],
          expected: '系统保持幂等，只产生一次正确结果并返回预期响应。',
          actual: '待补充：记录与预期不一致的响应、日志或数据快照。',
          watch: ['请求参数与时间线', '服务端错误日志', '数据库/队列中的实际写入'],
        };
  const prompt = [
    '修复 Gitee 缺陷 ' + item.number + '：' + item.title,
    '事项链接：' + item.url,
    '建议分支：' + branch,
    '',
    '定位：' + location,
    '根因：' + rootCause,
    '改动范围：' + scope,
    '',
    '要求：先写一个能复现问题的测试，再做最小修复；运行相关测试并给出验证记录。',
  ].join('\n');
  return { location, rootCause, scope, branch, repro, prompt };
};

const bugComment = (item: WorkflowItem): string => {
  const bug = bugDisposition(item);
  return [
    '【发送给测试】' + item.number + ' ' + item.title,
    '',
    '前置条件：' + bug.repro.preconditions,
    '步骤：',
    ...bug.repro.steps.map((step, index) => (index + 1) + '. ' + step),
    '预期：' + bug.repro.expected,
    '实际：' + bug.repro.actual,
    '观察点：' + bug.repro.watch.join('；'),
    '',
    '说明：若按上述步骤无法稳定复现，请补充环境、版本与日志时间点。',
  ].join('\n');
};

// ---------------------------------------------------------------------------
// Service wiring.

const demoData = (tab: TabKey, message: string, hint: string, scope: 'active' | 'all'): TabData => {
  const all = sortWorkflowItems(DEMO_ITEMS[tab].map((item) => ({ ...item })));
  const hidden = all.filter(isHiddenItem);
  return {
    loading: false,
    loaded: true,
    configured: false,
    usingDemo: true,
    items: scope === 'all' ? all : all.filter((item) => !isHiddenItem(item)),
    hiddenCount: hidden.length,
    message,
    hint,
    error: undefined,
    feedback: null,
  };
};

const loadTab = async (tab: TabKey, force = false): Promise<void> => {
  const current = state.data[tab];
  if (current.loaded && !force) return;
  const previous = selectedItem(tab);
  const scope = scopeOf(tab);
  if (!state.hasHost) {
    state.data[tab] = demoData(tab, '独立预览 · 当前显示示例工作流。', '在 OpenChamber 中打开本面板并配置 Gitee 访问令牌后，会读取真实的 Gitee 事项并支持评论回写。', scope);
    selectAfterLoad(tab, state.data[tab].items, previous);
    render();
    return;
  }
  state.data[tab] = { ...current, loading: true, error: undefined, feedback: null };
  render();
  try {
    const response = await host.serviceRequest({ method: 'GET', path: '/workflow/items', query: { type: tab, scope } });
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(response.body || '{}') as Record<string, unknown>; } catch { body = {}; }
    if (response.status >= 400 || body.ok === false) {
      const message = String(body.message ?? '读取 Gitee 事项失败（HTTP ' + response.status + '）。');
      state.data[tab] = {
        ...demoData(tab, '读取失败，下面显示示例工作流。', SETUP_HINT, scope),
        error: message,
      };
    } else if (body.configured === false) {
      state.data[tab] = demoData(
        tab,
        String(body.message ?? '尚未配置 Gitee 访问令牌，下面显示示例工作流。'),
        String(body.hint ?? SETUP_HINT),
        scope,
      );
    } else {
      const items = sortWorkflowItems(Array.isArray(body.items) ? body.items as WorkflowItem[] : []);
      const hiddenCount = typeof body.hiddenCount === 'number'
        ? body.hiddenCount
        : items.filter(isHiddenItem).length;
      state.data[tab] = {
        loading: false,
        loaded: true,
        configured: true,
        usingDemo: false,
        items,
        hiddenCount,
        message: typeof body.message === 'string' ? body.message : undefined,
        hint: undefined,
        error: undefined,
        feedback: null,
      };
    }
  } catch (error) {
    state.data[tab] = {
      ...demoData(tab, '无法连接本地服务，下面显示示例工作流。', SETUP_HINT, scope),
      error: error instanceof Error ? error.message : String(error),
    };
  }
  selectAfterLoad(tab, state.data[tab].items, previous);
  render();
};

const parseServiceBody = (raw: string): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
};

const setupReposOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

const loadSetup = async (): Promise<void> => {
  if (!state.hasHost) {
    state.setup = { ...initialSetup(), loaded: true };
    render();
    return;
  }
  try {
    const response = await host.serviceRequest({ method: 'GET', path: '/workflow/setup' });
    const body = parseServiceBody(response.body);
    if (response.status < 400 && body.ok !== false) {
      const source = body.source === 'wizard' ? 'wizard' : body.source === 'settings' ? 'settings' : 'none';
      const repos = setupReposOf(body.repos);
      state.setup = {
        loaded: true,
        configured: body.configured === true,
        source,
        login: typeof body.login === 'string' && body.login ? body.login : undefined,
        name: typeof body.name === 'string' && body.name ? body.name : undefined,
        instance: typeof body.instance === 'string' ? body.instance : '',
        repos,
        autoRepos: typeof body.autoRepos === 'boolean' ? body.autoRepos : repos.length === 0,
      };
    } else {
      state.setup = { ...initialSetup(), loaded: true };
    }
  } catch {
    state.setup = { ...initialSetup(), loaded: true };
  }
  if (!state.setup.configured && !state.setupSkipped && !state.wizard.open) {
    state.wizard = { ...initialWizard(), open: true };
  }
  render();
};

const refreshWizardRepos = async (): Promise<void> => {
  if (!state.hasHost) return;
  try {
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/setup/verify',
      body: JSON.stringify({}),
    });
    const body = parseServiceBody(response.body);
    if (response.status < 400 && body.ok !== false) {
      const repos = Array.isArray(body.repos) ? body.repos as SetupRepo[] : [];
      state.wizard = {
        ...state.wizard,
        loadingRepos: false,
        error: '',
        login: typeof body.login === 'string' && body.login ? body.login : state.wizard.login,
        repos: repos.filter((repo) => typeof repo?.fullName === 'string'),
      };
    } else {
      const message = typeof body.message === 'string' && body.message
        ? body.message
        : '读取仓库失败（HTTP ' + response.status + '）。';
      state.wizard = { ...state.wizard, loadingRepos: false, error: message };
    }
  } catch (error) {
    state.wizard = {
      ...state.wizard,
      loadingRepos: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  render();
};

const openWizard = (): void => {
  if (!state.hasHost) return;
  if (state.setup.configured) {
    const selected = [...state.setup.repos];
    const fallbackRepos = state.setup.repos.map((fullName) => ({ fullName, private: false }));
    if (state.setup.source === 'wizard') {
      state.wizard = {
        ...initialWizard(),
        open: true,
        editing: true,
        step: 'repos',
        loadingRepos: true,
        login: state.setup.login ?? '',
        repos: fallbackRepos,
        selected,
      };
      render();
      void refreshWizardRepos();
    } else {
      state.wizard = {
        ...initialWizard(),
        open: true,
        editing: true,
        step: 'token',
        changeToken: true,
        login: state.setup.login ?? '',
        repos: fallbackRepos,
        selected,
      };
      render();
    }
    return;
  }
  state.setupSkipped = false;
  state.wizard = { ...initialWizard(), open: true, editing: false, step: 'token' };
  render();
};

const skipWizard = (): void => {
  state.setupSkipped = true;
  state.wizard = initialWizard();
  render();
};

const verifyWizard = async (): Promise<void> => {
  if (state.wizard.busy) return;
  const token = state.wizard.token.trim();
  const tokenRequired = !state.wizard.editing || state.wizard.changeToken || state.setup.source !== 'wizard';
  if (tokenRequired && !token) {
    state.wizard = { ...state.wizard, error: '请输入 Gitee 私人令牌。' };
    render();
    return;
  }
  state.wizard = { ...state.wizard, busy: true, error: '' };
  render();
  try {
    const payload: Record<string, unknown> = {};
    if (token) payload.token = token;
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/setup/verify',
      body: JSON.stringify(payload),
    });
    const body = parseServiceBody(response.body);
    if (response.status >= 400 || body.ok === false) {
      const message = typeof body.message === 'string' && body.message
        ? body.message
        : '令牌验证失败（HTTP ' + response.status + '）。';
      state.wizard = { ...state.wizard, busy: false, error: message };
      render();
      toast('error', message);
      return;
    }
    const repos = (Array.isArray(body.repos) ? body.repos as SetupRepo[] : [])
      .filter((repo) => typeof repo?.fullName === 'string');
    const valid = new Set(repos.map((repo) => repo.fullName.toLowerCase()));
    const selected = state.wizard.selected.filter((name) => valid.has(name.toLowerCase()));
    state.wizard = {
      ...state.wizard,
      busy: false,
      error: '',
      step: 'repos',
      login: typeof body.login === 'string' && body.login ? body.login : state.wizard.login,
      repos,
      selected,
    };
    render();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    state.wizard = { ...state.wizard, busy: false, error: message };
    render();
    toast('error', message);
  }
};

const resetTabs = (): void => {
  const keys: TabKey[] = ['requirement', 'task', 'bug'];
  for (const key of keys) {
    state.data[key] = { ...initialTab(), feedback: state.data[key].feedback ?? null };
    state.selected[key] = 0;
  }
};

const reloadTabsAfterSetupChange = async (): Promise<void> => {
  resetTabs();
  render();
  await loadTab(state.active, true);
};

const saveWizard = async (): Promise<void> => {
  if (state.wizard.busy) return;
  const wizard = state.wizard;
  const token = wizard.token.trim();
  const payload: Record<string, unknown> = { repos: [...wizard.selected] };
  if (token && (!wizard.editing || wizard.changeToken || state.setup.source !== 'wizard')) {
    payload.token = token;
  }
  state.wizard = { ...wizard, busy: true, error: '' };
  render();
  try {
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/setup/save',
      body: JSON.stringify(payload),
    });
    const body = parseServiceBody(response.body);
    if (response.status >= 400 || body.ok === false) {
      const message = typeof body.message === 'string' && body.message
        ? body.message
        : '保存配置失败（HTTP ' + response.status + '）。';
      state.wizard = { ...state.wizard, busy: false, error: message };
      render();
      toast('error', message);
      return;
    }
    const saved = setupReposOf(body.repos);
    const login = typeof body.login === 'string' && body.login ? body.login : wizard.login;
    state.setup = {
      loaded: true,
      configured: true,
      source: 'wizard',
      login: login || state.setup.login,
      name: state.setup.name,
      instance: typeof body.instance === 'string' ? body.instance : state.setup.instance,
      repos: saved,
      autoRepos: saved.length === 0,
    };
    state.wizard = initialWizard();
    state.setupSkipped = false;
    toast('success', 'Gitee 配置已保存');
    await reloadTabsAfterSetupChange();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    state.wizard = { ...state.wizard, busy: false, error: message };
    render();
    toast('error', message);
  }
};

const clearWizardConfig = async (): Promise<void> => {
  if (state.wizard.busy) return;
  state.wizard = { ...state.wizard, busy: true, error: '' };
  render();
  try {
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/setup/clear',
      body: JSON.stringify({}),
    });
    const body = parseServiceBody(response.body);
    if (response.status >= 400 || body.ok === false) {
      const message = typeof body.message === 'string' && body.message
        ? body.message
        : '断开向导配置失败（HTTP ' + response.status + '）。';
      state.wizard = { ...state.wizard, busy: false, error: message };
      render();
      toast('error', message);
      return;
    }
    const repos = setupReposOf(body.repos);
    state.wizard = initialWizard();
    state.setup = {
      loaded: true,
      configured: body.configured === true,
      source: body.source === 'settings' ? 'settings' : 'none',
      instance: typeof body.instance === 'string' ? body.instance : '',
      repos,
      autoRepos: repos.length === 0,
    };
    state.setupSkipped = false;
    toast('info', '已断开向导配置');
    await loadSetup();
    await reloadTabsAfterSetupChange();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    state.wizard = { ...state.wizard, busy: false, error: message };
    render();
    toast('error', message);
  }
};

const toggleWizardRepo = (fullName: string, checked: boolean): void => {
  const key = fullName.toLowerCase();
  const current = state.wizard.selected;
  if (checked) {
    if (!current.some((name) => name.toLowerCase() === key)) {
      state.wizard = { ...state.wizard, selected: [...current, fullName] };
    }
  } else {
    state.wizard = { ...state.wizard, selected: current.filter((name) => name.toLowerCase() !== key) };
  }
};

type ChildCreateResult = { number?: string; title?: string; url?: string };
type ChildCreateFailure = { title?: string; message?: string };

const createChildren = async (tab: TabKey, item: WorkflowItem): Promise<void> => {
  const plan = requirementPlan(item);
  const children = plan.tasks.map((task) => ({
    title: task.title,
    body: '由需求 ' + item.number + '「' + item.title + '」自动创建的子任务 ' + task.code + '，预估 ' + task.days + ' 人日。',
  }));
  if (!state.hasHost) {
    setFeedback(tab, { tone: 'warn', title: '独立预览：将创建 ' + children.length + ' 个子任务', text: children.map((c) => '- ' + c.title).join('\n') });
    toast('info', '独立预览：子任务清单已生成，打开 OpenChamber 后可创建。');
    return;
  }
  try {
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/children',
      body: JSON.stringify({ containerId: item.containerId, number: item.number, children }),
    });
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(response.body || '{}') as Record<string, unknown>; } catch { body = {}; }
    if (response.status >= 400 || body.ok === false) {
      const code = typeof body.code === 'string' ? body.code : '';
      const notConfigured = code === 'NOT_CONFIGURED';
      const message = typeof body.message === 'string' ? body.message : 'HTTP ' + response.status;
      const hint = typeof body.hint === 'string' ? body.hint : SETUP_HINT;
      setFeedback(tab, {
        tone: code === 'CREATE_UNSUPPORTED' ? 'error' : 'warn',
        title: notConfigured ? '尚未配置 Gitee 访问令牌' : '创建子任务失败',
        text: message + (notConfigured || code === 'AUTH' ? '\n' + hint : ''),
      });
      toast('error', message);
      return;
    }
    const created = Array.isArray(body.created) ? (body.created as ChildCreateResult[]) : [];
    const failed = Array.isArray(body.failed) ? (body.failed as ChildCreateFailure[]) : [];
    const lines = created.map((task) => '- ' + String(task.title ?? '') + '：' + String(task.number ?? '?') + (task.url ? ' ' + task.url : ''));
    const text = planComment(item) +
      '\n\n## 已创建子任务（parent_id → ' + item.number + '）\n' +
      (lines.length ? lines.join('\n') : '（无）') +
      (failed.length ? '\n\n未创建：' + failed.map((f) => String(f.title ?? '') + '（' + String(f.message ?? '') + '）').join('；') : '');
    await postComment(tab, text, '已创建 ' + created.length + ' 个子任务并贴回 Gitee');
  } catch (error) {
    setFeedback(tab, { tone: 'error', title: '创建子任务失败', text: error instanceof Error ? error.message : String(error) });
    toast('error', '创建子任务失败');
  }
};

const postComment = async (tab: TabKey, text: string, successTitle: string): Promise<void> => {
  const item = selectedItem(tab);
  if (!item) return;
  if (!state.hasHost) {
    setFeedback(tab, {
      tone: 'warn',
      title: '独立预览：评论文本已生成',
      text: '未连接 Gitee。把下面的内容复制到事项评论即可：\n' + text,
    });
    toast('info', '独立预览：评论文本已生成，打开 OpenChamber 后可贴回 Gitee。');
    return;
  }
  try {
    const response = await host.serviceRequest({
      method: 'POST',
      path: '/workflow/comment',
      body: JSON.stringify({ containerId: item.containerId, number: item.number, body: text }),
    });
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(response.body || '{}') as Record<string, unknown>; } catch { body = {}; }
    if (response.status >= 400 || body.ok === false) {
      const notConfigured = body.code === 'NOT_CONFIGURED';
      const message = String(body.message ?? 'HTTP ' + response.status);
      const hint = typeof body.hint === 'string' ? body.hint : SETUP_HINT;
      setFeedback(tab, {
        tone: 'warn',
        title: notConfigured ? '尚未配置 Gitee 访问令牌' : '评论贴回失败',
        text: message + (notConfigured || body.code === 'AUTH' ? '\n' + hint : ''),
      });
      toast('error', message);
      return;
    }
    const comment = body.comment as { id?: string } | undefined;
    setFeedback(tab, {
      tone: 'success',
      title: successTitle,
      text: '评论 #' + (comment?.id ?? '?') + ' 已贴到 ' + item.number + '（' + item.containerKey + '）。',
    });
    toast('success', successTitle + '：' + item.number);
  } catch (error) {
    setFeedback(tab, {
      tone: 'error',
      title: '评论贴回失败',
      text: error instanceof Error ? error.message : String(error),
    });
    toast('error', '评论贴回失败');
  }
};

const startSessionWithItem = async (tab: TabKey, item: WorkflowItem, branch: string, prompt: string, successTitle: string): Promise<void> => {
  if (!state.hasHost) {
    setFeedback(tab, {
      tone: 'warn',
      title: '独立预览：已生成会话提示词',
      text: '建议分支：' + branch + '\n确认会话提示词：\n' + prompt,
    });
    toast('info', '独立预览：已生成分支名与会话提示词。');
    return;
  }
  try {
    const result = await host.startSession({
      providerId: 'gitee-tracker',
      id: item.number,
      title: '[' + item.number + '] ' + item.title,
      url: item.url,
      author: item.assignee?.name ?? undefined,
      text: prompt,
      worktree: { kind: 'new', name: branch },
      navigation: 'open',
    });
    if (result.sessionId === null) {
      setFeedback(tab, { tone: 'error', title: '创建会话失败', text: '未能创建 worktree 或会话，请检查当前项目与 Git 状态。' });
      toast('error', '创建会话失败');
      return;
    }
    setFeedback(tab, {
      tone: 'success',
      title: successTitle,
      text: '已创建新 worktree 并开始会话（' + branch + '）。' + ((result as { sent?: string }).sent === 'sent' ? '提示词已发送。' : '会话已就绪。'),
    });
    toast('success', successTitle);
  } catch (error) {
    setFeedback(tab, {
      tone: 'error',
      title: '创建会话失败',
      text: error instanceof Error ? error.message : String(error),
    });
    toast('error', '创建会话失败');
  }
};

// ---------------------------------------------------------------------------
// Rendering.

const wizardVisibleRepos = (): SetupRepo[] => {
  const query = state.wizard.search.trim().toLowerCase();
  return state.wizard.repos
    .filter((repo) => !query || repo.fullName.toLowerCase().includes(query) || (repo.description ?? '').toLowerCase().includes(query))
    .slice(0, 100);
};

const wizardTokenField = (): string =>
  '<div class="field"><label for="wizard-token">Gitee 私人令牌</label>' +
  '<input id="wizard-token" class="input" type="password" data-field="wizard-token" autocomplete="off" spellcheck="false" placeholder="scopes: issues, notes, projects, user_info" value="' + esc(state.wizard.token) + '"></div>';

const renderWizard = (): string => {
  if (!state.hasHost || !state.wizard.open) return '';
  const wizard = state.wizard;
  const editing = wizard.editing;
  const tokenVisible = !editing || editing && (wizard.changeToken || state.setup.source !== 'wizard');
  let inner = '<div class="card-head"><div><h2>连接 Gitee</h2>' +
    '<div class="hint">令牌只保存在本扩展数据目录（workflow-config.json），无需进设置页。</div></div>' +
    '<span class="chip gold">' + (editing ? '修改配置' : '配置向导') + '</span></div>';
  if (wizard.error) {
    inner += '<div class="banner error wizard-error"><span class="icon">!</span><div><strong>连接 Gitee 失败</strong><div class="small">' + esc(wizard.error) + '</div></div></div>';
  }
  if (wizard.step === 'token') {
    if (editing && state.setup.source !== 'wizard') {
      inner += '<div class="wizard-connected">当前使用 Settings → Integrations → Gitee 卡片的令牌；输入私人令牌以保存为向导配置。</div>';
    } else if (editing && wizard.login) {
      inner += '<div class="wizard-connected">当前已连接 <strong>' + esc(wizard.login) + '</strong>。</div>';
    }
    if (tokenVisible) inner += wizardTokenField();
    inner += '<div class="actions">' +
      '<button class="btn primary" data-action="wizard-verify"' + (wizard.busy ? ' disabled' : '') + '>' +
      (wizard.busy ? '正在验证…' : '连接并读取仓库') + '</button>' +
      (editing
        ? '<button class="btn ghost" data-action="wizard-cancel"' + (wizard.busy ? ' disabled' : '') + '>取消</button>'
        : '<button class="btn ghost" data-action="wizard-skip">暂时跳过</button>') +
      (editing && state.setup.source === 'wizard'
        ? '<button class="btn coral" data-action="wizard-clear"' + (wizard.busy ? ' disabled' : '') + '>断开向导配置</button>'
        : '') +
      '</div>';
    if (!editing) {
      inner += '<div class="hint wizard-foot">令牌仅保存在扩展数据目录，不会展示在任何接口响应或日志中；暂时跳过可继续看示例数据。</div>';
    }
    return '<section class="card wizard" aria-label="Gitee 配置向导">' + inner + '</section>';
  }

  const login = wizard.login || state.setup.login || 'Gitee';
  const shown = wizardVisibleRepos();
  const selectedKeys = new Set(wizard.selected.map((name) => name.toLowerCase()));
  const selectedCount = wizard.selected.length;
  inner += '<div class="wizard-connected">已连接 <strong>' + esc(login) + '</strong>' + (editing ? ' · 可调整关注的仓库' : ' · 勾选要关注的仓库') + '</div>';
  if (editing && wizard.changeToken) {
    inner += wizardTokenField() + '<div class="hint">留空保存则继续使用当前令牌；填写后保存会先验证新令牌。</div>';
  }
  if (editing) {
    inner += '<div class="actions wizard-switch"><button class="btn ghost" data-action="wizard-change-token">更换令牌</button></div>';
  }
  inner += '<div class="wizard-toolbar">' +
    '<input id="wizard-search" class="input" type="search" data-field="wizard-search" placeholder="搜索仓库…" value="' + esc(wizard.search) + '">' +
    '<button class="btn ghost" data-action="wizard-select-all"' + (wizard.loadingRepos || shown.length === 0 ? ' disabled' : '') + '>全选</button>' +
    '<button class="btn ghost" data-action="wizard-clear-selection"' + (selectedCount === 0 ? ' disabled' : '') + '>清空</button>' +
    '<span class="chip' + (selectedCount > 0 ? ' gold' : '') + '">已选 ' + selectedCount + ' 个仓库</span>' +
    '</div>';
  if (wizard.loadingRepos) {
    inner += '<div class="loading wizard-loading"><span class="spinner"></span>正在读取仓库…</div>';
  } else if (shown.length === 0) {
    inner += '<div class="hint wizard-empty">' +
      (wizard.repos.length === 0 ? '没有读取到仓库；可返回更换令牌，或保存后自动使用账号下前 20 个仓库。' : '没有匹配的仓库。') +
      '</div>';
  } else {
    inner += '<div class="repo-list">' + shown.map((repo) => {
      const checked = selectedKeys.has(repo.fullName.toLowerCase());
      const description = repo.description ? String(repo.description) : '';
      return '<label class="repo-item">' +
        '<input type="checkbox" class="repo-check" data-repo="' + esc(repo.fullName) + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="repo-main">' +
        '<span class="repo-name">' + esc(repo.fullName) + '</span>' +
        '<span class="chip ' + (repo.private ? 'coral' : '') + '">' + (repo.private ? '私有' : '公开') + '</span>' +
        (description ? '<span class="repo-desc" title="' + esc(description) + '">' + esc(description) + '</span>' : '') +
        '</span></label>';
    }).join('') + '</div>';
    if (wizard.repos.length > shown.length && shown.length === 100) {
      inner += '<div class="hint wizard-foot">仅显示前 100 个仓库，请用搜索缩小范围。</div>';
    }
  }
  if (selectedCount === 0) {
    inner += '<div class="banner warn wizard-note"><span class="icon">◇</span><div><div class="small">不选 = 自动使用账号下前 20 个仓库</div></div></div>';
  } else {
    inner += '<div class="hint wizard-foot">已选 ' + selectedCount + ' 个仓库（最多保存 20 个；不选 = 自动使用账号下前 20 个仓库）。</div>';
  }
  inner += '<div class="actions">' +
    '<button class="btn primary" data-action="wizard-save"' + (wizard.busy ? ' disabled' : '') + '>' +
    (wizard.busy ? '正在保存…' : '保存并开始') + '</button>' +
    (editing ? '' : '<button class="btn ghost" data-action="wizard-back"' + (wizard.busy ? ' disabled' : '') + '>返回修改令牌</button>') +
    (editing ? '<button class="btn ghost" data-action="wizard-cancel"' + (wizard.busy ? ' disabled' : '') + '>取消</button>'
      : '<button class="btn ghost" data-action="wizard-skip">暂时跳过</button>') +
    (editing ? '<button class="btn coral" data-action="wizard-clear"' + (wizard.busy ? ' disabled' : '') + '>断开向导配置</button>' : '') +
    '</div>';
  return '<section class="card wizard" aria-label="Gitee 配置向导">' + inner + '</section>';
};

const renderTopbar = (): string => {
  const tab = state.active;
  const data = state.data[tab];
  let badge: string;
  if (!state.hasHost) {
    badge = '<span class="pill demo">示例模式 · 独立预览</span>';
  } else if (state.setup.loaded) {
    if (state.setup.configured) {
      const login = state.setup.login || 'Gitee';
      const detail = state.setup.autoRepos ? '自动' : state.setup.repos.length + ' 个仓库';
      badge = '<span class="pill live">已连接 ' + esc(login) + ' · ' + esc(detail) + '</span>';
    } else {
      badge = '<span class="pill demo">示例模式 · 待配置令牌</span>';
    }
  } else {
    badge = data.configured
      ? '<span class="pill live">● 已连接 Gitee</span>'
      : '<span class="pill demo">示例模式 · 待配置令牌</span>';
  }
  const setupButton = state.hasHost
    ? '<button class="btn ghost" data-action="open-setup" title="配置 Gitee 令牌与关注仓库">配置</button>'
    : '';
  return '<div class="topbar">' +
    '<div class="brand"><div class="brand-mark">流</div><div><h1>工作流</h1><div class="subtitle">Gitee 事项 · 评估 / 拆分 / playbook / 缺陷处置</div></div></div>' +
    '<div class="top-actions">' + badge + setupButton +
    '<button class="btn ghost" data-action="refresh" title="重新读取当前页签的 Gitee 事项">↻ 刷新</button>' +
    '</div></div>';
};

const renderTabs = (): string => {
  const keys: TabKey[] = ['requirement', 'task', 'bug'];
  return '<nav class="tabs" role="tablist" aria-label="工作流页签">' + keys.map((key) => {
    const meta = TAB_META[key];
    const active = state.active === key;
    const count = state.data[key].loaded && !state.data[key].usingDemo && state.data[key].items.length > 0
      ? ' <span class="chip">' + state.data[key].items.length + '</span>'
      : '';
    return '<button class="tab' + (active ? ' active' : '') + '" role="tab" aria-selected="' + active + '" data-action="tab" data-tab="' + key + '">' +
      '<span class="key">' + meta.key + '</span><span>' + esc(meta.label + '：' + meta.subtitle) + '</span>' + count + '</button>';
  }).join('') + '</nav>';
};

const renderSteps = (tab: TabKey): string => {
  const meta = TAB_META[tab];
  const circled = ['①', '②', '③', '④'];
  return '<div class="steps" aria-label="步骤条">' + STEPS[tab].map((label, index) => {
    const cls = index === meta.activeStep ? ' active' : index <= meta.doneStep ? ' done' : '';
    return '<div class="step' + cls + '"><span class="num">' + circled[index] + '</span><span>' + esc(label) + '</span></div>';
  }).join('') + '</div>';
};

const renderBanners = (tab: TabKey, data: TabData): string => {
  const parts: string[] = [];
  if (data.error) {
    parts.push('<div class="banner error"><span class="icon">!</span><div><strong>读取 Gitee 失败</strong><div class="small">' + esc(data.error) + '</div></div></div>');
  }
  if (data.usingDemo && data.message) {
    parts.push('<div class="banner warn"><span class="icon">◈</span><div><strong>' + esc(data.message) + '</strong>' +
      (data.hint ? '<div class="small">' + esc(data.hint) + '</div>' : '') + '</div></div>');
  } else if (data.configured && data.items.length === 0 && data.message) {
    parts.push('<div class="banner"><span class="icon">i</span><div><strong>没有可显示的事项</strong><div class="small">' + esc(data.message) + '</div></div></div>');
  }
  if (data.feedback) {
    const fb = data.feedback;
    parts.push('<div class="banner ' + fb.tone + '"><span class="icon">' + (fb.tone === 'success' ? '✓' : fb.tone === 'error' ? '!' : '◇') + '</span><div><strong>' + esc(fb.title) + '</strong><div class="small">' + multiline(fb.text) + '</div></div></div>');
  }
  return parts.join('');
};

const renderIssueBar = (tab: TabKey, data: TabData, item: WorkflowItem | null): string => {
  const showClosed = state.showClosed[tab];
  const options = data.items.length > 0
    ? data.items.map((candidate, index) =>
      '<option value="' + index + '"' + (index === state.selected[tab] ? ' selected' : '') + '>' +
      esc(stateLabelOf(candidate) + ' · ' + candidate.number + ' ' + candidate.title + '（' + candidate.containerKey + '）') + '</option>').join('')
    : '<option value="0" selected>' + esc(showClosed ? '暂无事项' : '暂无待办/进行中事项') + '</option>';
  const toggle = '<label class="toggle"><input type="checkbox" data-action="toggle-closed" data-tab="' + tab + '"' + (showClosed ? ' checked' : '') + '>' +
    '<span>' + esc('显示已完成/已关闭 (' + data.hiddenCount + ')') + '</span></label>';
  const issueBar = '<div class="issue-bar"><label for="issue-select">当前事项</label>' +
    '<select id="issue-select" class="issue-select" data-action="select-issue">' + options + '</select>' +
    toggle +
    '</div>';
  if (!item) return issueBar;
  const chips: string[] = [];
  if (item.issueType) chips.push('<span class="chip gold">' + esc(item.issueType) + '</span>');
  if (item.state?.name) chips.push('<span class="chip ' + (item.state.category === 'done' ? 'green' : item.state.category === 'in-progress' ? 'blue' : '') + '">' + esc(stateLabelOf(item)) + '</span>');
  if (item.priority && item.priority !== 'none') chips.push('<span class="chip">优先级 ' + esc(item.priority) + '</span>');
  if (item.assignee?.name) chips.push('<span class="chip">负责人 ' + esc(item.assignee.name) + '</span>');
  if (item.dueAt) chips.push('<span class="chip">截止 ' + esc(String(item.dueAt).slice(0, 10)) + '</span>');
  for (const label of (item.labels ?? []).slice(0, 4)) chips.push('<span class="chip">#' + esc(label.name) + '</span>');
  if (data.usingDemo) chips.push('<span class="chip coral">示例</span>');
  return issueBar +
    '<div class="issue-meta"><h2 class="issue-title">' + esc(item.title) + '</h2>' +
    '<a class="issue-link" href="' + esc(item.url) + '" target="_blank" rel="noreferrer">' + esc(item.number) + ' ↗</a>' + chips.join('') + '</div>';
};

const renderRequirement = (tab: TabKey, item: WorkflowItem): string => {
  const plan = requirementPlan(item);
  const startDate = parseIsoDate(plan.startDate);
  const endDate = parseIsoDate(plan.endDate);
  const spanMs = Math.max(1, endDate.getTime() - startDate.getTime());
  const ticks = Array.from({ length: 4 }, (_, index) => {
    const at = index === 3 ? endDate : new Date(startDate.getTime() + spanMs * (index / 3));
    const left = (index / 3) * 100;
    return '<span style="left:' + left.toFixed(2) + '%">' + formatMonthDay(at) + '</span>';
  }).join('');
  const ganttRows = plan.scheduled.map((task, index) => {
    const left = (task.start / plan.total) * 100;
    const width = (task.days / plan.total) * 100;
    return '<div class="gantt-row"><div class="gantt-label" title="' + esc(task.code + ' ' + task.title) + '">' + esc(task.code + ' ' + task.title) + '</div>' +
      '<div class="gantt-track"><div class="gantt-bar g' + ((index % 3) + 1) + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%"><span>' + task.days + 'd</span></div></div></div>';
  }).join('');
  const conclusion = [
    ['影响范围', plan.assessment.scope],
    ['可复用', plan.assessment.reuse],
    ['风险', plan.assessment.risk],
    ['依赖', plan.assessment.dependencies],
  ] as const;
  return '<div class="req-grid">' +
    '<section class="card" aria-label="评估结论">' +
    '<div class="card-head"><div><h2>' + esc('评估结论 · ' + item.number) + '</h2><div class="hint">对照仓库现有代码</div></div><span class="chip gold">① 需求评估</span></div>' +
    '<dl class="kv-list req-kv">' + conclusion.map(([label, value]) =>
      '<dt>' + label + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl>' +
    '</section>' +
    '<section class="card" aria-label="任务拆分">' +
    '<div class="card-head"><div><h2>任务拆分</h2><div class="hint">按可独立交付的粒度拆分，估算单位为人日</div></div><span class="chip blue">回写：评论贴回 Gitee</span></div>' +
    plan.tasks.map((task) => '<div class="task-row"><span class="task-code">' + esc(task.code) + '</span><span class="task-title">' + esc(task.title) + '</span><span class="task-days">' + task.days + ' 人日</span></div>').join('') +
    '<div class="actions">' +
    '<button class="btn primary" data-action="comment-req">以评论贴回 Gitee</button>' +
    '<button class="btn ghost" data-action="create-children" title="用最小 issues 写权限令牌在 Gitee 建子任务（parent_id 关联）并贴回结果">自动建子任务（parent_id）</button>' +
    '</div></section>' +
    '</div>' +
    '<section class="card" aria-label="排期建议">' +
    '<div class="card-head"><div><h2>排期建议</h2><div class="hint">顺序排期，甘特条长度代表人日 · ' + formatMonthDay(startDate) + ' → ' + formatMonthDay(endDate) + '</div></div><span class="chip green">③ 排期</span></div>' +
    '<div class="gantt" role="img" aria-label="排期甘特图，总人日 ' + plan.total + '">' +
    '<div class="axis">' + ticks + '</div>' + ganttRows +
    '<div class="gantt-total"><span>共 ' + plan.tasks.length + ' 项任务 · 总人日 <strong>' + plan.total + '</strong> 人日</span></div></div>' +
    '</section>';
};

const renderTask = (tab: TabKey, item: WorkflowItem): string => {
  const branch = 'feat/' + item.number.toLowerCase() + '-' + slugOf(item, 'task');
  const sections = playbookSections(item);
  const prompt = playbookPrompt(item, branch);
  return '<div class="card" aria-label="任务分析说明">' +
    '<div class="card-head"><div><h2>' + esc(item.number + ' · ' + item.title) + '</h2><div class="hint">分析产物 · 固定七段结构</div></div>' +
    '<span class="chip blue">建议分支 <span class="branch">' + esc(branch) + '</span></span></div>' +
    '</div>' +
    sections.map((section, index) => {
      const key = 'task:' + section.title;
      const open = state.detailsOpen.has(key) || (index === 0 && !state.detailsOpen.has('task:closed-all'));
      return '<details class="section" data-section="' + esc(key) + '"' + (open ? ' open' : '') + '>' +
        '<summary><span class="chev">▶</span><span class="idx">' + String(index + 1).padStart(2, '0') + '</span><span>' + esc(section.title) + '</span></summary>' +
        '<div class="section-body"><ul>' + section.bullets.map((bullet) => '<li>' + esc(bullet) + '</li>').join('') + '</ul></div></details>';
    }).join('') +
    '<div class="playbook-foot"><span>将创建新 worktree（' + esc(branch) + '），并把 playbook 提示词带入新会话。</span>' +
    '<button class="btn primary" data-action="task-start">按 playbook 开工（New Worktree）</button></div>' +
    '<div class="repro-box" style="display:none" data-prompt-store="task">' + esc(prompt) + '</div>';
};

const renderBug = (tab: TabKey, item: WorkflowItem): string => {
  const bug = bugDisposition(item);
  const stepRows = bug.repro.steps.map((step, index) => '<dt>步骤 ' + (index + 1) + '</dt><dd>' + esc(step) + '</dd>').join('');
  return '<div class="grid-2">' +
    '<section class="card" aria-label="可复现卡">' +
    '<div class="card-head"><div><h2>' + esc(item.number + ' · 可复现') + '</h2><div class="hint">能稳定复现时的定位、根因与修复入口</div></div><span class="chip coral">可复现</span></div>' +
    '<dl class="kv-list"><dt>定位</dt><dd>' + esc(bug.location) + '</dd><dt>根因</dt><dd>' + esc(bug.rootCause) + '</dd><dt>改动范围</dt><dd>' + esc(bug.scope) + '</dd></dl>' +
    '<div class="confirm-box">确认后才会开修复会话 · 分支 <span class="branch">' + esc(bug.branch) + '</span></div>' +
    '<div class="actions"><button class="btn primary" data-action="open-fix">开会话修复</button><button class="btn ghost" data-action="bug-later">稍后</button></div>' +
    '</section>' +
    '<section class="card" aria-label="不可复现卡">' +
    '<div class="card-head"><div><h2>' + esc(item.number + ' · 不可复现') + '</h2><div class="hint">暂时无法复现时，整理可操作的复现步骤交给测试</div></div><span class="chip gold">移交流程</span></div>' +
    '<div class="repro-box"><h3>复现步骤示例</h3>' +
    '<dl class="kv-list"><dt>前置条件</dt><dd>' + esc(bug.repro.preconditions) + '</dd>' +
    stepRows +
    '<dt>预期</dt><dd>' + esc(bug.repro.expected) + '</dd>' +
    '<dt>实际</dt><dd>' + esc(bug.repro.actual) + '</dd>' +
    '<dt>观察点</dt><dd>' + esc(bug.repro.watch.join('；')) + '</dd></dl></div>' +
    '<div class="actions"><button class="btn blue" data-action="comment-bug">发送给测试（贴回缺陷）</button></div>' +
    '</section></div>';
};

const renderModal = (): string => {
  const modal = state.modal;
  if (!modal) return '';
  return '<div class="modal-overlay" role="dialog" aria-modal="true" aria-label="确认修复会话" data-action="modal-overlay">' +
    '<div class="modal" data-stop="1">' +
    '<h2>确认开会话修复</h2>' +
    '<div class="hint">' + esc(modal.item.number + ' · ' + modal.item.title) + '；将在新 worktree 中开始修复会话。</div>' +
    '<div class="props"><span class="chip gold">建议分支 <span class="branch">' + esc(modal.branch) + '</span></span></div>' +
    '<h3 style="font-size:12px;margin:12px 0 0;color:var(--muted)">修复会话提示词</h3>' +
    '<pre>' + esc(modal.prompt) + '</pre>' +
    '<div class="modal-actions">' +
    '<button class="btn ghost" data-action="modal-cancel">取消</button>' +
    '<button class="btn ghost" data-action="modal-copy">复制提示词</button>' +
    '<button class="btn primary" data-action="modal-confirm">确认并开启修复会话</button>' +
    '</div></div></div>';
};

const render = (): void => {
  if (!state.booted) return;
  const tab = state.active;
  const data = state.data[tab];
  const item = selectedItem(tab);
  let body = '';
  const issueBar = renderIssueBar(tab, data, item);
  if (data.loading) {
    body = issueBar + '<div class="loading"><span class="spinner"></span>正在读取 Gitee 事项…</div>';
  } else if (!item) {
    const hiddenHint = data.hiddenCount > 0 && !state.showClosed[tab]
      ? '<br>勾选上方「显示已完成/已关闭 (' + data.hiddenCount + ')」可查看已完成/已关闭事项。'
      : '';
    body = issueBar + '<div class="empty">当前没有可显示的事项。<br>' + esc(data.message ?? '请检查 Gitee 令牌权限与仓库/企业设置。') + hiddenHint + '</div>';
  } else {
    if (tab === 'requirement') body = issueBar + renderRequirement(tab, item);
    else if (tab === 'task') body = issueBar + renderTask(tab, item);
    else body = issueBar + renderBug(tab, item);
  }
  root.innerHTML =
    renderTopbar() +
    renderTabs() +
    renderSteps(tab) +
    renderWizard() +
    renderBanners(tab, data) +
    body +
    '<div class="footer-note"><span>工作流面板 · 评论回写通过本地服务的 Gitee 适配器完成</span></div>' +
    renderModal();
  bindEvents();
};

const bindEvents = (): void => {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('[data-action]').forEach((element) => {
    const action = element.dataset.action;
    if (action === 'tab') {
      element.addEventListener('click', () => {
        const tab = element.dataset.tab as TabKey;
        if (!tab || state.active === tab) return;
        state.active = tab;
        render();
        void loadTab(tab);
      });
    } else if (action === 'refresh') {
      element.addEventListener('click', () => { void loadTab(state.active, true); });
    } else if (action === 'open-setup') {
      element.addEventListener('click', () => { openWizard(); });
    } else if (action === 'wizard-skip') {
      element.addEventListener('click', () => { skipWizard(); });
    } else if (action === 'wizard-cancel') {
      element.addEventListener('click', () => {
        state.wizard = initialWizard();
        render();
      });
    } else if (action === 'wizard-verify') {
      element.addEventListener('click', () => { void verifyWizard(); });
    } else if (action === 'wizard-save') {
      element.addEventListener('click', () => { void saveWizard(); });
    } else if (action === 'wizard-clear') {
      element.addEventListener('click', () => { void clearWizardConfig(); });
    } else if (action === 'wizard-back') {
      element.addEventListener('click', () => {
        state.wizard = { ...state.wizard, step: 'token', error: '' };
        render();
      });
    } else if (action === 'wizard-change-token') {
      element.addEventListener('click', () => {
        state.wizard = { ...state.wizard, changeToken: true, error: '' };
        render();
        root.querySelector<HTMLInputElement>('#wizard-token')?.focus();
      });
    } else if (action === 'wizard-select-all') {
      element.addEventListener('click', () => {
        const merged = [...state.wizard.selected];
        const seen = new Set(merged.map((name) => name.toLowerCase()));
        for (const repo of wizardVisibleRepos()) {
          const key = repo.fullName.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(repo.fullName);
        }
        state.wizard = { ...state.wizard, selected: merged };
        render();
      });
    } else if (action === 'wizard-clear-selection') {
      element.addEventListener('click', () => {
        state.wizard = { ...state.wizard, selected: [] };
        render();
      });
    } else if (action === 'toggle-closed') {
      element.addEventListener('change', () => {
        const tab = (element.dataset.tab as TabKey) || state.active;
        state.showClosed[tab] = (element as HTMLInputElement).checked;
        void loadTab(tab, true);
      });
    } else if (action === 'select-issue') {
      element.addEventListener('change', () => {
        const select = element as HTMLSelectElement;
        state.selected[state.active] = Number(select.value) || 0;
        render();
      });
    } else if (action === 'comment-req') {
      element.addEventListener('click', () => {
        const item = selectedItem('requirement');
        if (item) void postComment('requirement', planComment(item), '已以评论贴回 Gitee');
      });
    } else if (action === 'create-children') {
      element.addEventListener('click', () => {
        const item = selectedItem('requirement');
        if (item) void createChildren('requirement', item);
      });
    } else if (action === 'comment-bug') {
      element.addEventListener('click', () => {
        const item = selectedItem('bug');
        if (item) void postComment('bug', bugComment(item), '已发送给测试（贴回缺陷）');
      });
    } else if (action === 'task-start') {
      element.addEventListener('click', () => {
        const item = selectedItem('task');
        if (!item) return;
        const branch = 'feat/' + item.number.toLowerCase() + '-' + slugOf(item, 'task');
        void startSessionWithItem('task', item, branch, playbookPrompt(item, branch), '已按 playbook 开工');
      });
    } else if (action === 'open-fix') {
      element.addEventListener('click', () => {
        const item = selectedItem('bug');
        if (!item) return;
        const bug = bugDisposition(item);
        state.modal = { item, branch: bug.branch, prompt: bug.prompt, planText: bugComment(item) };
        render();
      });
    } else if (action === 'bug-later') {
      element.addEventListener('click', () => {
        setFeedback('bug', {
          tone: 'info',
          title: '已稍后处理',
          text: '可随时回到缺陷页，再确认是否开会话修复。',
        });
      });
    } else if (action === 'modal-cancel') {
      element.addEventListener('click', () => { state.modal = null; render(); });
    } else if (action === 'modal-overlay') {
      element.addEventListener('click', (event) => {
        if (event.target === element) { state.modal = null; render(); }
      });
    } else if (action === 'modal-copy') {
      element.addEventListener('click', () => {
        const modal = state.modal;
        if (!modal) return;
        void copyText(modal.prompt).then((ok) => toast(ok ? 'success' : 'error', ok ? '已复制修复会话提示词' : '复制失败，请手动选择文本'));
      });
    } else if (action === 'modal-confirm') {
      element.addEventListener('click', () => {
        const modal = state.modal;
        if (!modal) return;
        state.modal = null;
        render();
        void startSessionWithItem('bug', modal.item, modal.branch, modal.prompt, '已开启修复会话');
      });
    }
  });
  root.querySelectorAll<HTMLInputElement>('input[data-field="wizard-token"]').forEach((input) => {
    input.addEventListener('input', () => {
      state.wizard = { ...state.wizard, token: input.value };
    });
  });
  root.querySelectorAll<HTMLInputElement>('input[data-field="wizard-search"]').forEach((input) => {
    input.addEventListener('input', () => {
      state.wizard = { ...state.wizard, search: input.value };
      render();
      const next = root.querySelector<HTMLInputElement>('#wizard-search');
      if (next) {
        next.focus();
        next.setSelectionRange(next.value.length, next.value.length);
      }
    });
  });
  root.querySelectorAll<HTMLInputElement>('.repo-check').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const fullName = checkbox.dataset.repo;
      if (fullName) toggleWizardRepo(fullName, checkbox.checked);
      render();
    });
  });
  root.querySelectorAll<HTMLDetailsElement>('details[data-section]').forEach((details) => {
    details.addEventListener('toggle', () => {
      const key = details.dataset.section;
      if (!key) return;
      if (details.open) state.detailsOpen.add(key);
      else state.detailsOpen.delete(key);
    });
  });
};

const boot = (context: Parameters<typeof applyHostReady>[0] | null): void => {
  if (state.booted) return;
  if (context) {
    try { applyHostReady(context, document.documentElement); } catch { /* Dark fallback palette remains. */ }
  }
  state.hasHost = context !== null;
  state.booted = true;
  render();
  void loadSetup();
  void loadTab(state.active, true);
};

host.onReady((context) => {
  if (context.surface === 'background') return;
  boot(context);
});

if (window.parent === window) {
  boot(null);
} else {
  setTimeout(() => { if (!state.booted) boot(null); }, 400);
}
