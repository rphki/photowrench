# PW-0014: Shared development and pull request workflow for coding agents

- **Status:** Implemented
- **Type:** Change

## Summary
Use one local PhotoWrench checkout with Codex, Claude Code or Cursor, one agent at a time.
By default, an implementation task ends when local checks pass and the agent verifies the
submitted PR against `main` and returns its URL. GitHub Actions run independently. Switching
agents preserves the branch, work in progress and PR. The user decides when to merge.

## Motivation
The existing Git hooks run checks when an agent commits or pushes. An agent can still finish
with all edits on local `main`. A shared workflow should make submission predictable and let
another agent resume the task without access to the previous conversation.

## Scope
Cover local implementation tasks, fixes, follow-up changes, handoffs and submission to GitHub.
Use the existing change specs, checks, Git hooks and CI. Keep the workflow usable from a terminal.

Exclude simultaneous writers, additional worktrees, automatic merges, release changes and
provider-specific skills. PW-0015 covers protection of `main`
and automatic deletion of remote PR branches on GitHub.
No change to the app or its users' photos.

## Behaviour

### Decide what the user requested

| Request | Expected result |
| --- | --- |
| Discuss, plan, inspect or review only | Report findings. Leave files, branches, index and remote untouched. |
| Write a spec for review | Write only the requested proposal. Leave it at `Proposed` and wait for an implementation request. |
| Implement a change or fix | Start or resume the task and submit it automatically once verified. |
| Work locally only | Keep the work local. Skip commit, push and PR creation unless separately requested. |
| Pause, cancel or hand off | Stop submission and preserve the current work. Record progress in the spec only when edits are allowed. |

Explicit user instructions override the defaults. Opening a project, ending a chat turn or
finding existing edits never authorizes submission on its own.

### Start or resume

1. Inspect the current branch, staged and unstaged changes, untracked files, relevant specs
   and any associated PR. Identify which changes belong to this task before touching them.
2. When starting a new implementation task, first check the previous task's PR once, if
   identified. Report any failed checks on its latest revision with the PR link. If the
   status is unavailable, say so. Do not wait, retry checks or change the prior task unless
   requested. A previous CI failure alone does not block the new task.
   Fetch `origin/main`, check the previous task for safe cleanup as described below and
   branch from the fetched revision before implementation.
   Use the spec filename without its extension, prefixed with `feature/` for PW or `fix/` for FIX.
   Reuse a reviewed proposal, including one still untracked locally. Otherwise allocate the next
   free ID and write the spec first. Check for collisions before creating the branch or spec.
3. For a continuation, reuse the existing branch and open PR, even after switching agents.
   Read the spec, local diff, commits and PR feedback. Respect prior decisions. When useful,
   record completed steps, remaining work and unresolved decisions in the spec for the next agent.
4. If another task has unfinished edits, branch ownership is ambiguous or switching would
   overwrite work, explain the conflict and ask how to proceed. Preserve unrelated staged,
   unstaged and untracked files. Never silently stash, reset, clean or discard user work.

### Submit and follow up

1. Verify the acceptance criteria, update relevant documentation and mark the spec
   `Implemented`. Review the entire proposed PR diff, including commits already on the branch.
2. Run `npm run check:all` before committing. Resolve task-related failures and rerun checks.
   Commit only the reviewed task changes, including the spec. Preserve unrelated staged entries.
   If a file contains edits that cannot be confidently separated, stop and explain the overlap.
3. Push the task branch to `origin` without force. Never commit or push directly to `main`.
   Create one ready-for-review PR against `main` using the spec ID and title. Include the
   summary, verification results, skipped checks and remaining limitations.
4. Reuse an existing open PR for the same repository, branch and base. Preserve human edits
   to its description. A retry after a successful push or interrupted PR creation must recover
   the existing state without duplicate commits or PRs. A closed, unmerged PR requires a decision
   before reopening or replacing it.
5. Verify that the PR is open and ready for review against `main` and that the remote branch
   and PR head match the local commit. Return the PR URL and local verification results
   immediately. This completes the default task even if GitHub Actions have yet to start.
   Neither the agent nor stop hooks wait for CI, retry checks or trigger follow-up work by
   default. Submission alone makes no claim about mergeability.
