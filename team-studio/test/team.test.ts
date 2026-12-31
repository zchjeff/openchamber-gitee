// Unit tests for the Bot Studio pure logic module (panel/team.ts):
// YAML subset round trip on a .ocgi/team.yaml shape, agent markdown
// round trip (frontmatter + bot-meta), permissions mapping for the nine
// role templates, roster slots and the JSONC catalog reader.
import path from 'node:path';
import { describe, expect, test } from 'bun:test';
import {
  SCAFFOLD_DEPLOY_YAML,
  SCAFFOLD_RULE_FILES,
  SCAFFOLD_VERSION,
  agentSummary,
  applyScaffoldUpgrade,
  catalogFromConfig,
  composeAgentBody,
  defaultTeamScaffold,
  liveAgentPath,
  parseAgentMarkdown,
  parseFrontmatter,
  parseJsonc,
  parseRuleMarkdown,
  parseYaml,
  permissionsFor,
  planScaffoldUpgrade,
  serializeAgentMarkdown,
  slotsFrom,
  teamToYaml,
  toTeamDoc,
  type AgentDoc,
  type TeamDoc,
  type YamlValue,
} from '../panel/team';

const TEAM_YAML = `# .ocgi/team.yaml — 样例（与 P1 试点仓库同构）
version: 1

project:
  name: ethicall_aplo
  repo: git@192.168.5.240:ethicall/ethicall_aplo.git
  default_branch: master
  templates_dir: .ocgi/templates
  deploy: .ocgi/deploy.yaml

conventions:
  branch: "<type>/<编号>-<slug>，如 feat/I8UJ1K-export-csv、fix/I8UJ1K-null-owner；同一交付只用一个分支"
  commit: "<type>(<scope>): <摘要> (<编号>)"
  output_language: zh-CN

orchestrator:
  agent: team/orchestrator
  title: 主理人
  template: .ocgi/templates/orchestrator.md
  duty: >
    单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot →
    收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。
  fallback: build

roles:
  - id: planner
    title: 规划师（需求分析 + 任务拆分）
    mode: subagent
    duty: 需求评估、任务拆分与排期（≤3 人日/项，含依赖编号），产出结论与拆分明细。
    skills: [grill-with-docs, to-spec, to-tickets, ai-estimates]
    mcps: [codegraph, context7]
    fallback: orchestrator
    constraints: [deny-edit]
  - id: backend
    title: 后端工程师（Java）
    mode: subagent
    duty: 实现 provider 各模块的 Java 改动；按 tdd 先测后写；只在独立 worktree 分支上改。
    skills: [tdd]
    mcps: [codegraph, dbx]
    fallback: orchestrator
    constraints: [allow-own-skill]
  - id: tester
    title: 测试工程师（自动化 + 回归）
    mode: subagent
    duty: 自动化测试与回归；只在 test/** 与 docs/testing/** 下改；按 tdd / test-submission-report 出报告。
    skills: [tdd, test-submission-report]
    mcps: [playwright]
    fallback: backend
    constraints: [edit-tests-only]
  - id: deployer
    title: 部署工程师
    mode: subagent
    duty: 按 .ocgi/deploy.yaml 部署（dev-240 / k8s-prod；gate 步骤先确认）。
    skills: [wizard, verification-planning]
    mcps: []
    fallback: wizard
    constraints: [deny-edit, shell-ask]

fallback_policy:
  default: orchestrator
  marker: "本次降级：缺 {role} → {fallback}"
  notes:
    - 缺 deployer → wizard 技能走人工向导；跑完提醒把本次步骤沉淀成 deployer bot（补模板 + 补名册）
    - 降级行必须放在该子 bot 输出的第一行
    - 只降级、不静默：缺员要在会话里显式提示，并提醒用户补充

flows:
  requirement:
    label: 需求
    issue_type_prefix: 需求
    command: /gitee-requirement
    steps:
      - role: planner
        action: 抓取需求工作项，按 grill-with-docs → to-spec → to-tickets 评估与拆分，结论以一条评论贴回
  task:
    label: 任务
    issue_type_prefix: 任务
    command: /gitee-task
    steps:
      - role: architect
        action: 固定七段分析 + 实现任务图；先贴回评论再实现
      - role: backend
        action: 按 tdd 实现后端改动；只在独立 worktree 分支上提交
  bug:
    label: 缺陷
    issue_type_prefix: 缺陷
    command: /gitee-bug
    steps:
      - role: investigator
        action: 复现并定位源头（不改码）；可复现且范围明确才出确认卡
      - role: backend
        action: 确认后在独立 worktree 分支 fix/<编号>-<slug> 修复（tdd）
`;

