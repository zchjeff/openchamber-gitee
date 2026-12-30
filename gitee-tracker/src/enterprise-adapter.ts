import type { GiteeEnterprise, GiteeIssue, GiteeNote } from './gitee';
import type { GiteeCall } from './api';
import { giteeApi, orNull, seg } from './api';
import { repoRefOf } from './settings';
import type { GiteeListParams, TrackerAdapter } from './adapter';
import type { TrackerProviderContainer } from '@openchamber/sdk';

export const enterpriseContainerId = (enterprise: string): string => `ent:${enterprise}`;

const COMMENTS_PAGE_SIZE = 50;

/**
 * Gitee enterprise issues (GET /api/v5/enterprises/{enterprise}/issues).
 * TODO-verify against a real enterprise: the enterprise list endpoint takes
 * no `q` (search is post-filtered by this service). State updates use the
 * documented enterprise PATCH endpoint; comments have no enterprise POST
 * endpoint in the swagger, so they resolve the issue's repository first.
 */
export class EnterpriseAdapter implements TrackerAdapter {
  readonly container: TrackerProviderContainer;
  readonly supportsQuery = false;

  constructor(
    private readonly call: GiteeCall,
    readonly enterprise: string,
    name: string,
  ) {
    this.container = { id: enterpriseContainerId(enterprise), key: enterprise, name, kind: 'project' };
  }

  listIssues(params: GiteeListParams): Promise<GiteeIssue[]> {
    return giteeApi<GiteeIssue[]>(this.call, 'GET', `/api/v5/enterprises/${seg(this.enterprise)}/issues`, {
      query: {
        state: params.state,
        page: String(params.page),
        per_page: String(params.perPage),
        sort: 'created',
        direction: 'desc',
        ...(params.assignee ? { assignee: params.assignee } : {}),
        ...(params.creator ? { creator: params.creator } : {}),
      },
    }).then((issues) => issues ?? []);
  }

  getIssue(number: string): Promise<GiteeIssue | null> {
    return orNull(giteeApi<GiteeIssue>(this.call, 'GET', `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}`));
  }

  /** PATCH /enterprises/{enterprise}/issues/{number} with `state` in the form body. */
  async updateIssueState(number: string, stateId: string): Promise<GiteeIssue | null> {
    return orNull(giteeApi<GiteeIssue>(this.call, 'PATCH', `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}`, {
      form: { state: stateId },
    }));
  }

  listComments(number: string): Promise<GiteeNote[]> {
    return giteeApi<GiteeNote[]>(this.call, 'GET', `/api/v5/enterprises/${seg(this.enterprise)}/issues/${seg(number)}/comments`, {
      query: { page: '1', per_page: String(COMMENTS_PAGE_SIZE) },
    }).then((notes) => notes ?? []);
  }

  /** The enterprise API has no comment-create endpoint; post through the issue's repository. TODO-verify against production. */
  async addComment(number: string, body: string): Promise<GiteeNote | null> {
    const issue = await this.getIssue(number);
    if (!issue) return null;
    const repoRef = repoRefOf(issue.repository);
    if (!repoRef) return null;
    return orNull(giteeApi<GiteeNote>(this.call, 'POST', `/api/v5/repos/${seg(repoRef.owner)}/${seg(repoRef.repo)}/issues/${seg(number)}/comments`, {
      form: { body },
    }));
  }
  /** The enterprise API has no issue-create endpoint: child tasks are created in repo containers only. */
  createIssue(): Promise<GiteeIssue | null> {
    return Promise.resolve(null);
  }
}

/** Load an enterprise's display name; null when it does not answer. */
export const fetchEnterprise = async (call: GiteeCall, enterprise: string): Promise<GiteeEnterprise | null> =>
  orNull(giteeApi<GiteeEnterprise>(call, 'GET', `/api/v5/enterprises/${seg(enterprise)}`));
