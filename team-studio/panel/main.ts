// Bot Studio panel: the .ocgi team roster, the bot roster editor and the
// OpenCode resource catalog. Pure data logic lives in ./team.ts.
import { connectHost } from '@openchamber/sdk';
import { applyHostReady } from '@openchamber/sdk/ui';
import {
  CONSTRAINT_LABELS,
  KNOWN_CONSTRAINTS,
  agentSummary,
  catalogFromConfig,
  defaultTeamScaffold,
  parseAgentMarkdown,
  parseJsonc,
  parseYaml,
  permissionsFor,
  serializeAgentMarkdown,
  slotsFrom,
  teamToYaml,
  toTeamDoc,
  type AgentDoc,
  type BotSlot,
  type Permission,
  type TeamDoc,
  type YamlValue,
} from './team';

const root = document.getElementById('root') as HTMLElement;
const host = connectHost();

const TEAM_FILE = '.ocgi/team.yaml';
const CONFIG_DIR = '~/.config/opencode';
const LIVE_DIR = '.opencode/agents/team';

type TabKey = 'team' | 'editor' | 'catalog';
type Tone = 'info' | 'success' | 'error';
type EditPolicy = 'edit' | 'deny-edit' | 'edit-tests-only';
type SkillSource = 'global' | 'project';

type Feedback = { tone: Tone; title: string; text?: string };
type RuntimeFile = { exists: boolean; content: string | null };
type CatalogSkill = { name: string; source: SkillSource };
type CatalogMcp = { name: string; type: string };
type CatalogAgent = { name: string; source: 'global' | 'project'; mode: string; description: string };
type Catalog = { skills: CatalogSkill[]; mcps: CatalogMcp[]; agents: CatalogAgent[]; model: string; errors: string[] };

type EditorDraft = {
  id: string;
  title: string;
  mode: string;
  description: string;
  duty: string;
  skills: string[];
  mcps: string[];
  fallback: string;
  editPolicy: EditPolicy;
  shellAsk: boolean;
  allowOwnSkill: boolean;
  extraConstraints: string[];
  body: string;
  templateField: string;
  extraFrontmatter: Record<string, YamlValue>;
  existsLive: boolean;
  existsTemplate: boolean;
};

type State = {
  booted: boolean;
  hasHost: boolean;
  directory: string | null;
  loading: boolean;
  needProject: boolean;
  loadError: string | null;
  team: TeamDoc | null;
  teamError: string | null;
  live: Record<string, RuntimeFile>;
  templates: Record<string, RuntimeFile>;
  catalog: Catalog | null;
  tab: TabKey;
  selected: string;
  draft: EditorDraft | null;
  dirty: boolean;
  saving: boolean;
  feedback: Feedback | null;
};

const state: State = {
  booted: false,
  hasHost: false,
  directory: null,
  loading: false,
  needProject: false,
  loadError: null,
  team: null,
  teamError: null,
  live: {},
  templates: {},
  catalog: null,
  tab: 'team',
  selected: 'orchestrator',
  draft: null,
  dirty: false,
  saving: false,
  feedback: null,
};

const TABS: { key: TabKey; label: string; keyLabel: string }[] = [
  { key: 'team', label: '团队', keyLabel: 'A' },
  { key: 'editor', label: '编辑', keyLabel: 'B' },
  { key: 'catalog', label: '资源', keyLabel: 'C' },
];

const EDIT_POLICIES: { value: EditPolicy; label: string }[] = [
  { value: 'edit', label: '可改代码（不设 edit 限制）' },
  { value: 'deny-edit', label: 'deny-edit · 只读不改码（edit 全禁）' },
  { value: 'edit-tests-only', label: 'edit-tests-only · 仅改测试（test/**、docs/testing/**）' },
];

const FALLBACK_CANDIDATES = ['orchestrator', 'build', 'wizard', 'oracle+code-review', 'backend', 'frontend'];

const CONVENTION_LABELS: Record<string, string> = {
  branch: '分支',
  commit: '提交信息',
  worktree: '工作区',
  comment: '评论回写',
  output_language: '输出语言',
};

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);

const errorText = (err: unknown): string => {
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    const message = (err as { message?: unknown }).message;
    const text = typeof message === 'string' && message ? message : String(err);
    return typeof code === 'string' && code ? `${code} ${text}` : text;
  }
  return String(err);
};

const errorCode = (err: unknown): string => {
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
};

const unique = (list: string[]): string[] => {
  const out: string[] = [];
  for (const item of list) if (!out.includes(item)) out.push(item);
  return out;
};

// ---------------------------------------------------------------------------
// Host file access
// ---------------------------------------------------------------------------

const statKind = async (rel: string): Promise<{ kind: string; code?: string; message?: string }> => {
  try {
    const result = await host.stat(rel);
    return { kind: result.kind };
  } catch (err) {
    return { kind: 'error', code: errorCode(err), message: errorText(err) };
  }
};

const readText = async (rel: string): Promise<string | null> => {
  try {
    const result = await host.readFile(rel);
    return result.content;
  } catch {
    return null;
  }
};

const listDirSafe = async (rel: string): Promise<{ name: string; kind: string }[] | null> => {
  try {
    const result = await host.listDir(rel);
    return result.entries;
  } catch {
    return null;
  }
};