describe('YAML subset round trip', () => {
  test('parses the P1 team.yaml shape', () => {
    const doc = toTeamDoc(parseYaml(TEAM_YAML));
    expect(doc.version).toBe(1);
    expect(doc.project.name).toBe('ethicall_aplo');
    expect(doc.project.templates_dir).toBe('.ocgi/templates');
    expect(doc.roles.map((role) => role.id)).toEqual(['planner', 'backend', 'tester', 'deployer']);
    expect(doc.roles[0].skills).toEqual(['grill-with-docs', 'to-spec', 'to-tickets', 'ai-estimates']);
    expect(doc.roles[2].constraints).toEqual(['edit-tests-only']);
    expect(doc.roles[3].mcps).toEqual([]);
    expect(doc.orchestrator.duty).toBe(
      '单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。',
    );
    expect(doc.fallback_policy.marker).toBe('本次降级：缺 {role} → {fallback}');
    expect(doc.fallback_policy.notes.length).toBe(3);
    expect(doc.flows.bug.steps.map((step) => step.role)).toEqual(['investigator', 'backend']);
    expect(doc.flows.task.steps[1].action).toBe('按 tdd 实现后端改动；只在独立 worktree 分支上提交');
  });

  test('quote and comment handling', () => {
    expect(parseYaml('a: "x: y"\nb: plain # trailing comment\nc: \'q\'\'q\'')).toEqual({
      a: 'x: y',
      b: 'plain',
      c: "q'q",
    });
    expect(parseYaml('version: 1\nflag: true\nempty:\n')).toEqual({ version: 1, flag: true, empty: null });
    expect(parseYaml('list:\n  - a\n  - b\n')).toEqual({ list: ['a', 'b'] });
  });

  test('toTeamDoc rejects malformed input', () => {
    expect(() => toTeamDoc(parseYaml('foo: bar'))).toThrow('roles');
    expect(() => toTeamDoc(parseYaml('- a\n- b'))).toThrow('顶层');
  });

  test('teamToYaml emits text that parses back to the same document', () => {
    const first = toTeamDoc(parseYaml(TEAM_YAML));
    const emitted = teamToYaml(first);
    const second = toTeamDoc(parseYaml(emitted));
    expect(second).toEqual(first);
    // Key order is stable so repeated saves do not churn the file.
    expect(teamToYaml(second)).toBe(emitted);
    // Values containing ": " must be quoted; safe values stay plain.
    expect(emitted).toContain('commit: "<type>(<scope>): <摘要> (<编号>)"');
    expect(emitted).toContain('marker: 本次降级：缺 {role} → {fallback}');
    expect(emitted).toContain('branch: <type>/<编号>-<slug>');
    expect(emitted).toContain('skills: [grill-with-docs, to-spec, to-tickets, ai-estimates]');
    expect(emitted).toContain('  - id: planner');
    // Long string lists use block style instead of one long flow line.
    expect(emitted).toContain('  notes:\n    - 缺 deployer → wizard 技能走人工向导');
    // Folded duty comes out as a single plain line after normalization.
    expect(emitted).toContain('  duty: 单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。');
  });

  test('optional model key is emitted when set and omitted when unset', () => {
    const base = toTeamDoc(parseYaml(TEAM_YAML));
    expect(base.orchestrator.model).toBeUndefined();
    expect(base.roles[0].model).toBeUndefined();
    expect(teamToYaml(base)).not.toContain('model:');
    base.orchestrator.model = 'magpie/auto/glm-5.3';
    base.roles[1].model = 'magpie/group/stable-dp-v4.1-flash';
    const emitted = teamToYaml(base);
    expect(emitted).toContain('  model: magpie/auto/glm-5.3');
    expect(emitted).toContain('    model: magpie/group/stable-dp-v4.1-flash');
    const back = toTeamDoc(parseYaml(emitted));
    expect(back.orchestrator.model).toBe('magpie/auto/glm-5.3');
    expect(back.roles[1].model).toBe('magpie/group/stable-dp-v4.1-flash');
    // Clearing a model drops the key instead of emitting null.
    back.roles[1].model = undefined;
    expect(teamToYaml(back)).not.toContain('model: null');
  });
});

