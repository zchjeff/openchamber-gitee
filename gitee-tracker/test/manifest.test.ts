// Manifest compliance test: parse this extension's package.json and the
// packaged dist manifest with the reference OpenChamber SDK parser.
// The published 2.8.2 npm build predates the tracker `capabilities.fields`
// flag, so import the reference monorepo's parser (the same 2.8.2 version)
// and point its `zod` import at the local dev dependency.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, mock, test } from 'bun:test';

const root = path.resolve(import.meta.dir, '..');

const zodCandidates = [
  path.join(root, 'node_modules', 'zod'),
  path.join(root, '..', 'gitee-scm', 'node_modules', 'zod'),
  '/Users/zhangchanghong/.opencode/node_modules/zod',
];
const zodDir = zodCandidates.find((candidate) => existsSync(path.join(candidate, 'index.js')));
if (zodDir) {
  const zodEntry = pathToFileURL(path.join(zodDir, 'index.js')).href;
  mock.module('zod', () => import(zodEntry));
}

const { parseManifestJson } = await import(
  pathToFileURL(path.resolve(root, '..', '..', 'openchamber', 'packages', 'sdk', 'src', 'parse.ts')).href
);
const { requestedGuestCapabilities } = await import(
  pathToFileURL(path.resolve(root, '..', '..', 'openchamber', 'packages', 'sdk', 'src', 'manifest.ts')).href
);

const sourceManifest = path.join(root, 'package.json');
const distManifest = path.join(root, 'dist', 'gitee-tracker', 'package.json');

const buildDist = () => {
  const built = Bun.spawnSync({
    cmd: ['bun', 'run', 'build'],
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (built.exitCode !== 0) {
    throw new Error(`Failed to build service: ${built.stderr.toString()}`);
  }
  const packaged = Bun.spawnSync({
    cmd: ['bun', 'run', 'package'],
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (packaged.exitCode !== 0) {
    throw new Error(`Failed to package dist: ${packaged.stderr.toString()}`);
  }
};

describe('openchamber manifest', () => {
  test('source package.json parses with hostVersion 2.8.2', async () => {
    const result = parseManifestJson(await Bun.file(sourceManifest).text(), { hostVersion: '2.8.2' });
    if (!result.ok) console.error(result);
    expect(result.ok).toBe(true);
  });

  test('packaged dist/gitee-tracker/package.json parses with hostVersion 2.8.2', async () => {
    buildDist();
    const result = parseManifestJson(await Bun.file(distManifest).text(), { hostVersion: '2.8.2' });
    if (!result.ok) console.error(result);
    expect(result.ok).toBe(true);
  });

  test('manifest requests prompt and sessions capabilities for panel New Worktree actions', async () => {
    const result = parseManifestJson(await Bun.file(sourceManifest).text(), { hostVersion: '2.8.2' });
    if (!result.ok) console.error(result);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const requested = requestedGuestCapabilities(result.manifest.contributes);
    expect(requested).toContain('prompt');
    expect(requested).toContain('sessions');
  });
});
