// Packages the installable extension folder into dist/gitee-scm:
// a package.json with the OpenChamber manifest, the self-contained
// compiled service, and the README.

import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const out = path.join(root, 'dist', 'gitee-scm');

const source = await Bun.file(path.join(root, 'package.json')).json();
const manifest = {
  name: source.name,
  version: source.version,
  private: true,
  type: 'module',
  description: source.description,
  openchamber: source.openchamber,
};

await rm(path.join(root, 'dist'), { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await cp(path.join(root, 'service', 'main.js'), path.join(out, 'service', 'main.js'));
await cp(path.join(root, 'README.md'), path.join(out, 'README.md'));

console.log(`Packaged ${path.relative(root, out)}`);