const loadCatalog = async (): Promise<Catalog> => {
  const errors: string[] = [];
  const skills: CatalogSkill[] = [];
  const mcps: CatalogMcp[] = [];
  const agents: CatalogAgent[] = [];
  let model = '';

  const cfgText = (await readText(`${CONFIG_DIR}/opencode.json`)) ?? (await readText(`${CONFIG_DIR}/opencode.jsonc`));
  if (cfgText === null) {
    errors.push(`未读到 ${CONFIG_DIR}/opencode.json（或 opencode.jsonc）`);
  } else {
    try {
      const parsed = catalogFromConfig(parseJsonc(cfgText));
      mcps.push(...parsed.mcps);
      model = parsed.model;
    } catch (err) {
      errors.push(`解析 opencode.json 失败：${errorText(err)}`);
    }
  }

  const globalSkills = await listDirSafe(`${CONFIG_DIR}/skills`);
  if (globalSkills === null) errors.push(`无法读取 ${CONFIG_DIR}/skills`);
  else for (const entry of globalSkills) if (entry.kind === 'directory') skills.push({ name: entry.name, source: 'global' });
  const projectSkills = await listDirSafe('.opencode/skills');
  if (projectSkills !== null) for (const entry of projectSkills) if (entry.kind === 'directory') skills.push({ name: entry.name, source: 'project' });

  const globalAgents = await listDirSafe(`${CONFIG_DIR}/agents`);
  if (globalAgents !== null) {
    for (const entry of globalAgents) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
      const text = await readText(`${CONFIG_DIR}/agents/${entry.name}`);
      const summary = agentSummary(text);
      agents.push({ name: entry.name.replace(/\.md$/, ''), source: 'global', mode: summary.mode, description: summary.description });
    }
  }
  const projectAgents = await listDirSafe('.opencode/agents');
  if (projectAgents !== null) {
    for (const entry of projectAgents) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
      const text = await readText(`.opencode/agents/${entry.name}`);
      const summary = agentSummary(text);
      agents.push({ name: entry.name.replace(/\.md$/, ''), source: 'project', mode: summary.mode, description: summary.description });
    }
  }

  return { skills, mcps, agents, model, errors };
};

