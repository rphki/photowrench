# Development workflow

Use one local checkout and one writer at a time. People and agents use the same commands.
An implementation request normally ends with local checks passing and a verified link to
an open, ready-for-review PR against `main`. GitHub Actions run independently. The user
decides when to merge.

## Setup

Follow [Development](README.md#development) for Rust, Node.js and the app dependencies.
Use a recent Git, Bash (Git Bash on Windows) and GitHub CLI with access to the repository.
Use a GitHub `origin` such as `https://github.com/OWNER/REPO.git` or
`git@github.com:OWNER/REPO.git`. Run commands at the repository root.

```bash
npm ci
git config --get core.hooksPath    # .githooks
gh auth status                     # use gh auth login if needed
git status --short --branch
npm run test:workflow
```

Git needs read and push access. GitHub CLI needs to read checks and create PRs.
Local setup, credentials and client trust remain on each machine. The workflow tests
use temporary repositories and a simulated GitHub CLI. They never submit a real PR.

## Decide the scope first

- **Discuss or review** — inspect and report. Leave the checkout and remote alone.
- **Draft a proposal** — write only the requested [change spec](change-specs/README.md)
  as `Proposed`. Wait for an implementation request.
- **Implement** — follow the steps below, including submission unless explicitly excluded.
- **Local only** — add `--local` to start. Work from the cached `origin/main` without fetching,
  contacting GitHub, cleaning up branches or arming a submission reminder. Keep edits local
  and uncommitted. To submit later, deliberately start the same task without `--local`.
- **Pause or cancel** — stop work and preserve the checkout. Record outstanding steps in the
  spec only if edits are allowed. A new conversation alone never resumes submission.

## Terminal walkthrough

### Start

Inspect staged, unstaged and untracked work first. Read the relevant spec, current branch
and open PR. For unknown edits or uncertain ownership, resolve the conflict with the user
before switching branches. Never stash or discard their work automatically.

Choose a free ID in the [spec directory](change-specs/README.md). Replace the illustrative
stem and paths below with the actual task. Reuse an approved proposal if one exists.

```bash
git status --short --branch
git diff
git diff --cached
npm run task:start -- PW-1234-example
npm run task:check
```

`task:start -- <spec-stem>` fetches `origin/main`, checks for collisions and creates
`feature/PW-1234-example` from that revision. A fix such as `FIX-1234-example` uses
`fix/FIX-1234-example`. The command prints the branch and remaining edits. It can carry
a local proposal forward. Write the spec before implementing, then update the relevant
guides listed in [AGENTS.md](AGENTS.md).

### Review and submit

Inspect the whole change, including commits already pushed. Test the acceptance criteria,
run local checks and mark the spec `Implemented`. Stage only reviewed files. Inspect new
files as well as tracked edits. Include both paths of a rename.

```bash
npm run check:all
git diff origin/main...HEAD
git add -- change-specs/PW-1234-example.md src/lib/Editor.svelte
git diff --cached -- change-specs/PW-1234-example.md src/lib/Editor.svelte
git status --short
git rev-parse HEAD
```

Copy the full SHA you just reviewed and supply actual verification notes, including
manual tests, skipped checks and remaining limitations. For example, in Bash:

```bash
read -r reviewed_sha   # paste the reviewed SHA and press Return
npm run task:submit -- "$reviewed_sha" "Checked keyboard navigation. WASM Clippy skipped." \
  change-specs/PW-1234-example.md src/lib/Editor.svelte
```

Set `reviewed_sha` to the reviewed SHA before running the command. Each following path selects one
whole staged file. If a file contains unrelated hunks, stop and separate them with the
user before submission. The command refuses mixed staged and unstaged edits in selected
files. Other staged files stay in the index. Checks run in the current checkout, so inspect
unrelated local changes for effects on the results.

Submission runs `npm run check:all` again, commits the selected paths through the normal
Git hooks, pushes without force and creates or reuses the PR. Its initial title and summary
come from the spec. Existing descriptions are preserved. Verify the printed URL and SHA.
Report the link and local results immediately. A submitted PR may still have failing checks.

### Resume, switch agents or recover

Open the same folder in the next client. Ask it to resume the specific task. No chat export
is needed. Inspect the spec's progress and decisions, `git status`, both diffs, prior commits
and any PR feedback. Run `npm run task:start -- PW-1234-example` again for a known task.
For an existing local branch without a workflow record, inspect its provenance and use
`--resume` after confirming ownership. Adopted branches are excluded from automatic deletion.
If only the remote branch exists, inspect it and check it out locally before using `--resume`.

`npm run task:check` is read-only. It prints local state and, for registered online tasks,
the remote tip, PR and current checks once. For follow-up edits, repeat the review and
submission steps with the new SHA and changed paths. The original PR receives the new commits.

| Situation | Recovery |
| --- | --- |
| Local checks failed | Fix task-related errors, restage the affected paths and review again. |
| Authentication or connectivity failed | Check `gh auth status`, Git access and the remote. Restore access and inspect task state before retrying. |
| Commit succeeded but push or PR creation stopped | Inspect `git log origin/main..HEAD` and `task:check`. Retry submission with the reviewed current SHA and notes, omitting paths when everything is committed. |
| Remote diverged or PR head is stale | Fetch and compare both histories. Resolve the discrepancy with the user before retrying. Never force-push. |
| Existing PR is closed, merged, draft or ambiguous | Confirm the intended next step with the user. Do not silently reopen, publish or replace it. |

### Optional CI monitoring

Only on explicit request, return the verified PR link first and run
`npm run task:check -- --watch`. It waits for the frontend, three Rust jobs and web build
on that PR revision. It ignores deployment, reports unsuccessful checks and stops if the
PR head changes. Interrupt to stop waiting. There is no fixed time limit.

Inspect failures with `gh pr checks` and the linked Actions logs. For task-related failures,
fix the cause, run local checks, submit to the same PR and watch its new head. The person
or agent doing the work tracks the limits across commands. Stop after three unsuccessful
correction rounds. Retry clear infrastructure failures at most once per submission. Never
weaken a test to pass CI. Report blockers, skipped checks and unresolved failures.

## Merge requirements for main

The active [Protect main ruleset](https://github.com/rphki/photowrench/rules/30126900)
targets only `refs/heads/main`. It blocks direct pushes, force pushes and deletion. The
bypass list is empty, including for administrators. Use a pull request and resolve all
review conversations. The required approval count is zero, so an author with merge access
can merge their own PR. The branch does not have to be up to date with `main`, but merge
conflicts must be resolved. The ruleset adds no signing, linear history, merge queue or
deployment requirement.

GitHub enforces these checks independently of agent monitoring. Each context must come
from the GitHub Actions app (integration ID `15368`).

| Workflow | Required check | What it covers |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | `frontend` | Workflow tests, type checking and frontend build |
| CI | `rust (ubuntu-latest)` | Linux tests, formatting, Clippy and WASM Clippy |
| CI | `rust (macos-latest)` | macOS tests and Clippy |
| CI | `rust (windows-latest)` | Windows tests and Clippy |
| [Web app](.github/workflows/web.yml) | `build` | WASM, generated declarations and web build |

The web workflow skips `deploy` on PRs. Merging updates `main` and triggers the web build
and deployment to GitHub Pages. Requiring that deployment before merge would put it in
the wrong order.

### Diagnose a blocked PR

1. Open the PR's merge panel and **Checks** tab. On its branch, run `gh pr checks --required`
   and `gh pr view --json headRefOid,mergeStateStatus`. Compare the head with `git rev-parse HEAD`.
2. For a pending job, inspect its runner queue. For a missing job, compare the exact job name,
   app and PR trigger with the ruleset. Coordinate any future job rename with the ruleset
   and the optional watcher in `scripts/task.mjs`.
3. Open a failed job's logs. Ask an agent to fix the specific failure on the existing PR
   and monitor CI, or follow the manual submission steps above. Recheck the latest head
   and required results after every push. Previous results cannot verify new commits.
4. Address outstanding review threads and mark them resolved on GitHub. Check the merge
   panel again for missing checks, conflicts and unresolved discussions.

### Review, merge and cleanup

Stay on the branch for feedback. Review the diff and check results on GitHub. Merge only
when the user decides to do so. Agents need an explicit merge request.
GitHub cannot distinguish the owner from an agent using the same credentials.

GitHub's repository-wide **Automatically delete head branches** setting removes eligible
remote branches after merge, regardless of client or branch name. Other protections may
keep a branch. Closing without merging leaves it in place. Local branches remain untouched
until the separate cleanup check below.

At the next independent online task start, the script checks the previous PR once. Report
failed checks with its URL without taking over the earlier task. A prior CI failure alone
does not block a new task. GitHub or Git access problems may prevent starting safely.

Local cleanup requires a clean checkout, workflow-created branch, verified merged PR,
matching final PR head and local tip, and a successful fast-forward of `main`. This works
with squash merges and after remote branch removal. If evidence is missing, keep the branch.
The script never deletes a remote branch. See [architecture](ARCHITECTURE.md) for local records.

### Inspect or roll back repository settings

Before editing, record the current settings outside the checkout. Save any existing ruleset's
full details, including targets, enforcement, checks and bypass actors. Check for overlapping
rules and classic protection. These read-only commands show the current configuration:

```bash
gh api repos/rphki/photowrench/rulesets
gh api repos/rphki/photowrench/rulesets/30126900
gh api repos/rphki/photowrench/rules/branches/main
gh api repos/rphki/photowrench/branches/main --jq .protected
gh api repos/rphki/photowrench --jq .delete_branch_on_merge
```

An administrator can restore the two settings independently. Confirm the repository and
ruleset ID before acting and preserve unrelated protections.

- Under **Settings → Rules → Rulesets**, restore the saved version of **Protect main**.
  If it was absent in the baseline, disable it first, verify the effective rules and remove
  only that ruleset to restore absence. Removing the last protection permits direct pushes.
- Under **Settings → General → Pull Requests**, restore the previous value of **Automatically
  delete head branches**. Disabling it cannot recover previously deleted branches.

Repeat the applicable read-only queries and compare with the saved baseline. Omit the
individual ruleset lookup after removal. Confirm unrelated rules and the other setting
remain intact. Test destructive operations only in a disposable repository.

## Client setup and reminders

Run clients from this checkout. Allow the reviewed project hooks to run Node and Git and
access local task metadata. Separately allow the task commands to write Git state and reach
GitHub when needed. Never commit credentials or personal approval settings.

| Client | Versioned configuration | Local activation and verification |
| --- | --- | --- |
| Codex | `.codex/hooks.json` | Trust the project, review hooks in `/hooks` where available and start a fresh turn. Check `UserPromptSubmit` and `Stop`. |
| Claude Code | `.claude/settings.json` | Review project settings and hook trust. Check `/hooks` for `UserPromptSubmit` and both `Stop` handlers. Verify `AGENTS.md` loads in `/memory`, or explicitly read it. |
| Cursor | `.cursor/hooks.json` | Open the project root, enable project hooks and inspect Hooks settings or output for `beforeSubmitPrompt` and `stop`. |

On each client, submit a harmless discussion prompt. Verify that the Git directory's
`photowrench-turn.json` has the client's session marker and no armed branch. In a disposable
checkout, start a test implementation and check the branch marker. Stopping before submission
can request one review of the outstanding task. A later prompt clears the earlier intent.
Hooks store no prompt text. Submission attempts disarm the reminder even on failure.

If the client lacks hook support, permissions or a writable Git directory for hooks, use
the same task commands and completion rules manually. Hooks never authorize submission.
To support another client, map its prompt and stop events to `scripts/task-hook.mjs`,
adapt its session and continuation fields and add a fixture to `scripts/task.test.mjs`.
Keep Git and GitHub operations in the shared command implementation.