6. Stay on the task branch for follow-ups. Never merge automatically. The user decides when
   to merge and must explicitly request any merge performed by an agent.

### Monitor CI on explicit request

- Only when the user requests CI monitoring, share the verified PR link first, then wait
  for all required PR checks on the current revision. There is no fixed time limit.
  Ignore superseded results and exclude post-merge deployments.
- Diagnose failures, fix task-related causes, rerun local checks and push to the same PR.
  Verify the new head and monitor its checks. Stop after three unsuccessful correction
  rounds. Never weaken tests or requirements to obtain a passing result.
- For a clear infrastructure failure, retry the affected checks at most once per submission.
  Report final results, blockers or exhausted retries. Respect a request to stop monitoring.

### Clean up the previous local branch

At the start of the next independent implementation task, automatically remove the previous
local task branch only when **all** of the following hold:

- The workflow created the branch and can identify its repository and PR unambiguously.
  A matching name alone is insufficient. Exclude `main`, legacy and unknown branches.
- GitHub confirms the PR was merged into `main`. Its final head SHA matches the local tip,
  even if GitHub already deleted the remote branch. For squash merges, compare against the
  PR head recorded at merge time, since the squash commit has a different SHA.
- The checkout is clean, all work is published and switching to `main` and updating it from
  `origin/main` by fast-forward only has succeeded. Recheck the branch tip before deletion.

If any check fails, keep the branch and report why. An open or closed-but-unmerged PR,
unavailable GitHub, local edits or extra commits always prevent deletion. Leave remote
branch deletion to GitHub. Never run cleanup on a discussion, spec review or task resumption.

## Technical approach

Keep the policy in `AGENTS.md` and the detailed procedure in `WORKFLOW.md`. Expose three npm
commands backed by shared repository scripts. All clients use the same Git and GitHub logic.

| Command | Responsibility |
| --- | --- |
| `npm run task:start -- <spec-stem>` | Check ownership and prerequisites. For a new task, report previous PR failures and check for safe cleanup. Create or resume the task branch. |
| `npm run task:check` | Read-only report of task, local changes, checks, branch, remote commit, PR and CI state. |
| `npm run task:submit` | Validate the reviewed change selection, run local checks, commit, push and verify the submitted PR using GitHub CLI. Return its URL without waiting for CI. |

Use explicit reviewed paths or hunks. Never assume the current index belongs to the task.
Keep existing pre-commit and pre-push checks active. Report missing tools, credentials,
permissions, network failures or divergent history with the last successful step and a safe
way to resume. Never bypass checks or silently treat an unavailable remote as an absent PR.

Add thin adapters for Codex `Stop`, Claude Code `Stop` and Cursor `stop` where supported.
Preserve Claude's existing setup and validation hooks. Scope reminders to an explicitly
started implementation in the current session and checkout. A new session must deliberately
resume the task. Re-evaluate the latest user request before continuing. On uncertain intent,
pause, cancellation or a blocker, suppress automatic continuation. Bound retries to prevent loops.
Hooks may request that the agent finish missing steps. They never commit, push or open PRs.
The same commands and completion criteria apply when hooks are unavailable or disabled.

## Acceptance criteria

Test Git operations in disposable repositories with a test remote and simulated GitHub responses.
Verify each supported client's hook behaviour separately.

- A new PW task and a FIX task each start from fetched `origin/main` with the correct branch
  prefix. A proposal written before branch creation is preserved.
- Codex starts a change, Claude Code resumes it before submission and Cursor adds a follow-up
  after submission. All three use the same checkout, spec, branch and single PR.
- A discussion or spec-only request with unfinished edits from a prior session triggers no
  submission. A local-only request and a later pause both suppress submission reminders.
- An unrelated staged IDE file stays staged with identical contents and is absent from the PR.
  Ambiguous overlapping edits are preserved and reported.
- Failing local checks prevent submission. Missing authentication, a rejected push and
  interrupted PR creation can each be retried safely. A stale PR head fails verification.
- Default submission returns the verified PR URL without polling CI. Pending or failed
  remote checks cannot trigger a stop-hook reminder, automatic retry or correction.