describe('roster slots', () => {
  test('orchestrator first, then roles with live/template paths', () => {
    const doc = toTeamDoc(parseYaml(TEAM_YAML));
    const slots = slotsFrom(doc);
    expect(slots.map((slot) => slot.id)).toEqual(['orchestrator', 'planner', 'backend', 'tester', 'deployer']);
    expect(slots[0].kind).toBe('orchestrator');
    expect(slots[0].agentId).toBe('team/orchestrator');
    expect(slots[0].liveRel).toBe('.opencode/agents/team/orchestrator.md');
    expect(slots[0].templateRel).toBe('.ocgi/templates/orchestrator.md');
    expect(slots[2].kind).toBe('role');
    expect(slots[2].agentId).toBe('team/backend');
    expect(slots[2].liveRel).toBe('.opencode/agents/team/backend.md');
    expect(slots[2].templateRel).toBe('.ocgi/templates/backend.md');
    expect(liveAgentPath('tester')).toBe('.opencode/agents/team/tester.md');
    const custom = toTeamDoc(parseYaml(TEAM_YAML.replace('templates_dir: .ocgi/templates', 'templates_dir: .ocgi/mytemplates/')));
    expect(slotsFrom(custom)[1].templateRel).toBe('.ocgi/mytemplates/planner.md');
  });
});

describe('agent markdown', () => {
  const AGENT_MD = `---
description: >-
  后端工程师（team/backend）：实现 provider/provider-admin(:8081)、provider/provider-doctor(:8082)、
  provider/provider-msger(:8083) 的 Java 改动，按 tdd 先测后写，跑通 mvn test / checkstyle；只在独立分支/worktree 改动。
mode: subagent
permissions:
  - action: skill
    resource: "tdd"
    effect: allow
---
# 你：后端工程师（team/backend）

输入：任务/缺陷工作项 + 规划师的拆分明细。输出：代码改动 + 说明。

<!-- bot-meta
role: backend
title: 后端工程师（Java）
skills: [tdd]
mcps: [codegraph, dbx]
fallback: orchestrator
template: .ocgi/templates/backend.md
-->
`;

  test('parses frontmatter, permissions and bot-meta', () => {
    const doc = parseAgentMarkdown(AGENT_MD);
    expect(doc.description).toContain('后端工程师（team/backend）：实现');
    expect(doc.description.endsWith('只在独立分支/worktree 改动。')).toBe(true);
    expect(doc.mode).toBe('subagent');
    expect(doc.permissions).toEqual([{ action: 'skill', resource: 'tdd', effect: 'allow' }]);
    expect(doc.meta).toEqual({
      role: 'backend',
      title: '后端工程师（Java）',
      skills: ['tdd'],
      mcps: ['codegraph', 'dbx'],
      rules: [],
      fallback: 'orchestrator',
      template: '.ocgi/templates/backend.md',
    });
    expect(doc.body.startsWith('# 你：后端工程师（team/backend）')).toBe(true);
    expect(doc.body.endsWith('->')).toBe(false);
    expect(doc.extra).toEqual({});
  });

  test('serialize then parse round trips', () => {
    const first = parseAgentMarkdown(AGENT_MD);
    const emitted = serializeAgentMarkdown(first);
    const second = parseAgentMarkdown(emitted);
    expect(second).toEqual(first);
    expect(serializeAgentMarkdown(second)).toBe(emitted);
    expect(emitted.startsWith('---\ndescription: >-\n')).toBe(true);
    // Long lines in the folded description stay under the wrap width.
    for (const line of emitted.split('\n')) {
      if (line.startsWith('  ')) expect(line.length).toBeLessThanOrEqual(80);
    }
    expect(emitted).toContain('<!-- bot-meta\nrole: backend\ntitle: 后端工程师（Java）\nskills: [tdd]\nmcps: [codegraph, dbx]\nrules: []\nfallback: orchestrator\ntemplate: .ocgi/templates/backend.md\n-->');
  });

  test('extra frontmatter keys survive the round trip', () => {
    const doc = parseAgentMarkdown(AGENT_MD);
    doc.extra = { color: 'edb449', steps: 12 };
    const again = parseAgentMarkdown(serializeAgentMarkdown(doc));
    expect(again.extra).toEqual({ color: 'edb449', steps: 12 });
  });

  test('description with a newline or double spaces is quoted instead of folded', () => {
    const doc = parseAgentMarkdown(AGENT_MD);
    doc.description = 'line one\nline two';
    const emitted = serializeAgentMarkdown(doc);
    expect(emitted).toContain('description: "line one\\nline two"');
    expect(parseAgentMarkdown(emitted).description).toBe('line one\nline two');
  });

  test('frontmatter model is a first-class field (not extra) and round trips', () => {
    const withModel = AGENT_MD.replace('mode: subagent\n', 'mode: subagent\nmodel: magpie/auto/glm-5.3\n');
    const doc = parseAgentMarkdown(withModel);
    expect(doc.model).toBe('magpie/auto/glm-5.3');
    expect(doc.extra).toEqual({});
    const emitted = serializeAgentMarkdown(doc);
    expect(emitted).toContain('mode: subagent\nmodel: magpie/auto/glm-5.3\npermissions:');
    expect(parseAgentMarkdown(emitted).model).toBe('magpie/auto/glm-5.3');
    // Empty model emits no model line and stays empty after parsing.
    const bare = parseAgentMarkdown(AGENT_MD);
    expect(bare.model).toBe('');
    expect(serializeAgentMarkdown(bare)).not.toContain('model:');
  });

  test('agent without permissions or bot-meta still parses', () => {
    const doc = parseAgentMarkdown('---\ndescription: Explorer\nmode: subagent\n---\n# Explorer\n');
    expect(doc.permissions).toEqual([]);
    expect(doc.meta).toBeNull();
    expect(doc.body).toBe('# Explorer');
    expect(parseFrontmatter('no frontmatter')).toBeNull();
    expect(agentSummary(null)).toEqual({ description: '', mode: '' });
    expect(agentSummary('---\ndescription: 全局代理\nmode: primary\n---\nx')).toEqual({ description: '全局代理', mode: 'primary' });
  });
});

