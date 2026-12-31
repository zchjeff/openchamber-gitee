// Pure logic for the Bot Studio panel (no DOM, no host bridge):
// - a YAML subset parser/emitter sufficient for .ocgi/team.yaml and agent frontmatter
// - the .ocgi/team.yaml model (TeamDoc) with defaults and canonical re-emission
// - OpenCode agent markdown (frontmatter + trailing bot-meta comment) parse/serialize
// - role constraint -> permissions mapping (last matching rule wins in OpenCode)
// - agent file paths for the team roster
// - JSONC parsing for ~/.config/opencode/opencode.json (resource catalog)
// Unit tests import this module directly (bun test).

export type YamlScalar = string | number | boolean | null;
export type YamlValue = YamlScalar | YamlValue[] | { [key: string]: YamlValue };

export type Permission = { action: string; resource: string; effect: string };

export type RoleMeta = {
  id: string;
  title: string;
  mode: string;
  duty: string;
  skills: string[];
  mcps: string[];
  fallback: string;
  constraints: string[];
};

export type OrchestratorMeta = {
  agent: string;
  title: string;
  template: string;
  duty: string;
  fallback: string;
};

export type FlowStep = { role: string; action: string };

export type FlowDef = {
  label: string;
  issue_type_prefix: string;
  command: string;
  steps: FlowStep[];
};

export type FallbackPolicy = { default: string; marker: string; notes: string[] };

export type TeamDoc = {
  version: number;
  project: Record<string, string>;
  conventions: Record<string, string>;
  orchestrator: OrchestratorMeta;
  roles: RoleMeta[];
  fallback_policy: FallbackPolicy;
  flows: Record<string, FlowDef>;
};

export type BotSlot = {
  id: string;
  kind: 'orchestrator' | 'role';
  agentId: string;
  title: string;
  mode: string;
  duty: string;
  skills: string[];
  mcps: string[];
  fallback: string;
  constraints: string[];
  liveRel: string;
  templateRel: string;
};

export type AgentMetaDoc = {
  role: string;
  title: string;
  skills: string[];
  mcps: string[];
  fallback: string;
  template: string;
};

export type AgentDoc = {
  description: string;
  mode: string;
  permissions: Permission[];
  extra: Record<string, YamlValue>;
  body: string;
  meta: AgentMetaDoc | null;
};

export const str = (value: YamlValue | undefined, fallback = ''): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
};

export const strList = (value: YamlValue | undefined): string[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item)).filter((item) => item !== '');
};

const strMap = (value: YamlValue | undefined): Record<string, string> => {
  const out: Record<string, string> = {};
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, item] of Object.entries(value)) out[key] = str(item);
  }
  return out;
};

const isRecord = (value: YamlValue | undefined): value is { [key: string]: YamlValue } =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// ---------------------------------------------------------------------------
// YAML subset parser
// ---------------------------------------------------------------------------

const indentOf = (line: string): number => line.length - line.trimStart().length;
const isSeqLine = (text: string): boolean => text === '-' || text.startsWith('- ');
const isBlockHeader = (text: string): boolean => /^[>|][+-]?$/.test(text);

const splitKey = (text: string): [string, string] | null => {
  const plain = /^([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/.exec(text);
  if (plain) return [plain[1], (plain[2] ?? '').trim()];
  const quoted = /^"([^"]*)":(?:[ \t]+(.*))?$/.exec(text);
  if (quoted) return [quoted[1], (quoted[2] ?? '').trim()];
  return null;
};

