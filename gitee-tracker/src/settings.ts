// Settings stored through the extension's integration card
// (Settings → Integrations → Gitee). Keys follow the manifest's
// contributes.integration.settings ids: `token`, `instance`, `repos` and
// `enterprises`.

export const MAX_REPOS = 20;
export const MAX_ENTERPRISES = 5;
export const DEFAULT_INSTANCE = 'https://gitee.com';

export type TrackerSettings = { repos: string[]; enterprises: string[]; token: string; instance: string };

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ENTERPRISE_PATTERN = /^[A-Za-z0-9_.-]+$/;

const normalizeEntries = (entries: readonly unknown[], pattern: RegExp, cap: number): string[] => {
  const seen = new Set<string>();
  const found: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || !pattern.test(trimmed)) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(trimmed);
    if (found.length >= cap) break;
  }
  return found;
};

const parseList = (value: string | undefined, pattern: RegExp, cap: number): string[] => {
  return normalizeEntries((value ?? '').split(/[\n,]+/), pattern, cap);
};

/** Normalize a list of owner/repo entries: trim, validate, case-insensitive dedupe, cap at MAX_REPOS. */
export const normalizeRepos = (values: readonly unknown[]): string[] => normalizeEntries(values, REPO_PATTERN, MAX_REPOS);

export const parseInstance = (value: string | undefined): string => {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/.test(trimmed)) return DEFAULT_INSTANCE;
  try {
    return new URL(trimmed).origin;
  } catch {
    return DEFAULT_INSTANCE;
  }
};

export const parseTrackerSettings = (settings: Record<string, string>): TrackerSettings => ({
  repos: parseList(settings.repos, REPO_PATTERN, MAX_REPOS),
  enterprises: parseList(settings.enterprises, ENTERPRISE_PATTERN, MAX_ENTERPRISES),
  token: (settings.token ?? '').trim().slice(0, 4096),
  instance: parseInstance(settings.instance),
});

/** Parse a Gitee `repository` object (or an owner/repo container key) into owner + repo. */
export const repoRefOf = (repository: { namespace?: { path?: string | null } | null; path?: string | null; full_name?: string | null } | null | undefined): { owner: string; repo: string } | null => {
  const owner = repository?.namespace?.path;
  const repo = repository?.path;
  if (owner && repo) return { owner, repo };
  const fullName = repository?.full_name;
  if (fullName && fullName.includes('/')) {
    const [head, ...tail] = fullName.split('/');
    if (head && tail.length > 0) return { owner: head, repo: tail.join('/') };
  }
  return null;
};
