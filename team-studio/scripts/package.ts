// Packages team-studio into dist/team-studio: manifest + built panel + README.
// Run `bun run build` first so panel/main.js exists.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  name: string;
  version: string;
  description?: string;
  openchamber?: unknown;
};

const required = ['panel/index.html', 'panel/main.js', 'README.md'];
for (const rel of required) {
  if (!existsSync(join(root, rel))) {
    console.error(`Missing ${rel}; run "bun run build" first`);
    process.exit(1);
  }
}

const out = isAbsolute('dist') ? 'dist' : join(root, 'dist');
const target = join(out, pkg.name);
rmSync(out, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const manifest = {
  name: pkg.name,
  version: pkg.version,
  private: true,
  type: 'module' as const,
  description: pkg.description ?? '',
  openchamber: pkg.openchamber,
};
writeFileSync(join(target, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');

cpSync(join(root, 'README.md'), join(target, 'README.md'));
cpSync(join(root, 'panel'), join(target, 'panel'), { recursive: true });

console.log(`Packaged ${relative(root, target) || target}`);