const parseFlowSeq = (inner: string): YamlScalar[] => {
  const out: YamlScalar[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  const flush = (): void => {
    const text = cur.trim();
    cur = '';
    if (text !== '') out.push(parseScalar(text));
  };
  for (let index = 0; index < inner.length; index += 1) {
    const ch = inner[index];
    if (quote === '"') {
      cur += ch;
      if (ch === '\\' && index + 1 < inner.length) {
        cur += inner[index + 1];
        index += 1;
      } else if (ch === '"') {
        quote = null;
      }
      continue;
    }
    if (quote === "'") {
      cur += ch;
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === ',') {
      flush();
      continue;
    }
    cur += ch;
  }
  flush();
  return out;
};

const parseScalar = (input: string): YamlScalar => {
  const text = input.trim();
  if (text === '') return null;
  if (text.startsWith('[') && text.endsWith(']')) return parseFlowSeq(text.slice(1, -1));
  if (text.startsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.startsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
  const hash = text.search(/\s#/);
  const plain = (hash >= 0 ? text.slice(0, hash) : text).trim();
  if (plain === 'true') return true;
  if (plain === 'false') return false;
  if (plain === 'null' || plain === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(plain)) return Number(plain);
  return plain;
};

class YamlParser {
  pos = 0;

  constructor(private readonly lines: string[]) {}

  private peek(): { indent: number; text: string } | null {
    while (this.pos < this.lines.length) {
      const line = this.lines[this.pos];
      const text = line.trim();
      if (text === '' || text.startsWith('#')) {
        this.pos += 1;
        continue;
      }
      return { indent: indentOf(line), text };
    }
    return null;
  }

  parseDocument(): YamlValue {
    const first = this.peek();
    if (!first) return null;
    return this.parseBlock(first.indent);
  }

  private parseBlock(indent: number): YamlValue {
    const first = this.peek();
    if (!first || first.indent < indent) return null;
    if (isSeqLine(first.text)) return this.parseSeq(first.indent);
    return this.parseMap(first.indent);
  }

  private parseSeq(indent: number): YamlValue[] {
    const out: YamlValue[] = [];
    for (;;) {
      const line = this.peek();
      if (!line || line.indent !== indent || !isSeqLine(line.text)) break;
      this.pos += 1;
      const after = line.text === '-' ? '' : line.text.slice(1).trimStart();
      const childIndent = indent + 2;
      if (after === '') {
        const next = this.peek();
        out.push(next && next.indent > indent ? this.parseBlock(next.indent) : null);
      } else if (isBlockHeader(after)) {
        out.push(this.parseBlockScalar(indent, after));
      } else {
        const kv = splitKey(after);
        if (!kv) {
          out.push(parseScalar(after));
          continue;
        }
        const obj: Record<string, YamlValue> = {};
        this.parseEntry(obj, kv[0], kv[1], childIndent);
        for (;;) {
          const next = this.peek();
          if (!next || next.indent !== childIndent || isSeqLine(next.text)) break;
          const kv2 = splitKey(next.text);
          if (!kv2) break;
          this.pos += 1;
          this.parseEntry(obj, kv2[0], kv2[1], childIndent);
        }
        out.push(obj);
      }
    }
    return out;
  }

  private parseMap(indent: number): Record<string, YamlValue> {
    const obj: Record<string, YamlValue> = {};
    for (;;) {
      const line = this.peek();
      if (!line || line.indent !== indent || isSeqLine(line.text)) break;
      const kv = splitKey(line.text);
      if (!kv) throw new Error(`无法解析行 ${this.pos + 1}：${line.text}`);
      this.pos += 1;
      this.parseEntry(obj, kv[0], kv[1], indent);
    }
    return obj;
  }

  private parseEntry(obj: Record<string, YamlValue>, key: string, rest: string, indent: number): void {
    if (rest === '') {
      const next = this.peek();
      if (next && next.indent > indent) obj[key] = this.parseBlock(next.indent);
      else if (next && next.indent === indent && isSeqLine(next.text)) obj[key] = this.parseSeq(indent);
      else obj[key] = null;
      return;
    }
    if (isBlockHeader(rest)) {
      obj[key] = this.parseBlockScalar(indent, rest);
      return;
    }
    obj[key] = parseScalar(rest);
  }

  private parseBlockScalar(parentIndent: number, header: string): string {
    const literal = header[0] === '|';
    const strip = header.includes('-');
    const collected: { blank: boolean; text: string }[] = [];
    let blockIndent: number | null = null;
    let index = this.pos;
    for (; index < this.lines.length; index += 1) {
      const raw = this.lines[index];
      if (raw.trim() === '') {
        collected.push({ blank: true, text: '' });
        continue;
      }
      const indent = indentOf(raw);
      if (indent <= parentIndent) break;
      if (blockIndent === null) blockIndent = indent;
      collected.push({ blank: false, text: raw.slice(blockIndent) });
    }
    this.pos = index;
    while (collected.length > 0 && collected[collected.length - 1].blank) collected.pop();
    if (literal) {
      const body = collected.map((item) => item.text).join('\n');
      return strip ? body : `${body}\n`;
    }
    const paragraphs: string[] = [];
    let current: string[] = [];
    for (const item of collected) {
      if (item.blank) {
        if (current.length > 0) {
          paragraphs.push(current.join(' '));
          current = [];
        }
      } else {
        current.push(item.text);
      }
    }
    if (current.length > 0) paragraphs.push(current.join(' '));
    const body = paragraphs.join('\n');
    return strip ? body : `${body}\n`;
  }
}

export function parseYaml(text: string): YamlValue {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    if (/^\t/.test(line)) throw new Error('YAML 缩进不能使用 Tab');
  }
  return new YamlParser(lines).parseDocument();
}

// ---------------------------------------------------------------------------
// YAML subset emitter
// ---------------------------------------------------------------------------

const plainSafe = (value: string): boolean => {
  if (value === '' || value !== value.trim()) return false;
  if (/[\n\r\t]/.test(value)) return false;
  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(value)) return false;
  if (/:(\s|$)/.test(value)) return false;
  if (/\s#/.test(value)) return false;
  if (value.endsWith(':')) return false;
  return true;
};

const inlineScalar = (value: YamlValue | undefined): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  const text = String(value);
  return plainSafe(text) ? text : JSON.stringify(text);
};

const inlineSeq = (items: YamlValue[]): string => `[${items.map((item) => inlineScalar(item)).join(', ')}]`;

const emitEntries = (obj: Record<string, YamlValue>, indent: number, out: string[]): void => {
  const pad = ' '.repeat(indent);
  for (const [key, value] of Object.entries(obj)) {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        out.push(`${pad}${key}: []`);
      } else if (value.every((item) => item === null || typeof item !== 'object') && inlineSeq(value).length + indent + key.length + 2 <= 80) {
        out.push(`${pad}${key}: ${inlineSeq(value)}`);
      } else if (value.every((item) => item === null || typeof item !== 'object')) {
        out.push(`${pad}${key}:`);
        for (const item of value) out.push(`${pad}  - ${inlineScalar(item)}`);
      } else {
        out.push(`${pad}${key}:`);
        for (const item of value) {
          if (isRecord(item as YamlValue)) {
            const entries = Object.entries(item as Record<string, YamlValue>);
            entries.forEach(([childKey, childValue], index) => {
              const prefix = index === 0 ? `${pad}  - ` : `${pad}    `;
              if (Array.isArray(childValue) && childValue.every((x) => x === null || typeof x !== 'object')) {
                out.push(`${prefix}${childKey}: ${inlineSeq(childValue)}`);
              } else if (isRecord(childValue)) {
                out.push(`${prefix}${childKey}:`);
                emitEntries(childValue, indent + 6, out);
              } else {
                out.push(`${prefix}${childKey}: ${inlineScalar(childValue)}`);
              }
            });
          } else {
            out.push(`${pad}  - ${inlineScalar(item)}`);
          }
        }
      }
    } else if (isRecord(value)) {
      if (Object.keys(value).length === 0) out.push(`${pad}${key}: {}`);
      else {
        out.push(`${pad}${key}:`);
        emitEntries(value, indent + 2, out);
      }
    } else {
      out.push(`${pad}${key}: ${inlineScalar(value)}`);
    }
  }
};