describe('rule files and generated body sections', () => {
  test('parseRuleMarkdown reads the first H1 as title and the rest as content', () => {
    expect(parseRuleMarkdown('zh-output', '# 中文输出\n\n所有输出使用中文。\n')).toEqual({
      id: 'zh-output',
      title: '中文输出',
      content: '所有输出使用中文。',
    });
    expect(parseRuleMarkdown('plain', '没有标题的规则正文\n')).toEqual({
      id: 'plain',
      title: 'plain',
      content: '没有标题的规则正文',
    });
  });

  test('composeAgentBody regenerates 职责/边界/规则 and keeps the other sections', () => {
    const body = '# 你：测试工程师（team/tester）\n\n## 职责\n旧职责\n\n## 工作方式\n- 保留我\n\n## 输出格式\n- 旧输出格式\n\n## 规则\n### 旧规则\n旧内容';
    const next = composeAgentBody({
      body,
      duty: '写测试与回归',
      duties: ['补用例', '跑测试'],
      boundaries: ['只改测试目录'],
      rules: [{ id: 'zh-output', title: '中文输出', content: '所有输出使用中文。' }],
    });
    expect(next).toBe(
      [
        '# 你：测试工程师（team/tester）',
        '',
        '## 职责',
        '写测试与回归',
        '- 补用例',
        '- 跑测试',
        '',
        '## 边界',
        '- 只改测试目录',
        '',
        '## 规则',
        '### 中文输出（zh-output）',
        '所有输出使用中文。',
        '',
        '## 工作方式',
        '- 保留我',
        '',
        '## 输出格式',
        '- 旧输出格式',
      ].join('\n'),
    );
    // Empty boundaries/rules drop their sections; re-running is idempotent.
    const minimal = composeAgentBody({ body: next, duty: '写测试与回归', duties: [], boundaries: [], rules: [] });
    expect(minimal).not.toContain('## 边界');
    expect(minimal).not.toContain('## 规则');
    expect(composeAgentBody({ body: minimal, duty: '写测试与回归', duties: [], boundaries: [], rules: [] })).toBe(minimal);
  });
});

describe('permissionsFor matches the nine P1 role templates', () => {
  test('orchestrator: primary allows subagents', () => {
    expect(permissionsFor('primary', [], [])).toEqual([{ action: 'subagent', resource: '*', effect: 'allow' }]);
  });
  test('read-only roles deny edit everywhere', () => {
    for (const role of ['planner', 'architect', 'investigator', 'reviewer']) {
      expect(permissionsFor('subagent', ['deny-edit'], [])).toEqual([{ action: 'edit', resource: '*', effect: 'deny' }]);
      expect(role.length).toBeGreaterThan(0);
    }
  });
  test('tester: edit only test/** and docs/testing/**, skills allow-listed', () => {
    expect(permissionsFor('subagent', ['edit-tests-only'], ['tdd', 'test-submission-report'])).toEqual([
      { action: 'edit', resource: '*', effect: 'deny' },
      { action: 'edit', resource: 'test/**', effect: 'allow' },
      { action: 'edit', resource: 'docs/testing/**', effect: 'allow' },
      { action: 'skill', resource: 'tdd', effect: 'allow' },
      { action: 'skill', resource: 'test-submission-report', effect: 'allow' },
    ]);
  });
  test('deployer: deny-edit + shell ask', () => {
    expect(permissionsFor('subagent', ['deny-edit', 'shell-ask'], [])).toEqual([
      { action: 'edit', resource: '*', effect: 'deny' },
      { action: 'shell', resource: '*', effect: 'ask' },
    ]);
  });
  test('frontend/backend: allow own skills', () => {
    expect(permissionsFor('subagent', ['allow-own-skill'], ['tdd'])).toEqual([
      { action: 'skill', resource: 'tdd', effect: 'allow' },
    ]);
    expect(permissionsFor('subagent', ['allow-own-skill'], [])).toEqual([]);
  });
});

