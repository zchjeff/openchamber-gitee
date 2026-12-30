// Panel theme regression test: the Workflow panel must follow the host
// OpenChamber theme tokens (--oc-*). Hard-coded dark colours may only appear as
// fallbacks inside var(--oc-*, #hex) so light and dark host themes both stay
// readable.

import path from 'node:path';
import { describe, expect, test } from 'bun:test';

const root = path.resolve(import.meta.dir, '..');
const panelDir = path.join(root, 'panel');

const ALLOWED_FALLBACKS = new Set([
  '#151313', '#1c1b1a', '#282726', '#1a1918', '#191817', '#393836',
  '#cdccc3', '#b6b4ab', '#edb449', '#201606', '#5aa9d9', '#81af6c', '#d98678',
]);

const hexColors = (source: string): string[] => source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];

describe('workflow panel theme tokens', () => {
  test('index.html has no hard-coded hex colour outside a var(--oc-*, fallback)', async () => {
    const html = await Bun.file(path.join(panelDir, 'index.html')).text();
    const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
    expect(style.length).toBeGreaterThan(0);

    const fallbackPattern = /var\(\s*--oc-[a-z0-9-]+\s*,\s*(#[0-9a-fA-F]{3,8})\s*\)/g;
    const fallbacks = [...style.matchAll(fallbackPattern)].map((match) => match[1].toLowerCase());
    const withoutFallbacks = style.replace(fallbackPattern, '');

    expect(hexColors(withoutFallbacks)).toEqual([]);
    expect(fallbacks.length).toBeGreaterThan(0);
    expect(fallbacks.every((color) => ALLOWED_FALLBACKS.has(color))).toBe(true);
  });

  test('index.html exposes host tokens instead of a forced dark theme', async () => {
    const html = await Bun.file(path.join(panelDir, 'index.html')).text();
    const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';

    expect(html).not.toMatch(/data-oc-theme\s*=\s*["']dark["']/);
    expect(style).not.toMatch(/color-scheme\s*:\s*dark/i);

    for (const token of [
      '--oc-bg', '--oc-elevated', '--oc-border', '--oc-fg', '--oc-muted', '--oc-subtle',
      '--oc-muted-surface', '--oc-elevated-fg', '--oc-primary', '--oc-primary-fg',
      '--oc-primary-text', '--oc-info', '--oc-info-text', '--oc-success', '--oc-success-text',
      '--oc-warning', '--oc-warning-text', '--oc-error', '--oc-error-text',
      '--oc-hover', '--oc-active', '--oc-selection', '--oc-focus',
    ]) {
      expect(style).toContain(`var(${token},`);
    }
  });

  test('panel/main.ts has no hard-coded hex colours', async () => {
    const source = await Bun.file(path.join(panelDir, 'main.ts')).text();
    expect(hexColors(source)).toEqual([]);
  });
});