// ---------------------------------------------------------------------------
// .ocgi/team.yaml model
// ---------------------------------------------------------------------------

export function toTeamDoc(value: YamlValue): TeamDoc {
  if (!isRecord(value)) throw new Error('.ocgi/team.yaml 顶层必须是映射');
  const rolesRaw = value.roles;
  if (!Array.isArray(rolesRaw) || rolesRaw.length === 0) throw new Error('.ocgi/team.yaml 缺少 roles 列表');
  const orchRaw = isRecord(value.orchestrator) ? value.orchestrator : {};
  const flowsRaw = isRecord(value.flows) ? value.flows : {};
  const flows: Record<string, FlowDef> = {};
  for (const [key, raw] of Object.entries(flowsRaw)) {
    if (!isRecord(raw)) continue;
    const steps: FlowStep[] = Array.isArray(raw.steps)
      ? raw.steps
          .map((step) => {
            const item = isRecord(step) ? step : {};
            return { role: str(item.role), action: str(item.action) };
          })
          .filter((step) => step.role !== '')
      : [];
    flows[key] = {
      label: str(raw.label, key),
      issue_type_prefix: str(raw.issue_type_prefix),
      command: str(raw.command),
      steps,
    };
  }
  const fpRaw = isRecord(value.fallback_policy) ? value.fallback_policy : {};
  const version = typeof value.version === 'number' ? value.version : Number(str(value.version, '1'));
  return {
    version: Number.isFinite(version) && version > 0 ? version : 1,
    project: strMap(value.project),
    conventions: strMap(value.conventions),
    orchestrator: {
      agent: str(orchRaw.agent, 'team/orchestrator'),
      title: str(orchRaw.title, '主理人'),
      template: str(orchRaw.template, '.ocgi/templates/orchestrator.md'),
      duty: str(orchRaw.duty).trim(),
      fallback: str(orchRaw.fallback, 'build'),
    },
    roles: rolesRaw.map((raw, index) => {
      const item = isRecord(raw) ? raw : {};
      const id = str(item.id, `role-${index + 1}`);
      return {
        id,
        title: str(item.title, id),
        mode: str(item.mode, 'subagent'),
        duty: str(item.duty).trim(),
        skills: strList(item.skills),
        mcps: strList(item.mcps),
        fallback: str(item.fallback, 'orchestrator'),
        constraints: strList(item.constraints),
      };
    }),
    fallback_policy: {
      default: str(fpRaw.default, 'orchestrator'),
      marker: str(fpRaw.marker, '本次降级：缺 {role} → {fallback}'),
      notes: strList(fpRaw.notes),
    },
    flows,
  };
}

const TEAM_YAML_HEADER = [
  '# .ocgi/team.yaml — 主理人团队名册（ocgi team 约定层）',
  '#',
  '# 约定层：本文件 + .ocgi/templates/（角色模板）+ .ocgi/deploy.yaml',
  '# 运行层：.opencode/agents/team/<id>.md（Bot Studio 面板从模板生成/编辑写入；OpenCode 热加载）',
  '# 入口：主理人 team/orchestrator（primary agent），按本文件做 roster 校验、分派与缺员降级',
  '# 每个 agent 文件尾部带 bot-meta HTML 注释（role/skills/mcps/fallback），供面板解析',
  '# 本文件由 Bot Studio 面板按固定结构重写；也可手改（保持以下键名与层级即可）',
].join('\n');