describe('JSONC config catalog', () => {
  test('parseJsonc strips comments and trailing commas but keeps string content', () => {
    const text = `{
      // line comment
      "model": "deepseek/v4#fast",
      "note": "a // not a comment",
      /* block comment */
      "mcp": {
        "servers": {
          "codegraph": { "type": "local", "command": ["codegraph", "--x"] },
          "magpie": { "type": "remote", "url": "https://example.test/mcp" },
        },
      },
      "list": ["a", "b",],
    }`;
    expect(parseJsonc(text)).toEqual({
      model: 'deepseek/v4#fast',
      note: 'a // not a comment',
      mcp: {
        servers: {
          codegraph: { type: 'local', command: ['codegraph', '--x'] },
          magpie: { type: 'remote', url: 'https://example.test/mcp' },
        },
      },
      list: ['a', 'b'],
    });
  });

  test('catalogFromConfig reads model and mcp.servers', () => {
    expect(
      catalogFromConfig({
        model: 'provider/model#variant',
        mcp: { servers: { codegraph: { type: 'local' }, playwright: { type: 'local' } } },
      }),
    ).toEqual({
      model: 'provider/model#variant',
      models: ['provider/model#variant'],
      mcps: [
        { name: 'codegraph', type: 'local' },
        { name: 'playwright', type: 'local' },
      ],
    });
    expect(catalogFromConfig(null)).toEqual({ mcps: [], model: '', models: [] });
    expect(catalogFromConfig({})).toEqual({ mcps: [], model: '', models: [] });
  });

  test('catalogFromConfig lists provider models with the global default first', () => {
    expect(
      catalogFromConfig({
        model: 'magpie/group/stable-dp-v4.1-flash',
        providers: {
          ccswitch: {
            models: { 'deepseek-v4.1-flash': { modelID: 'deepseek-v4.1-flash' } },
          },
          'local-llm': {
            models: { 'glm-5.2': { modelID: 'glm-5.2' }, 'deepseek-v4.1-flash': { modelID: 'deepseek-v4.1-flash' } },
          },
          magpie: { name: 'magpie' },
        },
      }).models,
    ).toEqual([
      'magpie/group/stable-dp-v4.1-flash',
      'ccswitch/deepseek-v4.1-flash',
      'local-llm/glm-5.2',
      'local-llm/deepseek-v4.1-flash',
    ]);
  });
});

