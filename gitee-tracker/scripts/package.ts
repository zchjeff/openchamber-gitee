// Packages the installable extension folder into dist/gitee-tracker:
// a package.json with the OpenChamber manifest, the self-contained
// compiled service, the README, and the panel folder when one exists.

import { cp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '..');
const out = path.join(root, 'dist', 'gitee-tracker');
const exists = async (target: string): Promise<boolean> =>
  stat(target).then(() => true, () => false);

const source = await Bun.file(path.join(root, 'package.json')).json();
const manifest = {
  name: source.name,
  version: source.version,
  private: true,
  type: 'module',
  description: source.description,
  openchamber: source.openchamber,
};

const serviceEntry = path.join(root, 'service', 'main.js');
if (!(await exists(serviceEntry))) {
  console.error('service/main.js is missing: run `bun run build` before `bun run package`.');
  process.exit(1);
}

await rm(path.join(root, 'dist'), { recursive: true, force: true });
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
await cp(serviceEntry, path.join(out, 'service', 'main.js'));
await cp(path.join(root, 'README.md'), path.join(out, 'README.md'));
if (await exists(path.join(root, 'panel'))) {
  await cp(path.join(root, 'panel'), path.join(out, 'panel'), { recursive: true });
}

console.log(`Packaged ${path.relative(root, out)}`);
