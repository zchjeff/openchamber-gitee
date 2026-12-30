# gitee-scm

An [OpenChamber](https://openchamber.com) source-control extension for
[Gitee](https://gitee.com) (码云). It adds Gitee as a forge that OpenChamber
can read and manage pull requests on.

## Features

- **Pull requests** — list, inspect (context, changed files, diffs, patches),
  branch status, live summaries, and head/source resolution.
- **Comments** — read, post, edit, and delete pull-request comments.
- **Labels & reviewers** — replace a pull request's label set; replace its
  testers (Gitee's reviewer role).
- **State** — open / close pull requests.
- **Merge** — merge, squash, or rebase merge.
- **Create & update** — create pull requests (same-repo and fork),
  update title/body.
- **Projects** — repository detection, upstream/fork resolution, branch list.

All operations run through the OpenChamber host's outbound proxy — the service
never touches the network directly, and the Gitee token is only ever attached
by the host.

### Not supported (and why)

- **Issues** — Gitee issue numbers are strings (e.g. `I6MXG`) while the
  OpenChamber source-control issue model requires integer numbers, so the
  issues facet cannot be implemented correctly. PR numbers on Gitee are
  integers, so pull requests are unaffected.
- **Reviews / review threads / review drafts** — Gitee has no API that maps
  to OpenChamber's review model (approve / request-changes verdicts, review
  threads, drafts). The closest Gitee concepts (testers and PR test results)
  are surfaced as *reviewers* instead.
- **CI checks** — no CI state endpoint exists in the Gitee v5 API.
- **Draft PRs** — Gitee does not support draft pull requests; titles prefixed
  with `WIP:` are recognized as drafts when reading (a `WIP: ` prefix is
  applied on create when a draft is requested).

## Install

1. Build and package the extension:

   ```sh
   bun install
   bun run build
   bun run package    # writes dist/gitee-scm/
   ```

2. Install `dist/gitee-scm/` as an extension under **Settings → Extensions →
   Folder, ZIP, or URL**: paste the absolute path of the folder (or zip it
   and pick it with **Browse ZIP archive**), click **Add**, and approve the
   permissions (local service, `git` exec) in the review dialog.

3. Create a Gitee personal access token at
   [gitee.com/profile/personal_access_tokens](https://gitee.com/profile/personal_access_tokens/new)
   (scopes: `projects`, `pull_requests`, `issues`, `notes`, `user_info`) and
   add it in OpenChamber under the Gitee integration settings.

The default instance is `https://gitee.com`; additional Gitee Enterprise
origins can be entered as custom instances when adding the provider.

## Build & test

Requires [Bun](https://bun.sh) ≥ 1.4 and Node.js ≥ 20 (the service runs on
Node; tests run on Bun).

```sh
bun install        # dev dependencies + the local @openchamber/sdk shim
bun run build      # compile service/main.ts → service/main.js
bun run typecheck  # tsc --noEmit
bun test test/     # integration tests against a Gitee-shaped fake forge
bun run package    # assemble dist/gitee-scm/
```

The tests spawn the compiled service exactly like the OpenChamber host does
(`OPENCHAMBER_SERVICE_PORT`, `OPENCHAMBER_SERVICE_TOKEN`,
`OPENCHAMBER_HOST_CALLBACK_URL`), stand up a fake Gitee v5 forge and an
outbound proxy that mirrors the host contract, and exercise auth, every read
route, and every mutation route including failure and reconciliation paths.

> The `node_modules/@openchamber/sdk` inside this folder is a local shim that
> re-exports the SDK runtime module from the OpenChamber monorepo checkout;
> the compiled `service/main.js` bundles it and has no runtime dependencies.

## Implementation notes

- The service speaks Gitee API v5 (`https://gitee.com/api/v5`) with
  `Authorization: Bearer <token>` (set by the host).
- Pull-request URLs use `/{owner}/{repo}/pulls/{number}` templates (Gitee's
  real pull-request web path; generated links match pasted Gitee PR URLs).
- `sharedNumberSpace` is `false` because Gitee issues and PRs have separate
  number spaces (and issues aren't supported at all).
- Comment edit/delete verifies server-side that the comment really sits on
  the targeted pull request before mutating it (409
  `SOURCE_CONTROL_MUTATION_TARGET_INVALID` otherwise).
- Mutations follow the three-phase OpenChamber contract: `resolveTarget`
  (verifies head/base/SHA against what the user saw, 409 on drift) →
  `perform` → `reconcile` (idempotent outcome verification; answers
  `outcome-unknown` when the result can't be confirmed).

## Unverified Gitee API details

The Gitee public API is rate-limited to 60 requests/hour per IP for anonymous
callers, which the development probes exhausted. The following details
follow the official v5 documentation and are implemented (and marked
`TODO-verify` in `service/main.ts`), but were not confirmed against the live
API. All routes below were confirmed to *exist* via anonymous 401/405 probes:

- `GET /repos/{o}/{r}/pulls/{n}.diff` — the raw diff endpoint. Probe returned
  the PR JSON instead of a diff; the service falls back to assembling the
  diff from the per-file `patch.diff` of the files endpoint.
- `PATCH /repos/{o}/{r}/pulls/{n}` with `{ state }` — close/reopen a PR via
  the PR endpoint (docs list `state` among PATCH params).
- `PATCH /repos/{o}/{r}/pulls/comments/{id}` — edit a PR comment (DELETE is
  confirmed to exist; PATCH follows the issue-comment sibling).
- `PUT /repos/{o}/{r}/pulls/{n}/labels` with a JSON array of names — replace
  the whole label set (docs show a `["a","b"]` body).
- `POST` / `DELETE /repos/{o}/{r}/pulls/{n}/testers` with
  `{ "testers": "user1,user2" }` — add/remove testers (reviewers) as a
  comma-separated string.
- `PUT /repos/{o}/{r}/pulls/{n}/merge` body params — `merge_method`
  (`merge` | `rebase`), `squash` (boolean), `force_merge`, `title`,
  `description`, per the docs.
- `GET /repos/{o}/{r}/contents/{path}?ref=` — used for file reads (the raw
  endpoint requires a token even for public repos); confirm behavior with a
  token attached.
- `GET /repos/{o}/{r}/pulls/option_testers` — candidate testers list;
  falls back to collaborators when it 404s.

## License

MIT
