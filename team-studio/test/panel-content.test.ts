// Panel copy regression test: the three tabs and the key actions must stay in
// panel/main.ts, and the panel must stay wired to the .ocgi convention files.

import path from 'node:path';
import { describe, expect, test } from 'bun:test';

const root = path.resolve(import.meta.dir, '..');
const mainPath = path.join(root, 'panel', 'main.ts');
const teamPath = path.join(root, 'panel', 'team.ts');

describe('Bot Studio panel content', () => {
  test('main.ts exposes the three tabs and roster wording', async () => {
    const source = await Bun.file(mainPath).text();
    for (const needle of [
      'Bot Studio',
      "label: '团队'",
      "label: '编辑'",
      "label: '资源'",
      '在岗',
      '缺员',
      '本次降级',
      '从模板上线',
      '全部上线',
      '以模板为准同步',
      '代码编辑权限',
      '派生权限预览',
      '系统提示词',
      '有未保存修改',
      '保存',
      '初始化默认团队',
      'init-default-team',
      'defaultTeamScaffold',
    ]) {
      expect(source).toContain(needle);
    }
  });

  test('main.ts reads .ocgi/team.yaml and the OpenCode config dir, never hard-codes a service', async () => {
    const source = await Bun.file(mainPath).text();
    expect(source).toContain("'.ocgi/team.yaml'");
    expect(source).toContain("'~/.config/opencode'");
    expect(source).toContain('.opencode/agents/team');
    expect(source).not.toContain('serviceRequest');
    expect(source).not.toContain('startSession');
  });

  test('team.ts keeps the pure helpers the panel depends on', async () => {
    const source = await Bun.file(teamPath).text();
    for (const needle of [
      'export function parseYaml',
      'export function teamToYaml',
      'export function parseAgentMarkdown',
      'export function serializeAgentMarkdown',
      'export function permissionsFor',
      'export function slotsFrom',
      'export function parseJsonc',
    ]) {
      expect(source).toContain(needle);
    }
  });

  test('index.html hosts the panel root and script', async () => {
    const html = await Bun.file(path.join(root, 'panel', 'index.html')).text();
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<script src="main.js"></script>');
    expect(html).toContain('Bot Studio · 主理人团队');
  });
});
