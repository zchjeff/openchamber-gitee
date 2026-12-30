// Manifest compliance test: parse this extension's package.json and the
// packaged dist manifest with the reference OpenChamber 2.8.2 SDK parser.
// The service-spawning tests bypass manifest validation, so this guards the
// strict schema contract (transport.httpsUsername, presentation.urls.issue, ...).
//
// The reference monorepo's src/parse.ts imports `zod` but the checkout has no
// node_modules of its own; point that import at an existing local zod install
// (the sibling gitee-tracker's dev dependency, or this package's own) so the
// test runs without installing anything.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, mock, test } from 'bun:test';

const root = path.resolve(import.meta.dir, '..');

const zodCandidates = [
  path.join(root, 'node_modules', 'zod'),
  path.join(root, '..', 'gitee-tracker', 'node_modules', 'zod'),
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

const sourceManifest = path.join(root, 'package.json');
const distManifest = path.join(root, 'dist', 'gitee-scm', 'package.json');

const buildDist = () => {
  if (existsSync(distManifest)) return;
  const result = Bun.spawnSync({
    cmd: ['bun', 'run', 'scripts/package.ts'],
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    throw new Error(`Failed to package dist: ${result.stderr.toString()}`);
  }
};

describe('openchamber manifest', () => {
  test('source package.json parses with hostVersion 2.8.2', async () => {
    const result = parseManifestJson(await Bun.file(sourceManifest).text(), { hostVersion: '2.8.2' });
    expect(result.ok).toBe(true);
  });

  test('packaged dist/gitee-scm/package.json parses with hostVersion 2.8.2', async () => {
    buildDist();
    const result = parseManifestJson(await Bun.file(distManifest).text(), { hostVersion: '2.8.2' });
    expect(result.ok).toBe(true);
  });

  test('engines.openchamber lives inside the openchamber block', async () => {
    buildDist();
    for (const file of [sourceManifest, distManifest]) {
      const manifest = await Bun.file(file).json();
      expect(manifest.engines).toBeUndefined();
      expect(manifest.openchamber.engines).toEqual({ openchamber: '>=2.8.1' });
    }
  });

  test('pull request URL template uses Gitee /pulls/{number}', async () => {
    for (const file of [sourceManifest, distManifest]) {
      buildDist();
      const manifest = await Bun.file(file).json();
      const urls = manifest.openchamber.contributes.sourceControl.presentation.urls;
      expect(urls.changeRequest).toEqual(['/{owner}/{repo}/pulls/{number}']);
      expect(urls.issue).toEqual([]);
      const generated = `${'https://gitee.com'}${urls.changeRequest[0]
        .replace('{owner}', 'src-openeuler')
        .replace('{repo}', 'kernel')
        .replace('{number}', '2142')}`;
      expect(generated).toBe('https://gitee.com/src-openeuler/kernel/pulls/2142');
    }
  });
});
