#!/usr/bin/env bash
# Lightweight consistency checks between the two extensions, the workflow docs
# and the packaged output. Run by scripts/build-all.sh (all/package modes).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { printf '  ok  %s\n' "$*"; }

node - "$ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const fail = (msg) => { console.error('FAIL: ' + msg); process.exit(1); };
const ok = (msg) => console.log('  ok  ' + msg);
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));

const trackerSrc = json('gitee-tracker/package.json');
const trackerDist = json('gitee-tracker/dist/gitee-tracker/package.json');
const scmSrc = json('gitee-scm/package.json');
const scmDist = json('gitee-scm/dist/gitee-scm/package.json');

// Extension ids / names / roles.
const expect = (cond, msg) => cond ? ok(msg) : fail(msg);
expect(trackerSrc.name === 'gitee-tracker' && trackerDist.name === 'gitee-tracker', 'extension id: gitee-tracker');
expect(scmSrc.name === 'gitee-scm' && scmDist.name === 'gitee-scm', 'extension id: gitee-scm');
expect(JSON.stringify(trackerSrc.openchamber.contributes.service.provides) === JSON.stringify(['tracker']), 'gitee-tracker provides only the tracker role');
expect(JSON.stringify(scmSrc.openchamber.contributes.service.provides) === JSON.stringify(['source-control']), 'gitee-scm provides only the source-control role');
expect(JSON.stringify(trackerSrc.openchamber) === JSON.stringify(trackerDist.openchamber), 'gitee-tracker dist manifest matches source');
expect(JSON.stringify(scmSrc.openchamber) === JSON.stringify(scmDist.openchamber), 'gitee-scm dist manifest matches source');

// Panel wiring and capability grants.
const tPanel = trackerSrc.openchamber.contributes.panel;
expect(tPanel.id === 'gitee-tracker' && tPanel.name === 'Gitee Tracker', 'tracker panel id/name: gitee-tracker / Gitee Tracker');
expect(tPanel.entry === 'panel/index.html', 'tracker panel entry: panel/index.html');
expect(fs.existsSync(path.join(root, 'gitee-tracker', tPanel.entry)), 'tracker panel entry file exists');
expect(fs.existsSync(path.join(root, 'gitee-tracker/dist/gitee-tracker', tPanel.entry)), 'tracker panel entry file exists in dist');
const caps = trackerSrc.openchamber.contributes.capabilities || [];
expect(caps.includes('prompt') && caps.includes('sessions'), 'tracker declares prompt + sessions capabilities for panel startSession');
expect(scmSrc.openchamber.contributes.panel.id === 'gitee-scm' && scmSrc.openchamber.contributes.panel.name === 'Gitee', 'scm panel id/name: gitee-scm / Gitee');
expect(!scmSrc.openchamber.contributes.panel.entry, 'scm has no panel entry (service only)');
expect(scmSrc.openchamber.engines && scmSrc.openchamber.engines.openchamber === '>=2.8.1', 'scm engines.openchamber >=2.8.1 inside openchamber block');
expect(trackerSrc.openchamber.engines && trackerSrc.openchamber.engines.openchamber === '>=2.8.2', 'tracker engines.openchamber >=2.8.2 inside openchamber block');

// team-studio: the Bot Studio panel extension (pure panel: files + filesystem globs, no service).
const teamSrc = json('team-studio/package.json');
const teamDist = json('team-studio/dist/team-studio/package.json');
expect(teamSrc.name === 'team-studio' && teamDist.name === 'team-studio', 'extension id: team-studio');
expect(JSON.stringify(teamSrc.openchamber) === JSON.stringify(teamDist.openchamber), 'team-studio dist manifest matches source');
const teamContributes = teamSrc.openchamber.contributes;
expect(!teamContributes.service, 'team-studio has no service (pure panel)');
expect(teamContributes.panel.id === 'team-studio' && teamContributes.panel.name === 'Bot Studio', 'team-studio panel id/name: team-studio / Bot Studio');
expect(teamContributes.panel.entry === 'panel/index.html', 'team-studio panel entry: panel/index.html');
expect(fs.existsSync(path.join(root, 'team-studio', teamContributes.panel.entry)), 'team-studio panel entry file exists');
expect(fs.existsSync(path.join(root, 'team-studio/dist/team-studio', teamContributes.panel.entry)), 'team-studio panel entry file exists in dist');
const teamCaps = teamContributes.capabilities || [];
expect(teamCaps.includes('files'), 'team-studio declares files capability for project .ocgi/.opencode reads/writes');
const teamGlobs = teamContributes.filesystem || [];
expect(teamGlobs.includes('~/.config/opencode') && teamGlobs.includes('~/.config/opencode/**'), 'team-studio filesystem globs cover ~/.config/opencode resource catalog');
for (const f of ['team-studio/panel/main.js', 'team-studio/dist/team-studio/panel/main.js', 'team-studio/dist/team-studio/README.md', 'team-studio/README.md']) {
  expect(fs.existsSync(path.join(root, f)), 'team-studio deliverable exists: ' + f);
}

// Tracker identifiers are Gitee string codes; scm must not declare the issues facet.
expect(trackerSrc.openchamber.contributes.tracker.identifier === 'short-code', 'tracker identifier: short-code');
expect(!('issues' in scmSrc.openchamber.contributes.sourceControl.capabilities), 'scm capabilities omit issues (string issue numbers handled by tracker)');

// Workflow docs and command templates.
for (const f of ['workflow/AGENTS.md', 'workflow/README.md', 'workflow/commands/gitee-requirement.md', 'workflow/commands/gitee-task.md', 'workflow/commands/gitee-bug.md', 'workflow/commands/gitee-review.md', 'workflow/commands/gitee-test.md', 'workflow/commands/gitee-deploy.md']) {
  expect(fs.existsSync(path.join(root, f)), 'workflow file exists: ' + f);
}
const wfReadme = read('workflow/README.md');
expect(!/不提供扩展面板页|没有\s*`?entry`?/.test(wfReadme), 'workflow README reflects the delivered Workflow panel (no stale "no panel" claim)');
expect(wfReadme.includes('Workflow 面板') && wfReadme.includes('panel/index.html') && wfReadme.includes('workflow/comment'), 'workflow README describes the Workflow panel routes/entry');
const agents = read('workflow/AGENTS.md');
for (const marker of ['以 `需求` 开头', '以 `任务` 开头', '以 `缺陷` 开头', 'closes I8', 'parent_id', 'New Worktree', '本次降级', '.ocgi/team.yaml', 'team/orchestrator']) {
  expect(agents.includes(marker), 'AGENTS.md marker: ' + marker);
}

// Root docs and scripts exist.
for (const f of ['README.md', 'package.json', 'scripts/build-all.sh', 'scripts/check-consistency.sh']) {
  expect(fs.existsSync(path.join(root, f)), 'root deliverable exists: ' + f);
}
const rootReadme = read('README.md');
for (const needle of ['gitee-tracker', 'gitee-scm', 'team-studio', 'Bot Studio', 'workflow/AGENTS.md', 'scripts/build-all.sh', 'Folder, ZIP, or URL', 'Day 0', 'parent_id']) {
  expect(rootReadme.includes(needle), 'root README mentions: ' + needle);
}
console.log('Consistency check OK');
NODE

step_done() { printf '  ok  consistency checks passed\n'; }
step_done
