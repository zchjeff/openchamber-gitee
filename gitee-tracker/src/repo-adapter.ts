import type { GiteeIssue, GiteeNote, GiteeProject } from './gitee';
import type { GiteeCall } from './api';
import { giteeApi, orNull, seg } from './api';
import type { GiteeListParams, TrackerAdapter } from './adapter';
import type { TrackerProviderContainer } from '@openchamber/sdk';

export const repoContainerId = (owner: string, repo: string): string => `repo:${owner}/${repo}`;

const COMMENTS_PAGE_SIZE = 50;

export class RepoAdapter implements TrackerAdapter {
  readonly container: TrackerProviderContainer;
  readonly supportsQuery = true;

  constructor(
    private readonly call: GiteeCall,
    readonly owner: string,
    readonly repo: string,
    name: string,
  ) {
    this.container = { id: repoContainerId(owner, repo), key: `${owner}/${repo}`, name };
  }

  listIssues(params: GiteeListParams): Promise<GiteeIssue[]> {
    return giteeApi<GiteeIssue[]>(this.call, 'GET', `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues`, {
      query: {
        state: params.state,
        page: String(params.page),
        per_page: String(params.perPage),
        sort: 'created',
        direction: 'desc',
        ...(params.query ? { q: params.query } : {}),
        ...(params.assignee ? { assignee: params.assignee } : {}),
        ...(params.creator ? { creator: params.creator } : {}),
      },
    }).then((issues) => issues ?? []);
  }

  getIssue(number: string): Promise<GiteeIssue | null> {
    return orNull(giteeApi<GiteeIssue>(this.call, 'GET', `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}`));
  }

  /**
   * Gitee updates an issue at the OWNER level: PATCH /repos/{owner}/issues/{number}
   * with `repo` in the form body (the swagger documents formData).
   * The swagger's state enum only lists open/progressing/closed — rejected is
   * sent anyway and TODO-verified against production.
   */
  updateIssueState(number: string, stateId: string): Promise<GiteeIssue | null> {
    return orNull(giteeApi<GiteeIssue>(this.call, 'PATCH', `/api/v5/repos/${seg(this.owner)}/issues/${seg(number)}`, {
      form: { repo: this.repo, state: stateId },
    }));
  }

  listComments(number: string): Promise<GiteeNote[]> {
    return giteeApi<GiteeNote[]>(this.call, 'GET', `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}/comments`, {
      query: { page: '1', per_page: String(COMMENTS_PAGE_SIZE), order: 'asc' },
    }).then((notes) => notes ?? []);
  }

  addComment(number: string, body: string): Promise<GiteeNote | null> {
    return orNull(giteeApi<GiteeNote>(this.call, 'POST', `/api/v5/repos/${seg(this.owner)}/${seg(this.repo)}/issues/${seg(number)}/comments`, {
      form: { body },
    }));
  }
  /**
   * Gitee creates an issue at the OWNER level: POST /repos/{owner}/issues with
   * `repo` in the form body. `parent_id` links the new issue under a parent
   * task; `issue_type` is an enterprise task type and is omitted when empty.
   * TODO-verified against production (no real token yet).
   */
  createIssue(input: { title: string; body: string; parentId?: number | null; issueType?: string }): Promise<GiteeIssue | null> {
    const form: Record<string, string> = { repo: this.repo, title: input.title, body: input.body };
    if (typeof input.parentId === 'number' && input.parentId > 0) form.parent_id = String(input.parentId);
    if (input.issueType) form.issue_type = input.issueType;
    return orNull(giteeApi<GiteeIssue>(this.call, 'POST', `/api/v5/repos/${seg(this.owner)}/issues`, { form }));
  }
}

/** Load a repo's display name; null when the repo does not answer. */
export const fetchRepoProject = async (call: GiteeCall, owner: string, repo: string): Promise<GiteeProject | null> =>
  orNull(giteeApi<GiteeProject>(call, 'GET', `/api/v5/repos/${seg(owner)}/${seg(repo)}`));
