// Configuration written by the Workflow panel setup wizard.
// Stored in the extension's own service data directory:
//   $OPENCHAMBER_SERVICE_DATA_DIR/workflow-config.json
// Shape: { token, instance, repos }. It takes priority over the Settings →
// Integrations → Gitee card for the /workflow/* routes; the tracker provider
// keeps using the integration card settings only.

import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeRepos, parseInstance } from './settings';

export type WorkflowWizardConfig = { token: string; instance: string; repos: string[] };

const dataDirOf = (dataDir?: string | null): string | null => {
  const value = (dataDir ?? process.env.OPENCHAMBER_SERVICE_DATA_DIR ?? '').trim();
  return value || null;
};

export const workflowConfigPath = (dataDir?: string | null): string | null => {
  const dir = dataDirOf(dataDir);
  return dir ? path.join(dir, 'workflow-config.json') : null;
};

export const readWorkflowConfig = async (dataDir?: string | null): Promise<WorkflowWizardConfig | null> => {
  const file = workflowConfigPath(dataDir);
  if (!file) return null;
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  const token = typeof record.token === 'string' ? record.token.trim().slice(0, 4096) : '';
  if (!token) return null;
  return {
    token,
    instance: parseInstance(typeof record.instance === 'string' ? record.instance : undefined),
    repos: normalizeRepos(Array.isArray(record.repos) ? record.repos : []),
  };
};

/** Write the wizard config with mode 0o600. Returns false when the data dir is not configured. */
export const writeWorkflowConfig = async (config: WorkflowWizardConfig, dataDir?: string | null): Promise<boolean> => {
  const file = workflowConfigPath(dataDir);
  if (!file) return false;
  const payload = JSON.stringify(
    {
      token: config.token.trim().slice(0, 4096),
      instance: parseInstance(config.instance),
      repos: normalizeRepos(config.repos),
    },
    null,
    2,
  ) + '\n';
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, payload, { mode: 0o600 });
  await chmod(file, 0o600);
  return true;
};

export const clearWorkflowConfig = async (dataDir?: string | null): Promise<boolean> => {
  const file = workflowConfigPath(dataDir);
  if (!file) return false;
  await rm(file, { force: true });
  return true;
};