- The next implementation task reports failures on the previous PR once, without changing
  that PR or waiting for checks to finish.
- With explicit monitoring, checks running longer than five minutes remain under observation.
  A new push invalidates earlier results. Infrastructure retries stop after one attempt and
  unsuccessful correction rounds stop after three.
- An incomplete active task triggers a bounded reminder on supported clients. A completed
  task, a blocker or an unrelated turn cannot cause a continuation loop.
- Both normal and squash merges allow safe local cleanup at the next new task, including
  after remote deletion. Unmerged, unknown, dirty or advanced branches survive intact,
  as do branches whose merge status cannot be verified. No test merges a live PR or writes
  to the production repository.

### Documentation acceptance criteria

- [x] A developer starting at `README.md` and an agent starting at `AGENTS.md` can both
  reach the same `WORKFLOW.md` procedure. The entry points agree on when a task is complete.
- [x] From a fresh checkout, a developer can follow the documented prerequisites and command
  examples to start, check, submit and resume a task without an agent in a test repository.
- [ ] For Codex, Claude Code and Cursor, verify the documented setup, hook activation check
  and fallback when hooks are disabled. Walk through a handoff without the original chat.
- [x] `AGENTS.md` identifies the documents to update for each kind of change.
  `ARCHITECTURE.md` traces a task from the client adapter through shared scripts to GitHub.
- [x] The change spec guide defines every status and the updated template includes optional
  progress and decision sections. A reader can distinguish implementation from PR and merge state.
- [x] Verify all documented workflow commands in a disposable environment and check that all
  internal links introduced or changed by this task resolve.

## Verification notes
The workflow tests execute the configured hook commands with simulated client events and
exercise a handoff without chat history. Live hook activation in each desktop client remains
a manual check. The implementation branch predates the scripts and was adopted with `--resume`.

## Open questions

None.

## Doc updates after implementation

Use `WORKFLOW.md` as the shared reference for people and agents. Keep the entry points short
and link to the detailed procedure. Describe current behaviour in the guides and keep change
history in specs and Git. Document GitHub protections only once they are active under PW-0015.

| File | Required content |
| --- | --- |
| `README.md` | Development quick start with prerequisites, setup, starting a change, submitting a PR and a link to `WORKFLOW.md`. |
| `AGENTS.md` | Add `WORKFLOW.md` to the reading guide. State the rules for request types, specs, branches, shared commands, handoffs, preserving unrelated work, completion and explicit merge authorization. |
| `WORKFLOW.md` | Explain the full lifecycle with examples, client setup, manual commands and recovery procedures described below. |
| `ARCHITECTURE.md` | Map npm commands to scripts, Git hooks and agent adapters. Explain how task identity and state are stored or inferred, how GitHub and CI are queried, and where safeguards apply. |
| `change-specs/README.md` | Define status transitions and add optional `Implementation progress` and `Decisions` sections to the template for handoffs. |

In `AGENTS.md`, require future changes to update the relevant files in this table. Keep
`SPEC.md` for app behaviour. This workflow requires no change to it.

### Workflow examples and setup

- Show a complete terminal workflow without an agent, including branch naming, local checks,
  selective commits, PR creation and updates, review, merge and safe branch cleanup.
  Give each shared command's arguments, effects and expected results.
- For each client, distinguish versioned configuration from local setup. Cover permissions,
  automatic hook loading, activation checks, disabled hooks and how to integrate another client.
- Show how to discuss a change, request a proposal, work locally, pause, switch agents and
  resume an interrupted task. Explain how to inspect state before retrying a failed push or
  PR submission after authentication or connectivity problems.
- Explain default completion on verified submission, requesting CI monitoring, responding
  to failed checks and reporting the previous PR's status at the next task start.

### Change spec status definitions

| Status | Meaning |
| --- | --- |
| `Proposed` | Written for review and discussion. |
| `Accepted` | Approved for implementation. |
| `Implemented` | Implemented and locally verified. Track submission and merge separately in GitHub. |
| `Rejected` | Declined. |
| `Superseded by PW-nnnn` | Replaced by the referenced spec. |