test('parseYaml returns typed values usable by the emitter', () => {
  const value: YamlValue = parseYaml('a: 1\nb: [x, y]\n');
  expect(value).toEqual({ a: 1, b: ['x', 'y'] });
  const doc: AgentDoc = parseAgentMarkdown('---\n---\nbody');
  expect(doc.description).toBe('');
});
describe('default team scaffold', () => {
  test('ships a generic roster of the orchestrator and nine roles with three flows', () => {
    const team = defaultTeamScaffold('demo-repo').team;
    expect(team.version).toBe(SCAFFOLD_VERSION);
    expect(team.project.name).toBe('demo-repo');
    expect(team.orchestrator.agent).toBe('team/orchestrator');
    expect(team.roles.map((role) => role.id)).toEqual([
      'planner',
      'architect',
      'prototyper',
      'frontend',
      'backend',
      'tester',
      'investigator',
      'reviewer',
      'deployer',
    ]);
    expect(Object.keys(team.flows)).toEqual(['requirement', 'task', 'bug']);
    for (const flow of Object.values(team.flows)) {
      for (const step of flow.steps) {
        expect(team.roles.some((role) => role.id === step.role)).toBe(true);
      }
    }
    expect(team.fallback_policy.marker).toContain('{role}');
    const prototyper = team.roles.find((role) => role.id === 'prototyper')!;
    expect(prototyper.fallback).toBe('frontend');
    expect(prototyper.constraints).toEqual(['deny-edit']);
    expect(prototyper.mcps).toEqual(['magpie-artifacts', 'playwright']);
    expect(team.flows.task.steps.map((step) => step.role)).toContain('prototyper');
    expect(team.flows.requirement.steps.map((step) => step.role)).toContain('prototyper');
  });
  test('writes team.yaml, ten templates and ten live agents that parse back consistently', () => {
    const scaffold = defaultTeamScaffold('demo-repo');
    const slots = slotsFrom(scaffold.team);
    expect(scaffold.files.map((file) => file.rel)).toEqual([
      '.ocgi/team.yaml',
      '.ocgi/deploy.yaml',
      ...Object.keys(SCAFFOLD_RULE_FILES).sort().map((id) => `.ocgi/rules/${id}.md`),
      ...slots.flatMap((slot) => [slot.templateRel, slot.liveRel]),
    ]);
    expect(scaffold.files).toHaveLength(32);
    expect(scaffold.files.find((file) => file.rel === '.ocgi/deploy.yaml')!.content).toBe(SCAFFOLD_DEPLOY_YAML);
    expect(toTeamDoc(parseYaml(scaffold.files[0].content))).toEqual(scaffold.team);
    for (const slot of slots) {
      const template = scaffold.files.find((file) => file.rel === slot.templateRel);
      const live = scaffold.files.find((file) => file.rel === slot.liveRel);
      expect(template && live).toBeTruthy();
      expect(live!.content).toBe(template!.content);
      const doc = parseAgentMarkdown(template!.content);
      const chief = slot.kind === 'orchestrator';
      const skills = chief ? ['software-factory', 'ask-matt', 'implement-spec', 'retro', 'triage'] : slot.skills;
      const mcps = chief ? ['codegraph'] : slot.mcps;
      expect(doc.mode).toBe(slot.mode);
      expect(doc.model).toBe(slot.model);
      expect(doc.meta).toEqual({
        role: slot.id,
        title: slot.title,
        skills,
        mcps,
        rules: slot.rules,
        fallback: slot.fallback,
        template: slot.templateRel,
      });
      expect(doc.permissions).toEqual(permissionsFor(slot.mode, slot.constraints, skills));
      expect(doc.body.length).toBeGreaterThan(80);
    }
    const chiefDoc = parseAgentMarkdown(scaffold.files.find((file) => file.rel === slots[0].templateRel)!.content);
    expect(chiefDoc.mode).toBe('primary');
    expect(chiefDoc.permissions).toEqual([{ action: 'subagent', resource: '*', effect: 'allow' }]);
    expect(chiefDoc.body).toContain('原型门禁');
    expect(chiefDoc.body).toContain('确认卡');
    const tester = scaffold.team.roles.find((role) => role.id === 'tester')!;
    expect(tester.constraints).toEqual(['edit-tests-only']);
    expect(scaffold.team.roles.find((role) => role.id === 'deployer')!.constraints).toEqual(['deny-edit', 'shell-ask']);
  });
  test('ships a layered default model for every bot', () => {
    const team = defaultTeamScaffold('demo-repo').team;
    const flagship = 'magpie/auto/glm-5.3';
    const flash = 'magpie/group/stable-dp-v4.1-flash';
    expect(team.orchestrator.model).toBe(flagship);
    const expected: Record<string, string> = {
      planner: flagship,
      architect: flagship,
      prototyper: flagship,
      investigator: flagship,
      reviewer: flagship,
      frontend: flash,
      backend: flash,
      tester: flash,
      deployer: flash,
    };
    for (const role of team.roles) expect(role.model).toBe(expected[role.id]);
  });
});

