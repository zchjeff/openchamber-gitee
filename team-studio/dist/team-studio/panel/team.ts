// Pure logic for the Bot Studio panel (no DOM, no host bridge):
// - a YAML subset parser/emitter sufficient for .ocgi/team.yaml and agent frontmatter
// - the .ocgi/team.yaml model (TeamDoc) with defaults and canonical re-emission
// - OpenCode agent markdown (frontmatter + trailing bot-meta comment) parse/serialize
// - role constraint -> permissions mapping (last matching rule wins in OpenCode)
// - agent file paths for the team roster
// - JSONC parsing for ~/.config/opencode/opencode.json (resource catalog)
// Unit tests import this module directly (bun test).

import { SCAFFOLD_BOT_FILES, SCAFFOLD_DEPLOY_YAML, SCAFFOLD_RULE_FILES, SCAFFOLD_TEAM_YAML, SCAFFOLD_VERSION } from './scaffold-data';

export { SCAFFOLD_DEPLOY_YAML, SCAFFOLD_RULE_FILES, SCAFFOLD_VERSION };

export type YamlScalar = string | number | boolean | null;
export type YamlValue = YamlScalar | YamlValue[] | { [key: string]: YamlValue };

export type Permission = { action: string; resource: string; effect: string };

export type RoleMeta = {
  id: string;
  title: string;
  mode: string;
  /** 可选：providerID/modelID[#variant]；键缺席 = 继承全局默认模型 */
  model?: string;
  duty: string;
  duties: string[];
  boundaries: string[];
  skills: string[];
  mcps: string[];
  rules: string[];
  fallback: string;
  constraints: string[];
};

export type OrchestratorMeta = {
  agent: string;
  title: string;
  template: string;
  /** 可选：providerID/modelID[#variant]；键缺席 = 继承全局默认模型 */
  model?: string;
  duty: string;
  duties: string[];
  boundaries: string[];
  rules: string[];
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
  model: string;
  duty: string;
  duties: string[];
  boundaries: string[];
  skills: string[];
  mcps: string[];
  rules: string[];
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
  rules: string[];
  fallback: string;
  template: string;
};

/** A rule file under .ocgi/rules/<id>.md: first H1 is the display title, the rest is content. */
export type RuleDoc = { id: string; title: string; content: string };

