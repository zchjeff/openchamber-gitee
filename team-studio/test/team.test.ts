// Unit tests for the Bot Studio pure logic module (panel/team.ts):
// YAML subset round trip on a .ocgi/team.yaml shape, agent markdown
// round trip (frontmatter + bot-meta), permissions mapping for the nine
// role templates, roster slots and the JSONC catalog reader.
import { describe, expect, test } from 'bun:test';
import {
  agentSummary,
  catalogFromConfig,
  defaultTeam,
  defaultTeamScaffold,
  liveAgentPath,
  parseAgentMarkdown,
  parseFrontmatter,
  parseJsonc,
  parseYaml,
  permissionsFor,
  serializeAgentMarkdown,
  slotsFrom,
  teamToYaml,
  toTeamDoc,
  type AgentDoc,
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
    expect(emitted).toContain('<!-- bot-meta\nrole: backend\ntitle: 后端工程师（Java）\nskills: [tdd]\nmcps: [codegraph, dbx]\nfallback: orchestrator\ntemplate: .ocgi/templates/backend.md\n-->');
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
      mcps: [
        { name: 'codegraph', type: 'local' },
        { name: 'playwright', type: 'local' },
      ],
    });
    expect(catalogFromConfig(null)).toEqual({ mcps: [], model: '' });
    expect(catalogFromConfig({})).toEqual({ mcps: [], model: '' });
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
    const team = defaultTeam('demo-repo');
    expect(team.version).toBe(1);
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
      ...slots.flatMap((slot) => [slot.templateRel, slot.liveRel]),
    ]);
    expect(scaffold.files).toHaveLength(21);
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
      expect(doc.meta).toEqual({
        role: slot.id,
        title: slot.title,
        skills,
        mcps,
        fallback: slot.fallback,
        template: slot.templateRel,
      });
      expect(doc.permissions).toEqual(permissionsFor(slot.mode, slot.constraints, skills));
      expect(doc.body.length).toBeGreaterThan(80);
    }
    const chiefDoc = parseAgentMarkdown(scaffold.files[1].content);
    expect(chiefDoc.mode).toBe('primary');
    expect(chiefDoc.permissions).toEqual([{ action: 'subagent', resource: '*', effect: 'allow' }]);
    expect(chiefDoc.body).toContain('原型门禁');
    expect(chiefDoc.body).toContain('确认卡');
    const tester = scaffold.team.roles.find((role) => role.id === 'tester')!;
    expect(tester.constraints).toEqual(['edit-tests-only']);
    expect(scaffold.team.roles.find((role) => role.id === 'deployer')!.constraints).toEqual(['deny-edit', 'shell-ask']);
  });
});