describe('default-team scaffold upgrade', () => {
  const scaffold = defaultTeamScaffold('demo-repo');
  const scaffoldTemplates = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const slot of slotsFrom(scaffold.team)) {
      out[slot.id] = scaffold.files.find((file) => file.rel === slot.templateRel)!.content;
    }
    return out;
  };
  const legacyProject = (): { team: TeamDoc; templates: Record<string, string | null> } => {
    const team = JSON.parse(JSON.stringify(scaffold.team)) as TeamDoc;
    team.version = 1;
    team.roles = team.roles
      .filter((role) => role.id === 'planner')
      .map((role) => ({ ...role, duty: '项目自己的规划职责' }));
    team.roles.push({
      id: 'custom-bot',
      title: '自定义角色',
      mode: 'subagent',
      duty: '项目自加的角色',
      duties: [],
      boundaries: [],
      skills: [],
      mcps: [],
      rules: [],
      fallback: 'orchestrator',
      constraints: [],
    });
    team.conventions = { ...team.conventions, output_language: 'en' };
    const all = scaffoldTemplates();
    // The orchestrator template and planner template were customised by the project.
    const templates: Record<string, string | null> = {
      orchestrator: all.orchestrator.replace('主理人', '项目主理人'),
      planner: all.planner.replace('规划师', '项目规划师'),
      'custom-bot': '# custom\n',
    };
    return { team, templates };
  };

  test('built-in default team carries the current scaffold version', () => {
    expect(scaffold.team.version).toBe(SCAFFOLD_VERSION);
    expect(SCAFFOLD_VERSION).toBeGreaterThan(1);
  });

  test('plans added, changed, custom and config items against an older project', () => {
    const { team, templates } = legacyProject();
    const plan = planScaffoldUpgrade(team, templates, scaffold);
    expect(plan.fromVersion).toBe(1);
    expect(plan.toVersion).toBe(SCAFFOLD_VERSION);
    const byId = (id: string) => plan.items.find((item) => item.id === id)!;
    expect(byId('planner').status).toBe('changed');
    expect(byId('planner').defaultAdopt).toBe(false);
    expect(byId('planner').projectText).toContain('项目规划师');
    expect(byId('planner').scaffoldText).toBe(scaffoldTemplates().planner);
    expect(byId('orchestrator').status).toBe('changed');
    expect(byId('orchestrator').defaultAdopt).toBe(false);
    expect(byId('prototyper').status).toBe('added');
    expect(byId('prototyper').defaultAdopt).toBe(true);
    expect(byId('prototyper').projectText).toBeNull();
    expect(byId('custom-bot').status).toBe('custom');
    expect(byId('custom-bot').defaultAdopt).toBe(false);
    expect(byId('@config').status).toBe('changed');
    expect(byId('@config').defaultAdopt).toBe(false);
    // Rule files and deploy.yaml are missing in the legacy project -> all added.
    expect(byId('rule/zh-output').status).toBe('added');
    expect(byId('rule/zh-output').defaultAdopt).toBe(true);
    expect(byId('rule/zh-output').kind).toBe('rule');
    expect(byId('rule/zh-output').projectText).toBeNull();
    expect(byId('@deploy').status).toBe('added');
    expect(byId('@deploy').kind).toBe('deploy');
    expect(plan.adoptable).toBe(22); // orchestrator + planner + 8 roles + 10 rules + deploy + config
  });

  test('an up-to-date project reports no adoptable items', () => {
    const all = scaffoldTemplates();
    const rules: Record<string, string | null> = {};
    for (const [id, content] of Object.entries(SCAFFOLD_RULE_FILES)) rules[id] = content;
    const plan = planScaffoldUpgrade(scaffold.team, all, scaffold, rules, SCAFFOLD_DEPLOY_YAML);
    expect(plan.adoptable).toBe(0);
    expect(plan.items.every((item) => item.status === 'unchanged')).toBe(true);
  });

  test('a custom rule file is kept and not adoptable', () => {
    const rules: Record<string, string | null> = {};
    for (const [id, content] of Object.entries(SCAFFOLD_RULE_FILES)) rules[id] = content;
    rules['zh-output'] = '# 中文输出\n项目自己的措辞\n';
    rules['project-extra'] = '# 项目自加规则\n只在本项目生效\n';
    const plan = planScaffoldUpgrade(scaffold.team, scaffoldTemplates(), scaffold, rules, SCAFFOLD_DEPLOY_YAML);
    const byId = (id: string) => plan.items.find((item) => item.id === id)!;
    expect(byId('rule/zh-output').status).toBe('changed');
    expect(byId('rule/zh-output').defaultAdopt).toBe(false);
    expect(byId('rule/zh-output').projectText).toContain('项目自己的措辞');
    expect(byId('rule/project-extra').status).toBe('custom');
    expect(byId('rule/project-extra').defaultAdopt).toBe(false);
  });

  test('applying an upgrade adopts only selected items and preserves custom roles', () => {
    const { team, templates } = legacyProject();
    const result = applyScaffoldUpgrade(team, scaffold, ['prototyper', '@config']);
    expect(result.team.version).toBe(SCAFFOLD_VERSION);
    expect(result.files.map((file) => file.rel)).toEqual([
      '.ocgi/templates/prototyper.md',
      '.opencode/agents/team/prototyper.md',
      '.ocgi/team.yaml',
    ]);
    const prototyper = result.team.roles.find((role) => role.id === 'prototyper')!;
    expect(prototyper).toEqual(scaffold.team.roles.find((role) => role.id === 'prototyper')!);
    // Unselected planner keeps the project's own duty.
    expect(result.team.roles.find((role) => role.id === 'planner')!.duty).toBe('项目自己的规划职责');
    // Custom role is never touched.
    expect(result.team.roles.find((role) => role.id === 'custom-bot')!.title).toBe('自定义角色');
    // Config was selected.
    expect(result.team.conventions).toEqual(scaffold.team.conventions);
    expect(result.team.flows).toEqual(scaffold.team.flows);
    // Team yaml parses back to the merged team and the prototyper template is written.
    const teamFile = result.files.find((file) => file.rel === '.ocgi/team.yaml')!;
    expect(toTeamDoc(parseYaml(teamFile.content))).toEqual(result.team);
    expect(result.files.find((file) => file.rel === '.ocgi/templates/prototyper.md')!.content).toBe(
      templates.prototyper ?? scaffoldTemplates().prototyper,
    );
  });

  test('a model difference marks the role as changed and adopting copies the model', () => {
    const team = JSON.parse(JSON.stringify(scaffold.team)) as TeamDoc;
    team.roles[0].model = 'local-llm/glm-5.2';
    const all = scaffoldTemplates();
    const rules: Record<string, string | null> = {};
    for (const [id, content] of Object.entries(SCAFFOLD_RULE_FILES)) rules[id] = content;
    const plan = planScaffoldUpgrade(team, all, scaffold, rules, SCAFFOLD_DEPLOY_YAML);
    expect(plan.items.find((item) => item.id === 'planner')!.status).toBe('changed');
    expect(plan.adoptable).toBe(1);
    const result = applyScaffoldUpgrade(team, scaffold, ['planner']);
    expect(result.team.roles.find((role) => role.id === 'planner')!.model).toBe(scaffold.team.roles.find((role) => role.id === 'planner')!.model);
    const teamFile = result.files.find((file) => file.rel === '.ocgi/team.yaml')!;
    expect(toTeamDoc(parseYaml(teamFile.content))).toEqual(result.team);
  });

  test('applying selected rule and deploy items writes their files', () => {
    const { team } = legacyProject();
    const result = applyScaffoldUpgrade(team, scaffold, ['rule/zh-output', '@deploy']);
    expect(result.files.map((file) => file.rel)).toEqual([
      '.ocgi/rules/zh-output.md',
      '.ocgi/deploy.yaml',
      '.ocgi/team.yaml',
    ]);
    expect(result.files.find((file) => file.rel === '.ocgi/rules/zh-output.md')!.content).toBe(SCAFFOLD_RULE_FILES['zh-output']);
    expect(result.files.find((file) => file.rel === '.ocgi/deploy.yaml')!.content).toBe(SCAFFOLD_DEPLOY_YAML);
  });

  test('built-in defaults come from the repo .opencode live bots and .ocgi/team.yaml', async () => {
    const repoRoot = path.resolve(import.meta.dir, '..', '..');
    const built = defaultTeamScaffold('demo-repo');
    for (const slot of slotsFrom(built.team)) {
      const live = await Bun.file(path.join(repoRoot, '.opencode', 'agents', 'team', `${slot.id}.md`)).text();
      expect(built.files.find((file) => file.rel === slot.liveRel)!.content).toBe(live);
      expect(built.files.find((file) => file.rel === slot.templateRel)!.content).toBe(live);
    }
    const raw = await Bun.file(path.join(repoRoot, '.ocgi', 'team.yaml')).text();
    const version = Number(/^version:\s*(\d+)/m.exec(raw)![1]);
    expect(SCAFFOLD_VERSION).toBe(version);
  });

  test('panel/scaffold-data.ts is in sync with .ocgi + .opencode', () => {
    const run = Bun.spawnSync({
      cmd: ['bun', 'scripts/embed-scaffold.ts', '--check'],
      cwd: path.resolve(import.meta.dir, '..'),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(run.stderr.toString()).toBe('');
    expect(run.exitCode).toBe(0);
  });

  test('applying without a selection keeps the roster and only bumps the version', () => {
    const { team } = legacyProject();
    const result = applyScaffoldUpgrade(team, scaffold, []);
    expect(result.files.map((file) => file.rel)).toEqual(['.ocgi/team.yaml']);
    expect(result.team.version).toBe(SCAFFOLD_VERSION);
    expect(result.team.roles.map((role) => role.id)).toEqual(['planner', 'custom-bot']);
    expect(result.team.roles.find((role) => role.id === 'planner')!.duty).toBe('项目自己的规划职责');
    expect(result.team.conventions.output_language).toBe('en');
  });
});