export function teamToYaml(doc: TeamDoc): string {
  const lines: string[] = [TEAM_YAML_HEADER];
  emitEntries(doc as unknown as Record<string, YamlValue>, 0, lines);
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Role constraints -> OpenCode permissions
// ---------------------------------------------------------------------------

export const KNOWN_CONSTRAINTS = ['deny-edit', 'edit-tests-only', 'shell-ask', 'allow-own-skill'];

export const CONSTRAINT_LABELS: Record<string, string> = {
  'deny-edit': '只读不改码（edit 全禁）',
  'edit-tests-only': '仅改测试（edit 限 test/** 与 docs/testing/**）',
  'shell-ask': 'shell 命令逐次确认',
  'allow-own-skill': '仅放行本角色技能',
};

export function permissionsFor(mode: string, constraints: string[], skills: string[]): Permission[] {
  const list: Permission[] = [];
  if (mode === 'primary') list.push({ action: 'subagent', resource: '*', effect: 'allow' });
  if (constraints.includes('deny-edit')) {
    list.push({ action: 'edit', resource: '*', effect: 'deny' });
  }
  if (constraints.includes('edit-tests-only')) {
    list.push({ action: 'edit', resource: '*', effect: 'deny' });
    list.push({ action: 'edit', resource: 'test/**', effect: 'allow' });
    list.push({ action: 'edit', resource: 'docs/testing/**', effect: 'allow' });
  }
  if (constraints.includes('shell-ask')) {
    list.push({ action: 'shell', resource: '*', effect: 'ask' });
  }
  // edit-tests-only roles (tester) also get their own skills allow-listed.
  if (constraints.includes('allow-own-skill') || constraints.includes('edit-tests-only')) {
    for (const skill of skills) list.push({ action: 'skill', resource: skill, effect: 'allow' });
  }
  return list;
}

// ---------------------------------------------------------------------------
// OpenCode agent markdown
// ---------------------------------------------------------------------------

export function parseFrontmatter(text: string): { data: Record<string, YamlValue>; body: string } | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[0] !== '---') return null;
  let close = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === '---') {
      close = index;
      break;
    }
  }
  if (close < 0) return null;
  const fmText = lines.slice(1, close).join('\n');
  const body = lines.slice(close + 1).join('\n');
  const data = fmText.trim() === '' ? {} : parseYaml(fmText);
  if (!isRecord(data)) return null;
  return { data, body };
}

export function parseAgentMarkdown(text: string): AgentDoc {
  const fm = parseFrontmatter(text);
  if (!fm) throw new Error('缺少 --- frontmatter ---');
  const data = fm.data;
  let body = fm.body;
  let meta: AgentMetaDoc | null = null;
  const marker = body.lastIndexOf('<!-- bot-meta');
  if (marker >= 0) {
    const tail = body.slice(marker);
    const end = tail.indexOf('-->');
    if (end > 0) {
      const inner = tail.slice('<!-- bot-meta'.length, end);
      const parsed = parseYaml(inner);
      if (isRecord(parsed)) {
        meta = {
          role: str(parsed.role),
          title: str(parsed.title),
          skills: strList(parsed.skills),
          mcps: strList(parsed.mcps),
          fallback: str(parsed.fallback),
          template: str(parsed.template),
        };
      }
      if (meta) body = body.slice(0, marker);
    }
  }
  const permissions: Permission[] = Array.isArray(data.permissions)
    ? data.permissions
        .map((raw) => {
          const item = isRecord(raw) ? raw : {};
          return { action: str(item.action), resource: str(item.resource), effect: str(item.effect) };
        })
        .filter((item) => item.action !== '' || item.resource !== '' || item.effect !== '')
    : [];
  const extra: Record<string, YamlValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === 'description' || key === 'mode' || key === 'permissions') continue;
    extra[key] = value;
  }
  return {
    description: str(data.description),
    mode: str(data.mode, 'subagent'),
    permissions,
    extra,
    body: body.trim(),
    meta,
  };
}

const wrapAtSpaces = (text: string, width: number): string[] => {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current === '') current = word;
    else if (current.length + 1 + word.length <= width) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  return lines;
};