const projectNameFromDirectory = (directory: string | null): string => {
  if (!directory) return '新项目';
  const parts = directory.split(/[\\/]/).filter((part) => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : '新项目';
};

async function initDefaultTeam(): Promise<void> {
  if (!state.hasHost) {
    state.feedback = { tone: 'warn', title: '未连接 OpenChamber 宿主', text: '在 OpenChamber 中打开项目后再初始化默认团队。' };
    render();
    return;
  }
  const scaffold = defaultTeamScaffold(projectNameFromDirectory(state.directory));
  state.loading = true;
  render();
  try {
    for (const file of scaffold.files) {
      await host.writeFile(file.rel, file.content);
    }
    state.loading = false;
    await reloadAll();
    state.feedback = {
      tone: 'success',
      title: '已初始化默认团队',
      text:
        '已写入 ' +
        scaffold.files.length +
        ' 个文件：.ocgi/team.yaml、.ocgi/templates/*.md（10 个通用模板）、.opencode/agents/team/*.md（10 个运行文件）。主理人 team/orchestrator 已在岗，OpenCode 热加载立即生效。',
    };
    render();
  } catch (err) {
    state.loading = false;
    state.feedback = { tone: 'error', title: '初始化默认团队失败', text: errorText(err) };
    render();
  }
}

async function reloadAll(): Promise<void> {
  if (!state.hasHost) return;
  state.loading = true;
  state.loadError = null;
  state.needProject = false;
  render();

  const teamStat = await statKind(TEAM_FILE);
  if (teamStat.kind === 'error') {
    if (teamStat.code === 'NO_DIRECTORY') state.needProject = true;
    else state.loadError = teamStat.message ?? '读取 .ocgi/team.yaml 失败';
    state.team = null;
    state.teamError = null;
  } else if (teamStat.kind === 'missing') {
    state.team = null;
    state.teamError = null;
  } else {
    const raw = await readText(TEAM_FILE);
    if (raw === null) {
      state.team = null;
      state.teamError = '读取 .ocgi/team.yaml 失败';
    } else {
      try {
        state.team = toTeamDoc(parseYaml(raw));
        state.teamError = null;
      } catch (err) {
        state.team = null;
        state.teamError = errorText(err);
      }
    }
  }

  state.live = {};
  state.templates = {};
  if (state.team) {
    const slots = slotsFrom(state.team);
    await Promise.all(
      slots.map(async (slot) => {
        const liveStat = await statKind(slot.liveRel);
        state.live[slot.id] = {
          exists: liveStat.kind === 'file',
          content: liveStat.kind === 'file' ? await readText(slot.liveRel) : null,
        };
        const templateStat = await statKind(slot.templateRel);
        state.templates[slot.id] = {
          exists: templateStat.kind === 'file',
          content: templateStat.kind === 'file' ? await readText(slot.templateRel) : null,
        };
      }),
    );
  }

  state.catalog = await loadCatalog();
  state.loading = false;
  state.draft = state.team ? buildDraft(state.selected) : null;
  if (!state.draft && state.team) {
    state.selected = 'orchestrator';
    state.draft = buildDraft('orchestrator');
  }
  render();
}

// ---------------------------------------------------------------------------
// Roster helpers
// ---------------------------------------------------------------------------

function slotMeta(slot: BotSlot): { title: string; skills: string[]; mcps: string[]; fallback: string } {
  const content = state.live[slot.id]?.content ?? state.templates[slot.id]?.content ?? null;
  let meta: AgentDoc['meta'] = null;
  if (content) {
    try {
      meta = parseAgentMarkdown(content).meta;
    } catch {
      meta = null;
    }
  }
  return {
    title: meta?.title || slot.title,
    skills: meta ? meta.skills : slot.skills,
    mcps: meta ? meta.mcps : slot.mcps,
    fallback: meta?.fallback || slot.fallback,
  };
}

function buildDraft(id: string): EditorDraft | null {
  const team = state.team;
  if (!team) return null;
  const slot = slotsFrom(team).find((item) => item.id === id);
  if (!slot) return null;
  const live = state.live[id];
  const template = state.templates[id];
  const source =
    live?.exists && typeof live.content === 'string'
      ? live.content
      : template?.exists && typeof template.content === 'string'
        ? template.content
        : null;
  let agent: AgentDoc | null = null;
  if (source !== null) {
    try {
      agent = parseAgentMarkdown(source);
    } catch {
      agent = null;
    }
  }
  const constraints = slot.constraints.slice();
  const editPolicy: EditPolicy = constraints.includes('deny-edit')
    ? 'deny-edit'
    : constraints.includes('edit-tests-only')
      ? 'edit-tests-only'
      : 'edit';
  const extraConstraints = constraints.filter((item) => !KNOWN_CONSTRAINTS.includes(item));
  const meta = agent?.meta ?? null;
  return {
    id,
    title: meta && meta.title ? meta.title : slot.title,
    mode: agent?.mode || slot.mode,
    description: agent?.description || `${slot.title}（${slot.agentId}）：${slot.duty}`,
    duty: slot.duty,
    skills: meta ? meta.skills.slice() : slot.skills.slice(),
    mcps: meta ? meta.mcps.slice() : slot.mcps.slice(),
    fallback: meta && meta.fallback ? meta.fallback : slot.fallback,
    editPolicy,
    shellAsk: constraints.includes('shell-ask'),
    allowOwnSkill: constraints.includes('allow-own-skill'),
    extraConstraints,
    body: agent?.body ?? '',
    templateField: meta && meta.template ? meta.template : slot.templateRel,
    extraFrontmatter: agent?.extra ?? {},
    existsLive: !!live?.exists,
    existsTemplate: !!template?.exists,
  };
}

function constraintsFromDraft(draft: EditorDraft): string[] {
  const out: string[] = [];
  if (draft.editPolicy === 'deny-edit' || draft.editPolicy === 'edit-tests-only') out.push(draft.editPolicy);
  if (draft.shellAsk) out.push('shell-ask');
  if (draft.allowOwnSkill) out.push('allow-own-skill');
  out.push(...draft.extraConstraints);
  return out;
}

function markDirty(): void {
  state.dirty = true;
  root.querySelector('[data-dirty-dot]')?.classList.add('on');
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function switchTab(tab: TabKey): void {
  if (state.tab === tab) return;
  state.tab = tab;
  if (tab === 'editor') {
    if (!state.draft || state.draft.id !== state.selected) {
      state.draft = state.team ? buildDraft(state.selected) : null;
      state.dirty = false;
    }
  }
  render();
}

function openEditor(id: string): void {
  const switching = state.selected !== id;
  if (switching && state.dirty) {
    state.feedback = { tone: 'info', title: '已切换 bot', text: '上一个 bot 未保存的修改已丢弃。' };
  }
  state.selected = id;
  state.tab = 'editor';
  state.draft = state.team ? buildDraft(id) : null;
  state.dirty = false;
  render();
}

async function materializeBot(id: string): Promise<void> {
  const team = state.team;
  if (!team) return;
  const slot = slotsFrom(team).find((item) => item.id === id);
  if (!slot) return;
  const template = state.templates[id];
  if (!template?.exists || typeof template.content !== 'string') {
    state.feedback = { tone: 'error', title: `team/${id} 没有模板`, text: `缺少 ${slot.templateRel}，无法从模板上线。` };
    render();
    return;
  }
  try {
    await host.writeFile(slot.liveRel, template.content);
    state.feedback = {
      tone: 'success',
      title: `已上线 team/${id}`,
      text: `已写入 ${slot.liveRel}（来自 ${slot.templateRel}）。OpenCode 热加载，立即生效。`,
    };
  } catch (err) {
    state.feedback = { tone: 'error', title: `上线 team/${id} 失败`, text: errorText(err) };
  }
  await reloadAll();
}

async function materializeAll(): Promise<void> {
  const team = state.team;
  if (!team) return;
  const ids = slotsFrom(team)
    .filter((slot) => !state.live[slot.id]?.exists && state.templates[slot.id]?.exists)
    .map((slot) => slot.id);
  const done: string[] = [];
  const failed: string[] = [];
  for (const id of ids) {
    const slot = slotsFrom(team).find((item) => item.id === id);
    const template = state.templates[id];
    if (!slot || !template?.content) {
      failed.push(id);
      continue;
    }
    try {
      await host.writeFile(slot.liveRel, template.content);
      done.push(id);
    } catch {
      failed.push(id);
    }
  }
  if (failed.length > 0) {
    state.feedback = { tone: 'error', title: `上线完成 ${done.length} 个，失败 ${failed.length} 个`, text: failed.join('、') };
  } else {
    state.feedback = {
      tone: 'success',
      title: `已上线 ${done.length} 个 bot`,
      text: `${done.map((id) => `team/${id}`).join('、')} → ${LIVE_DIR}/。OpenCode 热加载，立即生效。`,
    };
  }
  await reloadAll();
}

function resetDraft(): void {
  state.draft = state.team ? buildDraft(state.selected) : null;
  state.dirty = false;
  render();
}

async function saveDraft(): Promise<void> {
  const team = state.team;
  const draft = state.draft;
  if (!team || !draft || state.saving) return;
  const slots = slotsFrom(team);
  const slot = slots.find((item) => item.id === draft.id);
  if (!slot) return;
  if (draft.title.trim() === '') {
    state.feedback = { tone: 'error', title: '保存失败', text: '标题不能为空。' };
    render();
    return;
  }
  const constraints = constraintsFromDraft(draft);
  const updated = JSON.parse(JSON.stringify(team)) as TeamDoc;
  if (draft.id === 'orchestrator') {
    updated.orchestrator.title = draft.title;
    updated.orchestrator.duty = draft.duty;
    updated.orchestrator.fallback = draft.fallback;
  } else {
    const role = updated.roles.find((item) => item.id === draft.id);
    if (!role) return;
    role.title = draft.title;
    role.mode = draft.mode;
    role.duty = draft.duty;
    role.skills = draft.skills.slice();
    role.mcps = draft.mcps.slice();
    role.fallback = draft.fallback;
    role.constraints = constraints.slice();
  }
  const agentDoc: AgentDoc = {
    description: draft.description,
    mode: draft.mode,
    permissions: permissionsFor(draft.mode, constraints, draft.skills),
    extra: draft.extraFrontmatter,
    body: draft.body,
    meta: {
      role: draft.id,
      title: draft.title,
      skills: draft.skills.slice(),
      mcps: draft.mcps.slice(),
      fallback: draft.fallback,
      template: draft.templateField,
    },
  };
  const markdown = serializeAgentMarkdown(agentDoc);
  const yamlText = teamToYaml(updated);

  state.saving = true;
  render();
  const written: string[] = [];
  try {
    await host.writeFile(slot.templateRel, markdown);
    written.push(slot.templateRel);
    await host.writeFile(slot.liveRel, markdown);
    written.push(slot.liveRel);
    await host.writeFile(TEAM_FILE, yamlText);
    written.push(TEAM_FILE);
    state.saving = false;
    state.dirty = false;
    state.feedback = {
      tone: 'success',
      title: `已保存 team/${draft.id}`,
      text: `已写入 ${written.join('、')}。OpenCode 热加载，立即生效。`,
    };
    await reloadAll();
  } catch (err) {
    state.saving = false;
    state.feedback = {
      tone: 'error',
      title: `保存 team/${draft.id} 失败${written.length > 0 ? `（已写入：${written.join('、')}）` : ''}`,
      text: errorText(err),
    };
    render();
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function emptyCard(title: string, hint: string, extra = ''): string {
  return `<div class="empty"><strong>${esc(title)}</strong><div class="hint">${hint}</div>${extra}</div>`;
}

function renderBotCard(slot: BotSlot, team: TeamDoc, chief: boolean): string {
  const live = !!state.live[slot.id]?.exists;
  const template = !!state.templates[slot.id]?.exists;
  const liveContent = state.live[slot.id]?.content ?? '';
  const templateContent = state.templates[slot.id]?.content ?? '';
  const synced = live && template && liveContent.trim() === templateContent.trim();
  const meta = slotMeta(slot);
  const fallback = meta.fallback || team.fallback_policy.default || 'orchestrator';
  const marker = (team.fallback_policy.marker || '本次降级：缺 {role} → {fallback}')
    .replaceAll('{role}', slot.id)
    .replaceAll('{fallback}', fallback);
  const skills = meta.skills.length > 0
    ? meta.skills.map((name) => `<span class="chip">${esc(name)}</span>`).join('')
    : '<span class="muted small">—</span>';
  const mcps = meta.mcps.length > 0
    ? meta.mcps.map((name) => `<span class="chip">${esc(name)}</span>`).join('')
    : '<span class="muted small">—</span>';
  const constraints = slot.constraints.length > 0
    ? slot.constraints.map((item) => `<span class="chip tag-info" title="${esc(CONSTRAINT_LABELS[item] ?? item)}">${esc(item)}</span>`).join('')
    : '';
  const syncLine = !template
    ? `无模板（缺 ${slot.templateRel}）`
    : synced
      ? '模板与运行文件一致'
      : live
        ? '模板与运行文件不一致'
        : '模板已就绪，尚未上线';

  return `<article class="card ${chief ? 'chief' : ''} ${live ? '' : 'missing'}">
    <div class="card-head">
      <div class="bot-name"><strong>${esc(meta.title)}</strong><code>${esc(slot.agentId)}</code></div>
      <span class="badge ${live ? 'ok' : 'warn'}">${live ? '在岗' : '缺员'}</span>
    </div>
    <p class="duty">${esc(slot.duty)}</p>
    <div class="meta-row"><span class="label">技能</span><span class="chips">${skills}</span></div>
    <div class="meta-row"><span class="label">MCP</span><span class="chips">${mcps}</span></div>
    <div class="meta-row"><span class="label">兜底</span><span class="chip tag-fallback">${esc(fallback)}</span></div>
    ${constraints ? `<div class="meta-row"><span class="label">约束</span><span class="chips">${constraints}</span></div>` : ''}
    ${live ? '' : `<div class="degrade">${esc(marker)}</div>`}
    <div class="meta-row small muted">${esc(syncLine)}</div>
    <div class="card-actions">
      <button class="btn small" data-action="select-bot" data-id="${esc(slot.id)}">编辑</button>
      ${!live && template ? `<button class="btn small primary" data-action="materialize" data-id="${esc(slot.id)}">从模板上线</button>` : ''}
      ${live && template && !synced ? `<button class="btn small" data-action="materialize" data-id="${esc(slot.id)}">以模板为准同步</button>` : ''}
    </div>
  </article>`;
}

function renderTeamTab(): string {
  if (!state.hasHost) {
    return emptyCard('未连接 OpenChamber 宿主', '在 OpenChamber 中打开本面板，Bot Studio 才能读取当前项目的 <code>.ocgi/team.yaml</code> 与资源目录。');
  }
  if (state.loadError) return emptyCard('读取失败', esc(state.loadError));
  if (state.needProject) {
    return emptyCard('未打开项目', '请先在 OpenChamber 中打开一个仓库，Bot Studio 会读取 <code>.ocgi/team.yaml</code>、<code>.ocgi/templates/</code> 与 <code>.opencode/agents/team/</code>。');
  }
  if (state.teamError) return emptyCard('.ocgi/team.yaml 解析失败', esc(state.teamError));
  if (state.loading && !state.team) return '<div class="loading">正在读取 .ocgi/team.yaml …</div>';
  const team = state.team;
  if (!team) {
    return `<div class="empty">
      <strong>当前项目还没有 .ocgi/team.yaml</strong>
      <div class="hint">Bot Studio 读取项目根的 <code>.ocgi/</code> 约定层：<code>team.yaml</code>（名册与流程映射）、<code>templates/</code>（角色模板）、<code>deploy.yaml</code>；运行层 agent 文件在 <code>.opencode/agents/team/</code>。</div>
      <div class="hint">新项目可直接点「初始化默认团队」：一次生成主理人 + 9 个角色的 <code>.ocgi/team.yaml</code>、10 个通用模板 <code>.ocgi/templates/*.md</code> 与 10 个运行文件 <code>.opencode/agents/team/*.md</code>（共 21 个文件），立即可用；之后在「编辑」页签按项目改技能、约束与提示词。</div>
      <div class="card-actions">
        <button class="btn primary" data-action="init-default-team" ${state.loading ? 'disabled' : ''}>初始化默认团队</button>
        <button class="btn" data-action="reload" ${state.loading ? 'disabled' : ''}>重新读取</button>
      </div>
      <ol class="readme-steps">
        <li>也可手动创建 <code>.ocgi/team.yaml</code>（可复制试点仓库 ethicall_aplo 的 <code>.ocgi/</code>，分支 feat/ocgi-team）。</li>
        <li>把 10 个角色模板放进 <code>.ocgi/templates/</code>。</li>
        <li>回到「团队」页签点「从模板上线」或「全部上线」，生成运行文件 <code>.opencode/agents/team/*.md</code>。</li>
      </ol>
    </div>`;
  }

  const slots = slotsFrom(team);
  const liveCount = slots.filter((slot) => state.live[slot.id]?.exists).length;
  const missing = slots.length - liveCount;
  const degradable = slots.filter((slot) => !state.live[slot.id]?.exists && state.templates[slot.id]?.exists).length;
  const projectLabel = team.project.name ? `${team.project.name}${team.project.repo ? `（${team.project.repo}）` : ''}` : '当前项目';

  const summary = `<div class="section-head">
    <div>
      <h2>${esc(projectLabel)} · 团队名册</h2>
      <div class="hint">来源：${esc(TEAM_FILE)}（${slots.length} 个角色，运行层 ${esc(LIVE_DIR)}/）</div>
    </div>
    <div class="summary">
      <span><strong>${liveCount}/${slots.length}</strong> 在岗</span>
      ${missing > 0 ? `<span class="badge warn">${missing} 缺员</span>` : '<span class="badge ok">全员在岗</span>'}
      ${degradable > 0 ? `<button class="btn small primary" data-action="materialize-all">全部上线（${degradable}）</button>` : ''}
    </div>
  </div>`;

  const cards = slots.map((slot, index) => renderBotCard(slot, team, index === 0)).join('');

  const flowCards = Object.entries(team.flows)
    .map(([key, flow]) => {
      const steps = flow.steps
        .map((step) => {
          const roleSlot = slots.find((item) => item.id === step.role || item.agentId === step.role);
          const ok = !!roleSlot && !!state.live[roleSlot.id]?.exists;
          const fallback = roleSlot ? roleSlot.fallback || team.fallback_policy.default : team.fallback_policy.default;
          const title = roleSlot ? roleSlot.title : step.role;
          const roleId = roleSlot ? roleSlot.id : step.role;
          return `<li class="${ok ? 'ok' : 'warn'}">
            <span class="step-role"><span>${esc(title)}</span><code>${esc(roleId)}</code>${ok ? '' : `<span class="badge warn">缺员 → 兜底 ${esc(fallback)}</span>`}</span>
            <span class="action">${esc(step.action)}</span>
          </li>`;
        })
        .join('');
      return `<div class="flow-card">
        <div class="flow-head"><strong>${esc(flow.label || key)}</strong><code>${esc(flow.command)}</code><span class="muted small">issue_type 前缀「${esc(flow.issue_type_prefix)}」</span></div>
        <ol class="steps">${steps || '<li class="warn"><span class="action">未定义步骤</span></li>'}</ol>
      </div>`;
    })
    .join('');

  const policy = team.fallback_policy;
  const conventions = Object.entries(team.conventions)
    .map(([key, value]) => `<dt>${esc(CONVENTION_LABELS[key] ?? key)}</dt><dd>${esc(value)}</dd>`)
    .join('');

  return `<div class="section">${summary}
      <div class="section-title">主理人与子 bot（roster 校验：运行文件存在 = 在岗，否则按兜底降级）</div>
      <div class="grid">${cards}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>流程映射（flows）</h2><div class="hint">每条流程按顺序列出承办角色；缺员步骤标注兜底执行者。</div></div></div>
      <div class="flow-grid">${flowCards || '<span class="muted small">未定义 flows</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>缺员兜底（fallback_policy）</h2></div></div>
      <dl class="kv">
        <dt>降级行模板</dt><dd><code>${esc(policy.marker)}</code></dd>
        <dt>默认兜底</dt><dd><code>${esc(policy.default)}</code></dd>
      </dl>
      ${policy.notes.length > 0 ? `<ul class="notes">${policy.notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ul>` : ''}
    </div>
    ${conventions ? `<div class="section">
      <div class="section-head"><div><h2>团队约定（conventions）</h2></div></div>
      <dl class="kv">${conventions}</dl>
    </div>` : ''}`;
}

function renderEditorTab(): string {
  const team = state.team;
  if (!team || !state.draft) {
    if (state.loading) return '<div class="loading">正在读取 …</div>';
    return emptyCard('没有可编辑的团队', '先在项目根放好 <code>.ocgi/team.yaml</code> 与 <code>.ocgi/templates/</code>，再回到「编辑」页签。');
  }
  const draft = state.draft;
  const slots = slotsFrom(team);
  const slot = slots.find((item) => item.id === draft.id);
  const catalog = state.catalog;

  const skillNames = unique([...(catalog?.skills.map((item) => item.name) ?? []), ...draft.skills]);
  const mcpNames = unique([...(catalog?.mcps.map((item) => item.name) ?? []), ...draft.mcps]);
  const constraints = constraintsFromDraft(draft);
  const perms: Permission[] = permissionsFor(draft.mode, constraints, draft.skills);
  const fallbackOptions = unique([...FALLBACK_CANDIDATES, ...slots.map((item) => item.fallback).filter(Boolean), draft.fallback]);

  const picker = slots
    .map((item) => `<button type="button" class="pick ${item.id === draft.id ? 'on' : ''}" data-action="select-bot" data-id="${esc(item.id)}">${esc(item.title)}<small>team/${esc(item.id)}</small></button>`)
    .join('');
  const skillChips = skillNames
    .map((name) => {
      const on = draft.skills.includes(name);
      const source = catalog?.skills.find((item) => item.name === name)?.source;
      return `<button type="button" class="chip ${on ? 'on' : ''}" data-action="toggle-skill" data-key="${esc(name)}" aria-pressed="${on}">${esc(name)}${source ? `<span class="src">${source === 'project' ? '项目' : '全局'}</span>` : ''}</button>`;
    })
    .join('');
  const mcpChips = mcpNames
    .map((name) => {
      const on = draft.mcps.includes(name);
      const item = catalog?.mcps.find((mcp) => mcp.name === name);
      return `<button type="button" class="chip ${on ? 'on' : ''}" data-action="toggle-mcp" data-key="${esc(name)}" aria-pressed="${on}">${esc(name)}${item?.type ? `<span class="src">${esc(item.type)}</span>` : ''}</button>`;
    })
    .join('');
  const permChips = perms.length > 0
    ? perms
        .map((perm) => {
          const tone = perm.effect === 'deny' ? 'tag-err' : perm.effect === 'ask' ? 'tag-fallback' : perm.effect === 'allow' ? 'tag-success' : 'tag-info';
          return `<span class="chip ${tone}">${esc(perm.action)} ${esc(perm.resource)} ${esc(perm.effect)}</span>`;
        })
        .join('')
    : '<span class="muted small">无权限规则</span>';
  const extraConstraintChips = draft.extraConstraints.map((item) => `<span class="chip tag-info" title="未识别的约束，原样保留">${esc(item)}</span>`).join('');

  return `<div class="section">
      <div class="section-head">
        <div>
          <h2>编辑 bot</h2>
          <div class="hint">选一个 bot，改完点保存：同时写回角色模板、运行文件与 .ocgi/team.yaml。OpenCode 热加载，无需重启。</div>
        </div>
      </div>
      <div class="bot-picker">${picker}</div>
    </div>
    <div class="section">
      <div class="form">
        <div class="section-title">基本信息</div>
        <div class="field"><label for="f-title">标题</label><div class="control">
          <input id="f-title" class="input" data-field="title" value="${esc(draft.title)}" />
        </div></div>
        <div class="field"><span class="label">角色标识</span><div class="control">
          <div class="chips">
            <span class="chip">${esc(draft.id)}</span>
            <span class="chip">team/${esc(draft.id)}</span>
            <span class="chip ${draft.existsLive ? 'tag-success' : 'tag-fallback'}">${draft.existsLive ? '运行文件已存在' : '尚无运行文件'}</span>
            <span class="chip ${draft.existsTemplate ? 'tag-success' : 'tag-fallback'}">${draft.existsTemplate ? '模板已存在' : '尚无模板'}</span>
          </div>
        </div></div>
        <div class="field"><label for="f-mode">模式（mode）</label><div class="control">
          <select id="f-mode" class="input" data-field="mode">
            <option value="primary" ${draft.mode === 'primary' ? 'selected' : ''}>primary（主代理，可被会话直接选择）</option>
            <option value="subagent" ${draft.mode === 'subagent' ? 'selected' : ''}>subagent（子代理，由主理人分派）</option>
            <option value="all" ${draft.mode === 'all' ? 'selected' : ''}>all</option>
          </select>
        </div></div>
        <div class="field"><label for="f-desc">描述（description）</label><div class="control">
          <textarea id="f-desc" class="input" rows="3" data-field="description">${esc(draft.description)}</textarea>
        </div></div>
        <div class="field"><label for="f-duty">职责（duty）</label><div class="control">
          <textarea id="f-duty" class="input" rows="3" data-field="duty">${esc(draft.duty)}</textarea>
          <span class="muted small">写入 .ocgi/team.yaml 的角色职责，面板卡片与主理人开场白读取它。</span>
        </div></div>

        <div class="section-title">能力与兜底</div>
        <div class="field"><span class="label">技能（skills）</span><div class="control">
          <div class="chips">${skillChips || '<span class="muted small">资源目录里没有可用技能</span>'}</div>
          <span class="muted small">勾选的技能写入 bot-meta，并在开启「仅放行本角色技能」或「仅改测试」时生成 skill allow 权限。</span>
        </div></div>
        <div class="field"><span class="label">MCP 服务</span><div class="control">
          <div class="chips">${mcpChips || '<span class="muted small">opencode.json 中未配置 MCP 服务</span>'}</div>
        </div></div>
        <div class="field"><label for="f-fallback">缺员兜底</label><div class="control">
          <input id="f-fallback" class="input" list="fallback-options" data-field="fallback" value="${esc(draft.fallback)}" />
          <datalist id="fallback-options">${fallbackOptions.map((item) => `<option value="${esc(item)}"></option>`).join('')}</datalist>
          <span class="muted small">缺员时由谁顶上（orchestrator / build / wizard / oracle+code-review 等）。</span>
        </div></div>

        <div class="section-title">约束与权限</div>
        <div class="field"><label for="f-edit">代码编辑权限</label><div class="control">
          <select id="f-edit" class="input" data-field="editPolicy">
            ${EDIT_POLICIES.map((item) => `<option value="${item.value}" ${draft.editPolicy === item.value ? 'selected' : ''}>${esc(item.label)}</option>`).join('')}
          </select>
        </div></div>
        <div class="field"><span class="label">其他约束</span><div class="control">
          <div class="chips">
            <button type="button" class="chip ${draft.shellAsk ? 'on' : ''}" data-action="toggle-constraint" data-key="shell-ask" aria-pressed="${draft.shellAsk}">${esc(CONSTRAINT_LABELS['shell-ask'])}</button>
            <button type="button" class="chip ${draft.allowOwnSkill ? 'on' : ''}" data-action="toggle-constraint" data-key="allow-own-skill" aria-pressed="${draft.allowOwnSkill}">${esc(CONSTRAINT_LABELS['allow-own-skill'])}</button>
            ${extraConstraintChips}
          </div>
          <span class="muted small">约束写入 team.yaml 的 constraints，并据此推导 frontmatter 的 permissions。</span>
        </div></div>
        <div class="field"><span class="label">派生权限预览</span><div class="control">
          <div class="perm-preview">${permChips}</div>
          <span class="muted small">按约束与技能自动生成（规则从上往下，末条匹配生效，宽规则在前）。保存时写入 frontmatter。</span>
        </div></div>

        <div class="section-title">系统提示词</div>
        <div class="field"><label for="f-body">body（Markdown）</label><div class="control">
          <textarea id="f-body" class="input mono" rows="16" data-field="body" spellcheck="false">${esc(draft.body)}</textarea>
          <span class="muted small">frontmatter 之后、bot-meta 注释之前的全部内容，即该 bot 的系统提示词。</span>
        </div></div>
      </div>
      <div class="editor-actions">
        <button class="btn primary" data-action="save-draft" ${state.saving ? 'disabled' : ''}>${state.saving ? '保存中…' : '保存'}</button>
        <button class="btn" data-action="reset-draft" ${state.saving ? 'disabled' : ''}>重置</button>
        ${state.dirty ? '<span class="badge warn">有未保存修改</span>' : '<span class="badge muted">与磁盘一致</span>'}
        <span class="where">保存写入：<code>${esc(slot?.templateRel ?? '')}</code> · <code>${esc(slot?.liveRel ?? '')}</code> · <code>${esc(TEAM_FILE)}</code></span>
      </div>
    </div>`;
}

function renderCatalogTab(): string {
  if (!state.hasHost) return emptyCard('未连接 OpenChamber 宿主', '在 OpenChamber 中打开本面板，Bot Studio 才能读取 <code>~/.config/opencode</code> 下的资源目录。');
  const catalog = state.catalog;
  if (!catalog) return state.loading ? '<div class="loading">正在读取资源目录 …</div>' : emptyCard('资源目录不可用', '无法读取 ~/.config/opencode 与项目 .opencode。');
  const team = state.team;
  const usedBy = (field: 'skills' | 'mcps', name: string): string[] =>
    team ? team.roles.filter((role) => role[field].includes(name)).map((role) => role.id) : [];

  const skills = [...catalog.skills].sort((a, b) => (a.source === b.source ? a.name.localeCompare(b.name) : a.source === 'project' ? -1 : 1));
  const skillChips = skills
    .map((skill) => {
      const used = usedBy('skills', skill.name);
      const tooltip = used.length > 0 ? `用于：${used.join('、')}` : '未绑定到团队角色';
      return `<span class="chip" title="${esc(tooltip)}">${esc(skill.name)}<span class="src">${skill.source === 'project' ? '项目' : '全局'}</span>${used.length > 0 ? `<span class="src">· ${used.length} 角色</span>` : ''}</span>`;
    })
    .join('');

  const mcpRows = catalog.mcps
    .map((mcp) => {
      const used = usedBy('mcps', mcp.name);
      return `<div class="agent-row"><strong>${esc(mcp.name)}</strong>${mcp.type ? `<span class="chip">${esc(mcp.type)}</span>` : ''}${used.length > 0 ? used.map((id) => `<span class="chip tag-success">${esc(id)}</span>`).join('') : '<span class="muted small">未绑定到角色</span>'}</div>`;
    })
    .join('');

  const teamAgents = team
    ? slotsFrom(team)
        .filter((slot) => state.live[slot.id]?.exists)
        .map((slot) => ({ name: slot.agentId, source: 'team' as const, mode: slot.mode, description: slot.duty }))
    : [];
  const agentRows = [...catalog.agents, ...teamAgents]
    .map((agent) => {
      const sourceLabel = agent.source === 'team' ? '项目 team' : agent.source === 'project' ? '项目' : '全局';
      return `<div class="agent-row"><strong>${esc(agent.name)}</strong><span class="chip">${sourceLabel}</span>${agent.mode ? `<span class="badge muted">${esc(agent.mode)}</span>` : ''}${agent.description ? `<span class="desc">${esc(agent.description)}</span>` : ''}</div>`;
    })
    .join('');

  const errors = catalog.errors.length > 0
    ? `<div class="banner warn"><span class="icon">!</span><div><strong>资源目录读取时有提示</strong>${catalog.errors.map((item) => `<div class="small">${esc(item)}</div>`).join('')}</div></div>`
    : '';

  return `${errors}
    <div class="section">
      <div class="section-head"><div><h2>资源目录</h2><div class="hint">来自 ~/.config/opencode（全局）与项目 .opencode（项目），以及 team.yaml 已绑定的角色。编辑页签的勾选项就是这里的技能与 MCP。</div></div></div>
      <dl class="kv">
        <dt>默认模型</dt><dd>${catalog.model ? `<code>${esc(catalog.model)}</code>` : '<span class="muted small">opencode.json 未设置 model</span>'}</dd>
      </dl>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>MCP 服务 <span class="muted small">${catalog.mcps.length}</span></h2><div class="hint">来自 opencode.json 的 mcp.servers；右侧是已绑定它的团队角色。</div></div></div>
      <div class="agent-list">${mcpRows || '<span class="muted small">未配置 MCP 服务（opencode.json 的 mcp.servers）</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>技能 <span class="muted small">${catalog.skills.length}</span></h2><div class="hint">全局 ~/.config/opencode/skills 与项目 .opencode/skills；悬停看绑定了哪些角色。</div></div></div>
      <div class="chips">${skillChips || '<span class="muted small">没有发现技能目录</span>'}</div>
    </div>
    <div class="section">
      <div class="section-head"><div><h2>子代理 agents <span class="muted small">${catalog.agents.length + teamAgents.length}</span></h2><div class="hint">全局 ~/.config/opencode/agents、项目 .opencode/agents，以及在岗的团队 bot（team/*）。</div></div></div>
      <div class="agent-list">${agentRows || '<span class="muted small">没有发现 agent 文件</span>'}</div>
    </div>`;
}

function render(): void {
  const body = state.tab === 'team' ? renderTeamTab() : state.tab === 'editor' ? renderEditorTab() : renderCatalogTab();
  const tabs = TABS.map((tab) => {
    const dot = tab.key === 'editor' ? `<span class="dot ${state.dirty ? 'on' : ''}" data-dirty-dot></span>` : '';
    return `<button class="tab ${state.tab === tab.key ? 'active' : ''}" data-tab="${tab.key}" role="tab" aria-selected="${state.tab === tab.key}"><span class="key">${tab.keyLabel}</span>${tab.label}${dot}</button>`;
  }).join('');
  const feedback = state.feedback
    ? `<div class="banner ${state.feedback.tone === 'success' ? 'success' : state.feedback.tone === 'error' ? 'error' : ''}">
        <span class="icon">${state.feedback.tone === 'success' ? '✓' : state.feedback.tone === 'error' ? '!' : 'i'}</span>
        <div><strong>${esc(state.feedback.title)}</strong>${state.feedback.text ? `<div class="small">${esc(state.feedback.text)}</div>` : ''}</div>
        <button class="close" data-action="dismiss-feedback" aria-label="关闭提示">×</button>
      </div>`
    : '';
  const subtitle = state.team
    ? `${state.team.project.name || '当前项目'} · .ocgi 约定层 · 运行层 ${LIVE_DIR}/`
    : '.ocgi 约定层 · 主理人团队';

  root.innerHTML = `<div class="topbar">
      <div class="brand">
        <div class="brand-mark">B</div>
        <div>
          <h1>Bot Studio · 主理人团队</h1>
          <div class="subtitle">${esc(subtitle)}</div>
        </div>
      </div>
      <div class="top-actions">
        <span class="pill ${state.team ? 'live' : ''}">${state.team ? '已读取 ' : ''}${esc(TEAM_FILE)}</span>
        <button class="btn" data-action="reload" ${state.loading ? 'disabled' : ''}>刷新</button>
      </div>
    </div>
    <div class="tabs" role="tablist">${tabs}</div>
    ${feedback}
    <main class="main">${body}</main>`;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

function toggleItem(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];
}

root.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action], [data-tab]');
  if (!target) return;
  const tab = target.getAttribute('data-tab');
  if (tab === 'team' || tab === 'editor' || tab === 'catalog') {
    switchTab(tab);
    return;
  }
  const action = target.getAttribute('data-action');
  if (!action) return;
  const id = target.getAttribute('data-id') ?? '';
  const key = target.getAttribute('data-key') ?? '';
  const draft = state.draft;

  switch (action) {
    case 'init-default-team':
      void initDefaultTeam();
      break;
    case 'reload':
      void reloadAll().catch((err) => {
        state.loading = false;
        state.loadError = errorText(err);
        render();
      });
      break;
    case 'dismiss-feedback':
      state.feedback = null;
      render();
      break;
    case 'select-bot':
      if (id) openEditor(id);
      break;
    case 'materialize':
      if (id) void materializeBot(id);
      break;
    case 'materialize-all':
      void materializeAll();
      break;
    case 'reset-draft':
      resetDraft();
      break;
    case 'save-draft':
      void saveDraft();
      break;
    case 'toggle-skill':
      if (draft && key) {
        draft.skills = toggleItem(draft.skills, key);
        markDirty();
        render();
      }
      break;
    case 'toggle-mcp':
      if (draft && key) {
        draft.mcps = toggleItem(draft.mcps, key);
        markDirty();
        render();
      }
      break;
    case 'toggle-constraint':
      if (draft) {
        if (key === 'shell-ask') draft.shellAsk = !draft.shellAsk;
        else if (key === 'allow-own-skill') draft.allowOwnSkill = !draft.allowOwnSkill;
        else return;
        markDirty();
        render();
      }
      break;
    default:
      break;
  }
});

root.addEventListener('input', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const field = target.getAttribute('data-field');
  const draft = state.draft;
  if (!field || !draft) return;
  const value = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target.value : '';
  if (field === 'title') draft.title = value;
  else if (field === 'description') draft.description = value;
  else if (field === 'duty') draft.duty = value;
  else if (field === 'fallback') draft.fallback = value;
  else if (field === 'body') draft.body = value;
  else return;
  markDirty();
});

root.addEventListener('change', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const field = target.getAttribute('data-field');
  const draft = state.draft;
  if (!field || !draft) return;
  const value = target instanceof HTMLSelectElement ? target.value : '';
  if (field === 'mode') {
    draft.mode = value;
    markDirty();
    render();
  } else if (field === 'editPolicy') {
    if (value === 'edit' || value === 'deny-edit' || value === 'edit-tests-only') {
      draft.editPolicy = value;
      markDirty();
      render();
    }
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

type HostContext = Parameters<typeof applyHostReady>[0];

function boot(context: HostContext | null): void {
  if (state.booted) return;
  if (context) {
    try {
      applyHostReady(context, document.documentElement);
    } catch {
      // Host theme is optional; static fallbacks keep the panel readable.
    }
  }
  state.hasHost = context !== null;
  if (context) state.directory = context.directory ?? null;
  state.booted = true;
  render();
  void reloadAll().catch((err) => {
    state.loading = false;
    state.loadError = errorText(err);
    render();
  });
}

host.onReady((context) => {
  if (context.surface === 'background') return;
  boot(context);
});

host.onDirectory?.((directory) => {
  if (!state.booted) return;
  if (directory === state.directory) return;
  state.directory = directory;
  state.selected = 'orchestrator';
  state.dirty = false;
  state.feedback = null;
  void reloadAll().catch((err) => {
    state.loading = false;
    state.loadError = errorText(err);
    render();
  });
});

if (window.parent === window) boot(null);
else {
  setTimeout(() => {
    if (!state.booted) boot(null);
  }, 400);
}
