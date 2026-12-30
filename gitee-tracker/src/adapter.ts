import type { TrackerProviderContainer } from '@openchamber/sdk';
import type { GiteeCall } from './api';
import type { GiteeIssue, GiteeNote } from './gitee';

// One container this tracker serves: either a repository's issues
// (repo:owner/repo) or an enterprise's issues (ent:enterprise).

export type GiteeListParams = {
  state: string;        // Gitee `state` query value
  query?: string;       // search text (server-side where Gitee supports it)
  assignee?: string;    // username filter
  creator?: string;     // username filter
  page: number;
  perPage: number;
};

export interface TrackerAdapter {
  readonly container: TrackerProviderContainer;
  /** Whether listIssues pushes the search text to Gitee (repos: yes, enterprises: no q param). */
  readonly supportsQuery: boolean;
  listIssues(params: GiteeListParams): Promise<GiteeIssue[]>;
  getIssue(number: string): Promise<GiteeIssue | null>;
  updateIssueState(number: string, stateId: string): Promise<GiteeIssue | null>;
  listComments(number: string): Promise<GiteeNote[]>;
  addComment(number: string, body: string): Promise<GiteeNote | null>;
  /**
   * Create a repo issue. Returns null when the container cannot create issues
   * (enterprise work items have no create endpoint).
   */
  createIssue(input: CreateIssueInput): Promise<GiteeIssue | null>;
}

/** Fields for creating a child issue under an existing one (parent_id = parent issue id). */
export interface CreateIssueInput {
  title: string;
  body: string;
  parentId?: number | null;
  issueType?: string;
}

export const COMMENT_PAGE_SIZE = 50;
export const CHILDREN_PAGE_BUDGET = 4;