export function serializeAgentMarkdown(doc: AgentDoc): string {
  const lines: string[] = ['---'];
  const description = doc.description.trim();
  const foldable = description !== '' && !description.includes('\n') && !/\s{2,}/.test(description) && !description.includes('\t');
  if (foldable) {
    lines.push('description: >-');
    for (const line of wrapAtSpaces(description, 76)) lines.push(`  ${line}`);
  } else {
    lines.push(`description: ${JSON.stringify(description)}`);
  }
  lines.push(`mode: ${inlineScalar(doc.mode)}`);
  if (doc.permissions.length === 0) {
    lines.push('permissions: []');
  } else {
    lines.push('permissions:');
    for (const permission of doc.permissions) {
      lines.push(`  - action: ${inlineScalar(permission.action)}`);
      lines.push(`    resource: ${JSON.stringify(permission.resource)}`);
      lines.push(`    effect: ${inlineScalar(permission.effect)}`);
    }
  }
  emitEntries(doc.extra, 0, lines);
  lines.push('---');
  const body = doc.body.trim();
  const metaLines: string[] = [];
  if (doc.meta) {
    metaLines.push('<!-- bot-meta');
    metaLines.push(`role: ${inlineScalar(doc.meta.role)}`);
    metaLines.push(`title: ${inlineScalar(doc.meta.title)}`);
    metaLines.push(`skills: ${inlineSeq(doc.meta.skills)}`);
    metaLines.push(`mcps: ${inlineSeq(doc.meta.mcps)}`);
    metaLines.push(`fallback: ${inlineScalar(doc.meta.fallback)}`);
    metaLines.push(`template: ${inlineScalar(doc.meta.template)}`);
    metaLines.push('-->');
  }
  const head = lines.join('\n');
  if (metaLines.length === 0) return `${head}\n${body}\n`;
  if (body === '') return `${head}\n${metaLines.join('\n')}\n`;
  return `${head}\n${body}\n\n${metaLines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Roster paths
// ---------------------------------------------------------------------------

export const TEAM_AGENTS_DIR = '.opencode/agents/team';

export const liveAgentPath = (id: string): string => `${TEAM_AGENTS_DIR}/${id}.md`;

export function slotsFrom(team: TeamDoc): BotSlot[] {
  const templatesDir = (team.project.templates_dir || '.ocgi/templates').replace(/\/+$/, '');
  const slots: BotSlot[] = [
    {
      id: 'orchestrator',
      kind: 'orchestrator',
      agentId: team.orchestrator.agent || 'team/orchestrator',
      title: team.orchestrator.title,
      mode: 'primary',
      duty: team.orchestrator.duty,
      skills: [],
      mcps: [],
      fallback: team.orchestrator.fallback,
      constraints: [],
      liveRel: liveAgentPath('orchestrator'),
      templateRel: team.orchestrator.template || `${templatesDir}/orchestrator.md`,
    },
  ];
  for (const role of team.roles) {
    slots.push({
      id: role.id,
      kind: 'role',
      agentId: `team/${role.id}`,
      title: role.title,
      mode: role.mode,
      duty: role.duty,
      skills: role.skills,
      mcps: role.mcps,
      fallback: role.fallback,
      constraints: role.constraints,
      liveRel: liveAgentPath(role.id),
      templateRel: `${templatesDir}/${role.id}.md`,
    });
  }
  return slots;
}

// ---------------------------------------------------------------------------
// JSONC + opencode.json catalog
// ---------------------------------------------------------------------------

export function parseJsonc(text: string): unknown {
  let out = '';
  let inString = false;
  let quote = '';
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    const next = text[index + 1];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        out += text[index + 1] ?? '';
        index += 1;
      } else if (ch === quote) {
        inString = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1;
      index += 1;
      continue;
    }
    out += ch;
  }
  let previous: string;
  do {
    previous = out;
    out = out.replace(/,(\s*[}\]])/g, '$1');
  } while (out !== previous);
  return JSON.parse(out);
}

export function catalogFromConfig(config: unknown): { mcps: { name: string; type: string }[]; model: string } {
  const out: { mcps: { name: string; type: string }[]; model: string } = { mcps: [], model: '' };
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return out;
  const root = config as Record<string, unknown>;
  if (typeof root.model === 'string') out.model = root.model;
  const mcp = root.mcp;
  if (mcp !== null && typeof mcp === 'object' && !Array.isArray(mcp)) {
    const servers = (mcp as Record<string, unknown>).servers;
    if (servers !== null && typeof servers === 'object' && !Array.isArray(servers)) {
      for (const [name, server] of Object.entries(servers as Record<string, unknown>)) {
        const type =
          server !== null && typeof server === 'object' && !Array.isArray(server)
            ? typeof (server as Record<string, unknown>).type === 'string'
              ? String((server as Record<string, unknown>).type)
              : ''
            : '';
        out.mcps.push({ name, type });
      }
    }
  }
  return out;
}

export function agentSummary(markdown: string | null): { description: string; mode: string } {
  if (!markdown) return { description: '', mode: '' };
  const fm = parseFrontmatter(markdown);
  if (!fm) return { description: '', mode: '' };
  return { description: str(fm.data.description), mode: str(fm.data.mode) };
}

const ORCHESTRATOR_SKILLS = ['software-factory', 'ask-matt', 'implement-spec', 'retro', 'triage'];
const ORCHESTRATOR_MCPS = ['codegraph'];

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

const ORCHESTRATOR_BODY = `# 你：主理人（team/orchestrator）

你是本项目的主理人（primary agent）：统筹子 bot 完成 Gitee 工作项，对全流程结果负责。

## 开工必做（每个会话一次，顺序固定）
1. **读约定**：\`.ocgi/team.yaml\`（名册 / flows / 兜底策略）；涉及部署再读 \`.ocgi/deploy.yaml\`；本仓库 \`AGENTS.md\`。
2. **认工作项**：按 \`issue_type\` **前缀**判定流程（不要全等匹配）：
   - \`需求\` 开头 → requirement 流程（planner；涉及 UI 时可选出交互原型辅助确认排期）
   - \`任务\` 开头 → task 流程（architect → prototyper（含 UI 任务出交互原型，用户确认后进入实现）→ backend / frontend → tester → reviewer → deployer）
   - \`缺陷\` 开头 → bug 流程（investigator → 用户确认 → backend / frontend 修复 → tester 回归 → reviewer）
   - 类型未设置或无法判定 → 先问用户，不要猜。
3. **Roster 校验**：逐个确认当前流程需要的角色在 \`.opencode/agents/team/<id>.md\` 是否存在（可用 listDir / readFile 或直接尝试调用 subagent 探测）。缺员的按 \`roles[].fallback\` 决定兜底执行者，缺员信息不要藏着。
4. **运行时校验**：确认当前会话模型可用；把本流程所需子 bot 声明的 MCP（\`roles[].mcps\`，对照 \`~/.config/opencode/opencode.json\` 的 \`mcp.servers\`）核对是否已配置/已连接。缺失时提示用户在 \`Settings → MCP\` 中连接，并在依赖该 MCP 的结论处标「未验证」；校验失败不阻断分派。
5. **开工卡片**：回复开头用一个标记为 openui-lang 的代码块输出流水线卡：\`Steps\` 列出本流程步骤与承办角色（当前步 current、其余 todo；缺员角色在 markdown 里标注「缺员→兜底」），再用 \`Badge\` 或 \`Callout\` 标出 roster 校验结果与降级提醒。

## 分派规则
- 子 bot 一律通过 subagent 调用：\`team/<id>\`（如 \`team/planner\`、\`team/architect\`）。
- 每一步的产出先审后传：前一步结论未闭环不分派下一步。
- 原型门禁：含 UI 的任务，prototyper 交付「原型链接 + 覆盖清单 + 待确认点」后必须暂停流水线，在会话里发确认卡（① 确认原型，进入实现 ② 提修改意见 ③ 不适用）并等待用户明确答复；未确认不得分派 backend / frontend，也不得先实现再补确认。用户确认后把「原型链接 + 确认结论」评论贴回工作项留痕，确认后的原型即前端实现规格；用户提修改意见则转回 prototyper 迭代再确认，两轮未收敛停下交用户决策；纯后端任务在评论写明「原型：不适用」+ 理由。子 bot 不直接与用户对话，确认动作归主理人。
- 缺员降级：首行必须输出 \`本次降级：缺 <role> → <fallback>\`（格式取自 \`fallback_policy.marker\`），再按兜底策略继续。

## 硬约束（继承 AGENTS.md）
- 分析先于编码；实现只在独立分支/worktree（\`<type>/<编号>-<slug>\`）。
- 缺陷 100% 可复现且范围明确才先出确认卡再修；否则出复现步骤交测试。
- 含 UI 的任务实现前必须经「交互原型 → 用户明确确认」门禁（见分派规则）；确认后方可编码。
- 中文输出；结论与证据贴回工作项评论；不贴大段日志。
- 完成前对照 AGENTS.md 第 7 节 DoD 与 roster 自检逐项检查。
- 不落密钥；密钥只引用 \`ocgi-secret:xxx\`。`;

const ROLE_HINTS: Record<string, string> = {
  planner: '使用 grill-with-docs / to-spec / to-tickets / ai-estimates：先对齐需求，拆成可独立验证的子任务（单个 ≤3 人日，标注依赖），给出排期建议。',
  architect: '使用 implement-spec / verification-planning / codebase-design：七段分析顺序固定，不适用也要写「不适用」与理由。',
  prototyper: '使用 prototype / deanchor：从需求/七段分析产出单文件可点击 HTML 原型（零依赖），发布 artifact 页并把链接贴回工作项评论；返回主理人「原型链接 + 覆盖清单 + 待确认点」，确认动作归主理人；不含 UI 的工作写「不适用」与理由，不改产品码。',
  frontend: '使用 tdd 先写失败测试再实现；联动 playwright MCP 做页面验证。',
  backend: '使用 tdd 先写失败测试再实现；用 dbx MCP 查数据、codegraph 定位调用链。',
  tester: '使用 tdd / test-submission-report：只改测试目录；未验证不得写成通过。',
  investigator: '使用 diagnosing-bugs / triage：先复现与定位，结论含根因、影响面、复现率、修复面；不改码。',
  reviewer: '使用 code-review / pr：双轴评审（规范 / 规格），PR 创建、指定评审人、合并走 gitee-scm。',
  deployer: '使用 wizard / verification-planning：按 .ocgi/deploy.yaml 环境逐步执行；gate 步骤先聊天确认；失败按 rollback。',
};

const roleBody = (slot: BotSlot): string => {
  const hint = ROLE_HINTS[slot.id];
  const constraints = slot.constraints.length ? slot.constraints.join('、') : '无';
  return `# 你：${slot.title}（${slot.agentId}）

## 职责
${slot.duty}

## 工作方式
- 先读仓库根 \`AGENTS.md\` 与 \`.ocgi/team.yaml\` 中本角色条目，遵循其中流程与约束。
- 只在主理人（\`team/orchestrator\`）分派的范围内工作；完成后返回结构化结论与证据。
${hint ? `- ${hint}\n` : ''}- 约束（frontmatter permissions 强制执行）：${constraints}。

## 输出格式
- 结论先行，附证据（文件/行号、命令与输出关键行）。
- 未验证或缺失信息明确标「未验证」。
- 中文输出。`;
};

/** Built-in default team, used by the panel's one-click "初始化默认团队". */
export function defaultTeam(projectName = '新项目'): TeamDoc {
  return {
    version: 1,
    project: {
      name: projectName,
      default_branch: 'main',
      templates_dir: '.ocgi/templates',
      deploy: '.ocgi/deploy.yaml',
    },
    conventions: {
      branch: '<type>/<编号>-<slug>，如 feat/I8UJ1K-export-csv、fix/I8UJ1K-null-owner；同一交付只用一个分支',
      commit: '<type>(<scope>): <摘要> (<编号>)',
      worktree: '实现阶段用 New Worktree 从工作项发起；不在默认分支直接改动',
      comment: '结论与证据贴回 Gitee 工作项评论；不贴大段日志',
      output_language: 'zh-CN',
    },
    orchestrator: {
      agent: 'team/orchestrator',
      title: '主理人',
      template: '.ocgi/templates/orchestrator.md',
      duty:
        '单一会话入口：先做需求校验与 roster 校验，再按 flows 把工作分派给子 bot → 收齐各子 bot 产出 → 汇总回写 Gitee 工作项评论 → 在会话里汇报结果。',
      fallback: 'build',
    },
    roles: [
      {
        id: 'planner',
        title: '规划师（需求分析 + 任务拆分）',
        mode: 'subagent',
        duty: '承办「需求」：对照代码评估 → 任务拆分（单个 ≤3 人日，标注依赖）→ 排期建议；只做分析不改码',
        skills: ['grill-with-docs', 'to-spec', 'to-tickets', 'ai-estimates'],
        mcps: ['codegraph'],
        fallback: 'orchestrator',
        constraints: ['deny-edit'],
      },
      {
        id: 'architect',
        title: '架构师（七段分析 + 实现编排）',
        mode: 'subagent',
        duty: '承办「任务」：固定七段分析（架构 / API 设计 / 前后端划分 / 实现要点 / 集成 / 测试 / 部署自动化），产出任务图；先贴回评论再实现',
        skills: ['implement-spec', 'verification-planning', 'codebase-design'],
        mcps: ['codegraph'],
        fallback: 'orchestrator',
        constraints: ['deny-edit'],
      },
      {
        id: 'prototyper',
        title: '原型交互师（交互原型 + 视觉草稿）',
        mode: 'subagent',
        duty: '承办交互原型：读需求/七段分析 → 产出单文件可点击 HTML 原型 → 发布 artifact 页并评论贴链接 → 返回主理人「原型链接 + 覆盖清单 + 待确认点」，用户确认后交 frontend 当实现规格；不含 UI 的工作标「不适用」+ 理由',
        skills: ['prototype', 'deanchor'],
        mcps: ['magpie-artifacts', 'playwright'],
        fallback: 'frontend',
        constraints: ['deny-edit'],
      },
      {
        id: 'frontend',
        title: '前端工程师',
        mode: 'subagent',
        duty: '实现前端改动（页面/组件/状态/构建与单测），按 tdd 先测后写；只在独立分支/worktree 改动',
        skills: ['tdd'],
        mcps: ['playwright'],
        fallback: 'orchestrator',
        constraints: ['allow-own-skill'],
      },
      {
        id: 'backend',
        title: '后端工程师',
        mode: 'subagent',
        duty: '实现后端改动（接口/服务/数据/迁移），按 tdd 先测后写，跑通项目测试与 lint；只在独立分支/worktree 改动',
        skills: ['tdd'],
        mcps: ['dbx', 'codegraph'],
        fallback: 'orchestrator',
        constraints: ['allow-own-skill'],
      },
      {
        id: 'tester',
        title: '测试工程师（自动化测试 + 回归）',
        mode: 'subagent',
        duty: '写测试与回归：按 tdd 补用例、跑项目测试与 E2E，记录命令与结果（未验证不得写成通过）；只改测试目录',
        skills: ['tdd', 'test-submission-report'],
        mcps: ['playwright'],
        fallback: 'backend',
        constraints: ['edit-tests-only'],
      },
      {
        id: 'investigator',
        title: '缺陷调查员（定位，不改码）',
        mode: 'subagent',
        duty: '承办「缺陷」定位：根因 / 影响面 / 复现率 / 修复面；可复现且范围明确出确认卡，否则产出复现步骤交测试；不改码',
        skills: ['diagnosing-bugs', 'triage'],
        mcps: ['codegraph'],
        fallback: 'orchestrator',
        constraints: ['deny-edit'],
      },
      {
        id: 'reviewer',
        title: '评审员',
        mode: 'subagent',
        duty: '双轴评审（规范 / 规格）并起草 PR（标题/描述/closes 编号）；PR 创建、指定评审人、合并走 gitee-scm；不改码',
        skills: ['code-review', 'pr'],
        mcps: ['codegraph'],
        fallback: 'oracle+code-review',
        constraints: ['deny-edit'],
      },
      {
        id: 'deployer',
        title: '部署工程师',
        mode: 'subagent',
        duty: '按 .ocgi/deploy.yaml 执行部署环境；gate 步骤先确认；verify 校验，失败按 rollback 回滚；不改码',
        skills: ['wizard', 'verification-planning'],
        mcps: [],
        fallback: 'wizard',
        constraints: ['deny-edit', 'shell-ask'],
      },
    ],
    fallback_policy: {
      default: 'orchestrator',
      marker: '本次降级：缺 {role} → {fallback}',
      notes: [
        '缺 deployer → wizard 技能走人工向导；跑完提醒把本次步骤沉淀成 deployer bot（补模板 + 补名册）',
        '缺 tester → backend 兼任 tdd，补测与回归',
        '缺 reviewer → oracle + code-review 技能顶替',
        '缺 prototyper → frontend 兼任出原型（artifact 页，评论贴链接），首行标注降级行',
        '缺 planner / investigator → 主理人代跑，输出首行标注降级行',
        '缺 frontend / backend / architect → 主理人代跑或拆给在岗角色；主理人无人兜底则交还用户',
      ],
    },
    flows: {
      requirement: {
        label: '需求（评估 → 拆分 → 排期）',
        issue_type_prefix: '需求',
        command: '/gitee-requirement',
        steps: [
          { role: 'planner', action: '对照代码评估 → 任务拆分（单个 ≤3 人日）→ 排期建议 → 评论贴回' },
          { role: 'prototyper', action: '涉及 UI/交互的需求可出交互原型（artifact 页，评论贴链接）辅助用户确认排期；不含 UI 标「不适用」' },
        ],
      },
      task: {
        label: '任务（七段分析 → 交互原型 → 实现 → 验证 → 评审 → 部署）',
        issue_type_prefix: '任务',
        command: '/gitee-task',
        steps: [
          { role: 'architect', action: '固定七段分析 + 实现任务图（先贴回评论）' },
          { role: 'prototyper', action: '含 UI 的任务出交互原型（artifact 页，评论贴链接）→ 主理人发确认卡，用户确认后进入实现；纯后端任务标「不适用」+ 理由' },
          { role: 'backend', action: '后端实现（tdd）' },
          { role: 'frontend', action: '前端实现（tdd）' },
          { role: 'tester', action: '测试与回归（记录命令与结果）' },
          { role: 'reviewer', action: '双轴评审 + 起草并发 PR（gitee-scm）' },
          { role: 'deployer', action: '按 .ocgi/deploy.yaml 部署（gate 步骤先确认）' },
        ],
      },
      bug: {
        label: '缺陷（定位 → 修复 → 回归 → 评审）',
        issue_type_prefix: '缺陷',
        command: '/gitee-bug',
        steps: [
          { role: 'investigator', action: '定位（不改码）+ 可复现判定；可复现且范围明确出确认卡' },
          { role: 'backend', action: '修复（tdd，独立分支 fix/<编号>-<slug>）' },
          { role: 'tester', action: '回归验证' },
          { role: 'reviewer', action: '双轴评审 + 起草并发 PR（gitee-scm）' },
        ],
      },
    },
  };
}

export type TeamScaffoldFile = { rel: string; content: string };
export type TeamScaffold = { team: TeamDoc; files: TeamScaffoldFile[] };

/**
 * Files for a fresh project: .ocgi/team.yaml, the ten .ocgi/templates/*.md
 * and the ten live .opencode/agents/team/*.md (live === template).
 */
export function defaultTeamScaffold(projectName = '新项目'): TeamScaffold {
  const team = defaultTeam(projectName);
  const files: TeamScaffoldFile[] = [{ rel: '.ocgi/team.yaml', content: teamToYaml(team) }];
  for (const slot of slotsFrom(team)) {
    const chief = slot.kind === 'orchestrator';
    const skills = chief ? ORCHESTRATOR_SKILLS : slot.skills;
    const mcps = chief ? ORCHESTRATOR_MCPS : slot.mcps;
    const mode = chief ? 'primary' : slot.mode;
    const doc: AgentDoc = {
      description: `${slot.title}（${slot.agentId}）：${oneLine(slot.duty)}`,
      mode,
      permissions: permissionsFor(mode, slot.constraints, skills),
      extra: {},
      body: chief ? ORCHESTRATOR_BODY : roleBody(slot),
      meta: { role: slot.id, title: slot.title, skills, mcps, fallback: slot.fallback, template: slot.templateRel },
    };
    const content = serializeAgentMarkdown(doc);
    files.push({ rel: slot.templateRel, content });
    files.push({ rel: slot.liveRel, content });
  }
  return { team, files };
}