export type AgentDoc = {
  description: string;
  mode: string;
  /** frontmatter `model:`（'' = 不输出该行 = 继承全局默认） */
  model: string;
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
    if (value === undefined) continue;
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
            const entries = Object.entries(item as Record<string, YamlValue>).filter(([, childValue]) => childValue !== undefined);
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
      model: str(orchRaw.model).trim() || undefined,
      duty: str(orchRaw.duty).trim(),
      duties: strList(orchRaw.duties),
      boundaries: strList(orchRaw.boundaries),
      rules: strList(orchRaw.rules),
      fallback: str(orchRaw.fallback, 'build'),
    },
    roles: rolesRaw.map((raw, index) => {
      const item = isRecord(raw) ? raw : {};
      const id = str(item.id, `role-${index + 1}`);
      return {
        id,
        title: str(item.title, id),
        mode: str(item.mode, 'subagent'),
        model: str(item.model).trim() || undefined,
        duty: str(item.duty).trim(),
        duties: strList(item.duties),
        boundaries: strList(item.boundaries),
        skills: strList(item.skills),
        mcps: strList(item.mcps),
        rules: strList(item.rules),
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
  '# 约定层：本文件 + .ocgi/templates/（角色模板）+ .ocgi/rules/（Bot 专属规则）+ .ocgi/deploy.yaml',
  '# 运行层：.opencode/agents/team/<id>.md（Bot Studio 面板从模板生成/编辑写入；OpenCode 热加载）',
  '# 入口：主理人 team/orchestrator（primary agent），按本文件做 roster 校验、分派与缺员降级',
  '# 每个 agent 文件尾部带 bot-meta HTML 注释（role/skills/mcps/rules/fallback），供面板解析',
  '# roles[].model / orchestrator.model 可选（providerID/modelID，如 magpie/auto/glm-5.3）；键缺席 = 继承全局默认模型',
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
          rules: strList(parsed.rules),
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
    if (key === 'description' || key === 'mode' || key === 'model' || key === 'permissions') continue;
    extra[key] = value;
  }
  return {
    description: str(data.description),
    mode: str(data.mode, 'subagent'),
    model: str(data.model).trim(),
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
  const model = (doc.model ?? '').trim();
  if (model !== '') lines.push(`model: ${inlineScalar(model)}`);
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
    metaLines.push(`rules: ${inlineSeq(doc.meta.rules ?? [])}`);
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
// Rules (.ocgi/rules/<id>.md) and agent body composition
// ---------------------------------------------------------------------------

/**
 * Parse a rule file: the first non-empty line, when it is an H1, is the display
 * title; the remaining text is the rule content.
 */
export function parseRuleMarkdown(id: string, text: string): RuleDoc {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first >= 0 && /^#\s+/.test(lines[first])) {
    const title = lines[first].replace(/^#\s+/, '').trim();
    return { id, title: title || id, content: lines.slice(first + 1).join('\n').trim() };
  }
  return { id, title: id, content: text.trim() };
}

const GENERATED_SECTIONS = ['职责', '边界', '规则'];

export type AgentBodyInput = {
  body: string;
  duty: string;
  duties: string[];
  boundaries: string[];
  rules: RuleDoc[];
};

/**
 * Regenerate the managed sections (## 职责 / ## 边界 / ## 规则) from the
 * structured fields and rules, keeping every other section of `body` verbatim.
 * Sections are emitted in order right after the leading H1.
 */
export function composeAgentBody(input: AgentBodyInput): string {
  const lines = input.body.replace(/\r\n?/g, '\n').split('\n');
  const head: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } | null = null;
  for (const line of lines) {
    const match = /^##\s+(.+?)\s*$/.exec(line);
    if (match) {
      current = { title: match[1], lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    } else {
      head.push(line);
    }
  }
  const generated: { title: string; lines: string[] }[] = [];
  const dutyLines: string[] = [];
  if (input.duty.trim() !== '') dutyLines.push(input.duty.trim());
  for (const item of input.duties) if (item.trim() !== '') dutyLines.push(`- ${item.trim()}`);
  if (dutyLines.length > 0) generated.push({ title: '职责', lines: dutyLines });
  const boundaryLines = input.boundaries.filter((item) => item.trim() !== '').map((item) => `- ${item.trim()}`);
  if (boundaryLines.length > 0) generated.push({ title: '边界', lines: boundaryLines });
  const ruleLines: string[] = [];
  for (const rule of input.rules) {
    if (ruleLines.length > 0) ruleLines.push('');
    ruleLines.push(`### ${rule.title}（${rule.id}）`);
    if (rule.content !== '') ruleLines.push(rule.content);
  }
  if (input.rules.length > 0) generated.push({ title: '规则', lines: ruleLines });
  const kept = sections.filter((section) => !GENERATED_SECTIONS.includes(section.title));
  const output: string[] = [];
  const headText = head.join('\n').trim();
  if (headText !== '') output.push(headText);
  for (const section of [...generated, ...kept]) {
    const content = section.lines.join('\n').trim();
    output.push(content === '' ? `## ${section.title}` : `## ${section.title}\n${content}`);
  }
  return output.join('\n\n').trim();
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
      model: team.orchestrator.model ?? '',
      duty: team.orchestrator.duty,
      duties: team.orchestrator.duties,
      boundaries: team.orchestrator.boundaries,
      skills: [],
      mcps: [],
      rules: team.orchestrator.rules,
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
      model: role.model ?? '',
      duty: role.duty,
      duties: role.duties,
      boundaries: role.boundaries,
      skills: role.skills,
      mcps: role.mcps,
      rules: role.rules,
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

export function catalogFromConfig(config: unknown): { mcps: { name: string; type: string }[]; model: string; models: string[] } {
  const out: { mcps: { name: string; type: string }[]; model: string; models: string[] } = { mcps: [], model: '', models: [] };
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return out;
  const root = config as Record<string, unknown>;
  if (typeof root.model === 'string') out.model = root.model;
  const seenModels = new Set<string>();
  const pushModel = (id: string): void => {
    if (id === '' || seenModels.has(id)) return;
    seenModels.add(id);
    out.models.push(id);
  };
  pushModel(out.model);
  const providers = root.providers;
  if (providers !== null && typeof providers === 'object' && !Array.isArray(providers)) {
    for (const [providerId, provider] of Object.entries(providers as Record<string, unknown>)) {
      if (provider === null || typeof provider !== 'object' || Array.isArray(provider)) continue;
      const models = (provider as Record<string, unknown>).models;
      if (models === null || typeof models !== 'object' || Array.isArray(models)) continue;
      for (const [key, model] of Object.entries(models as Record<string, unknown>)) {
        const modelID =
          model !== null && typeof model === 'object' && !Array.isArray(model) && typeof (model as Record<string, unknown>).modelID === 'string'
            ? String((model as Record<string, unknown>).modelID)
            : '';
        pushModel(`${providerId}/${modelID !== '' ? modelID : key}`);
      }
    }
  }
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

export type TeamScaffoldFile = { rel: string; content: string };
export type TeamScaffold = { team: TeamDoc; files: TeamScaffoldFile[] };

/**
 * Files for a fresh project: .ocgi/team.yaml, .ocgi/deploy.yaml, the
 * .ocgi/rules/*.md rule library, the ten .ocgi/templates/*.md and the ten live
 * .opencode/agents/team/*.md (live === template).
 */
export function defaultTeamScaffold(projectName = '新项目'): TeamScaffold {
  const team = toTeamDoc(parseYaml(SCAFFOLD_TEAM_YAML));
  team.project = { ...team.project, name: projectName };
  const files: TeamScaffoldFile[] = [{ rel: '.ocgi/team.yaml', content: teamToYaml(team) }];
  files.push({ rel: team.project.deploy || '.ocgi/deploy.yaml', content: SCAFFOLD_DEPLOY_YAML });
  for (const id of Object.keys(SCAFFOLD_RULE_FILES).sort()) {
    files.push({ rel: `.ocgi/rules/${id}.md`, content: SCAFFOLD_RULE_FILES[id] });
  }
  for (const slot of slotsFrom(team)) {
    const content = SCAFFOLD_BOT_FILES[slot.id];
    if (typeof content !== 'string') {
      throw new Error(`scaffold-data 缺少 team/${slot.id} 的内容：请重新运行 bun run embed`);
    }
    files.push({ rel: slot.templateRel, content });
    files.push({ rel: slot.liveRel, content });
  }
  return { team, files };
}

// ---------------------------------------------------------------------------
// Default-team scaffold upgrade (merge newer defaults into an existing project)
// ---------------------------------------------------------------------------

export type ScaffoldUpgradeStatus = 'added' | 'changed' | 'unchanged' | 'custom';

export type ScaffoldUpgradeItem = {
  /** Slot id, '@config' for shared roster sections, '@deploy' for deploy.yaml, or 'rule/<id>' for a rule file. */
  id: string;
  kind: 'orchestrator' | 'role' | 'config' | 'rule' | 'deploy';
  title: string;
  status: ScaffoldUpgradeStatus;
  /** Added roles are adopted by default; changed items respect the project's own version. */
  defaultAdopt: boolean;
  projectText: string | null;
  scaffoldText: string | null;
};

export type ScaffoldUpgradePlan = {
  fromVersion: number;
  toVersion: number;
  items: ScaffoldUpgradeItem[];
  /** Number of added + changed items the user could adopt. */
  adoptable: number;
};

export type TeamScaffoldUpgrade = { team: TeamDoc; files: TeamScaffoldFile[] };

const SCAFFOLD_CONFIG_ID = '@config';
const SCAFFOLD_DEPLOY_ID = '@deploy';
const SCAFFOLD_RULE_PREFIX = 'rule/';

export const ruleUpgradeId = (id: string): string => `${SCAFFOLD_RULE_PREFIX}${id}`;

const sameList = (a: string[], b: string[]): boolean => a.length === b.length && a.every((item, index) => item === b[index]);

const sameRole = (a: RoleMeta, b: RoleMeta): boolean =>
  a.title === b.title &&
  a.mode === b.mode &&
  (a.model ?? '') === (b.model ?? '') &&
  a.duty === b.duty &&
  a.fallback === b.fallback &&
  sameList(a.duties ?? [], b.duties ?? []) &&
  sameList(a.boundaries ?? [], b.boundaries ?? []) &&
  sameList(a.skills, b.skills) &&
  sameList(a.mcps, b.mcps) &&
  sameList(a.rules ?? [], b.rules ?? []) &&
  sameList(a.constraints, b.constraints);

const configText = (team: TeamDoc): string =>
  JSON.stringify({ conventions: team.conventions, fallback_policy: team.fallback_policy, flows: team.flows }, null, 2);

const scaffoldTemplateOf = (scaffold: TeamScaffold, slot: BotSlot): string | null =>
  scaffold.files.find((file) => file.rel === slot.templateRel)?.content ?? null;

/**
 * Compare a project's team against the built-in scaffold (pure, no host calls).
 * `projectTemplates` maps slot id -> template file content (null when missing);
 * `projectRules` maps rule id -> rule file content, `projectDeploy` is the
 * project's .ocgi/deploy.yaml content (null when missing).
 */
export function planScaffoldUpgrade(
  team: TeamDoc,
  projectTemplates: Record<string, string | null>,
  scaffold: TeamScaffold,
  projectRules: Record<string, string | null> = {},
  projectDeploy: string | null = null,
): ScaffoldUpgradePlan {
  const items: ScaffoldUpgradeItem[] = [];
  for (const slot of slotsFrom(scaffold.team)) {
    const scaffoldTemplate = scaffoldTemplateOf(scaffold, slot);
    const projectTemplate = projectTemplates[slot.id] ?? null;
    if (slot.kind === 'orchestrator') {
      const changed =
        projectTemplate !== scaffoldTemplate ||
        team.orchestrator.title !== scaffold.team.orchestrator.title ||
        (team.orchestrator.model ?? '') !== (scaffold.team.orchestrator.model ?? '') ||
        team.orchestrator.duty !== scaffold.team.orchestrator.duty ||
        team.orchestrator.fallback !== scaffold.team.orchestrator.fallback ||
        !sameList(team.orchestrator.duties ?? [], scaffold.team.orchestrator.duties ?? []) ||
        !sameList(team.orchestrator.boundaries ?? [], scaffold.team.orchestrator.boundaries ?? []) ||
        !sameList(team.orchestrator.rules ?? [], scaffold.team.orchestrator.rules ?? []);
      items.push({
        id: slot.id,
        kind: 'orchestrator',
        title: scaffold.team.orchestrator.title,
        status: changed ? 'changed' : 'unchanged',
        defaultAdopt: false,
        projectText: projectTemplate,
        scaffoldText: scaffoldTemplate,
      });
      continue;
    }
    const projectRole = team.roles.find((role) => role.id === slot.id) ?? null;
    const scaffoldRole = scaffold.team.roles.find((role) => role.id === slot.id) ?? null;
    if (!scaffoldRole) continue;
    const status: ScaffoldUpgradeStatus = !projectRole
      ? 'added'
      : projectTemplate !== scaffoldTemplate || !sameRole(projectRole, scaffoldRole)
        ? 'changed'
        : 'unchanged';
    items.push({
      id: slot.id,
      kind: 'role',
      title: scaffoldRole.title,
      status,
      defaultAdopt: status === 'added',
      projectText: projectTemplate,
      scaffoldText: scaffoldTemplate,
    });
  }
  for (const role of team.roles) {
    if (scaffold.team.roles.some((item) => item.id === role.id)) continue;
    items.push({
      id: role.id,
      kind: 'role',
      title: role.title,
      status: 'custom',
      defaultAdopt: false,
      projectText: projectTemplates[role.id] ?? null,
      scaffoldText: null,
    });
  }
  for (const id of Object.keys(SCAFFOLD_RULE_FILES).sort()) {
    const scaffoldText = SCAFFOLD_RULE_FILES[id];
    const projectText = projectRules[id] ?? null;
    const status: ScaffoldUpgradeStatus = projectText === null ? 'added' : projectText !== scaffoldText ? 'changed' : 'unchanged';
    items.push({
      id: ruleUpgradeId(id),
      kind: 'rule',
      title: `规则：${parseRuleMarkdown(id, scaffoldText).title}`,
      status,
      defaultAdopt: status === 'added',
      projectText,
      scaffoldText,
    });
  }
  for (const id of Object.keys(projectRules).sort()) {
    if (Object.prototype.hasOwnProperty.call(SCAFFOLD_RULE_FILES, id)) continue;
    const projectText = projectRules[id] ?? null;
    items.push({
      id: ruleUpgradeId(id),
      kind: 'rule',
      title: `规则：${parseRuleMarkdown(id, projectText ?? '').title}`,
      status: 'custom',
      defaultAdopt: false,
      projectText,
      scaffoldText: null,
    });
  }
  items.push({
    id: SCAFFOLD_DEPLOY_ID,
    kind: 'deploy',
    title: '部署配置（.ocgi/deploy.yaml）',
    status: projectDeploy === null ? 'added' : projectDeploy !== SCAFFOLD_DEPLOY_YAML ? 'changed' : 'unchanged',
    defaultAdopt: projectDeploy === null,
    projectText: projectDeploy,
    scaffoldText: SCAFFOLD_DEPLOY_YAML,
  });
  const projectConfig = configText(team);
  const scaffoldConfig = configText(scaffold.team);
  items.push({
    id: SCAFFOLD_CONFIG_ID,
    kind: 'config',
    title: '名册公共配置（flows / 兜底策略 / 约定）',
    status: projectConfig === scaffoldConfig ? 'unchanged' : 'changed',
    defaultAdopt: false,
    projectText: projectConfig,
    scaffoldText: scaffoldConfig,
  });
  return {
    fromVersion: team.version,
    toVersion: SCAFFOLD_VERSION,
    items,
    adoptable: items.filter((item) => item.status === 'added' || item.status === 'changed').length,
  };
}

/**
 * Apply the selected scaffold items to a copy of the project team. Only the
 * selected items are written; custom roles and untouched items stay as they are.
 * Returns the merged team plus the files to write (template + live + team.yaml).
 */
export function applyScaffoldUpgrade(team: TeamDoc, scaffold: TeamScaffold, selectedIds: string[]): TeamScaffoldUpgrade {
  const updated = JSON.parse(JSON.stringify(team)) as TeamDoc;
  const selected = new Set(selectedIds);
  const templatesDir = (team.project.templates_dir || '.ocgi/templates').replace(/\/+$/, '');
  const files: TeamScaffoldFile[] = [];
  if (selected.has(SCAFFOLD_CONFIG_ID)) {
    updated.conventions = JSON.parse(JSON.stringify(scaffold.team.conventions)) as Record<string, string>;
    updated.fallback_policy = JSON.parse(JSON.stringify(scaffold.team.fallback_policy)) as FallbackPolicy;
    updated.flows = JSON.parse(JSON.stringify(scaffold.team.flows)) as Record<string, FlowDef>;
  }
  for (const id of Object.keys(SCAFFOLD_RULE_FILES).sort()) {
    if (!selected.has(ruleUpgradeId(id))) continue;
    files.push({ rel: `.ocgi/rules/${id}.md`, content: SCAFFOLD_RULE_FILES[id] });
  }
  if (selected.has(SCAFFOLD_DEPLOY_ID)) {
    files.push({ rel: updated.project.deploy || '.ocgi/deploy.yaml', content: SCAFFOLD_DEPLOY_YAML });
  }
  for (const slot of slotsFrom(scaffold.team)) {
    if (!selected.has(slot.id)) continue;
    const template = scaffoldTemplateOf(scaffold, slot);
    if (template === null) continue;
    if (slot.kind === 'orchestrator') {
      updated.orchestrator.title = scaffold.team.orchestrator.title;
      updated.orchestrator.model = scaffold.team.orchestrator.model;
      updated.orchestrator.duty = scaffold.team.orchestrator.duty;
      updated.orchestrator.duties = scaffold.team.orchestrator.duties.slice();
      updated.orchestrator.boundaries = scaffold.team.orchestrator.boundaries.slice();
      updated.orchestrator.rules = scaffold.team.orchestrator.rules.slice();
      updated.orchestrator.fallback = scaffold.team.orchestrator.fallback;
      files.push({ rel: updated.orchestrator.template || `${templatesDir}/orchestrator.md`, content: template });
    } else {
      const scaffoldRole = scaffold.team.roles.find((role) => role.id === slot.id);
      if (!scaffoldRole) continue;
      const existing = updated.roles.find((role) => role.id === slot.id);
      if (existing) {
        existing.title = scaffoldRole.title;
        existing.mode = scaffoldRole.mode;
        existing.model = scaffoldRole.model;
        existing.duty = scaffoldRole.duty;
        existing.duties = scaffoldRole.duties.slice();
        existing.boundaries = scaffoldRole.boundaries.slice();
        existing.skills = scaffoldRole.skills.slice();
        existing.mcps = scaffoldRole.mcps.slice();
        existing.rules = scaffoldRole.rules.slice();
        existing.fallback = scaffoldRole.fallback;
        existing.constraints = scaffoldRole.constraints.slice();
      } else {
        updated.roles.push(JSON.parse(JSON.stringify(scaffoldRole)) as RoleMeta);
      }
      files.push({ rel: `${templatesDir}/${slot.id}.md`, content: template });
    }
    files.push({ rel: liveAgentPath(slot.id), content: template });
  }
  updated.version = scaffold.team.version;
  files.push({ rel: '.ocgi/team.yaml', content: teamToYaml(updated) });
  return { team: updated, files };
}
