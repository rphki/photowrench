# PW-0022: Run GitHub platform checks on demand

- **Status:** Implemented
- **Type:** Change

## Summary
Ordinary pushes, PRs and merges to main start no GitHub Actions runners. Developers
can request verification for selected platforms on a branch without publishing anything.

## Motivation
Routine work already receives local checks. Cross-platform verification is most useful
when requested and before release. Avoid paying for even a change-classification runner
on every push.

## Scope
Replace automatic PR and main CI with manual platform checks. Adapt the agent workflow
and remove only the mandatory status checks from main protection. Implement first,
followed by PW-0023 for release verification and
Pages, then PW-0021 for local efficiency.
Keep current local checks in place until PW-0021. Release tags remain an explicit exception.

## Behaviour
- A normal PR is ready for human review after local verification and successful
  submission. No test, build, deployment, classifier or aggregate job starts on GitHub.
  GitHub will no longer independently enforce local test success before a merge.
- Offer **Actions → Platform Checks → Run workflow** with branch selection, independent
  Linux, macOS, Windows and Web choices, and checks-only or checks-plus-build mode.
  Require a nonempty selection. No test tags, automatic labels or implicit dispatch.
- Offer the same action to people and agents through `npm run task:verify -- windows linux`,
  `npm run task:verify -- all` and `npm run task:verify -- others`. Support an explicit
  remote branch and a build option. Default to the pushed current branch and checks only.
  Print the resolved commit, targets, mode and run link. A local-only task stays offline.
- When explicitly asked for other platforms, omit the locally verified desktop OS
  for that revision. Include Web independently if requested. Without a verified local
  platform, including in cloud sessions, omit none of the desktop targets. Explicit
  selections and `all` always win. All includes Web. Never silently omit a release target.
- Never assume local edits are on GitHub. Surface an unpublished or mismatched revision
  before dispatch. Do not push commits, create tags or publish as a side effect.
- A manual failure is visible and advisory for PR merges. On request, watch the exact
  run and report failures. If asked to fix them, follow the existing bounded correction
  policy, verify locally and rerun affected checks for the new revision. Never merge.

## Technical approach
Use `workflow_dispatch` and extract reusable verification jobs from the current CI
and web workflows for PW-0023. Until PW-0021 provides reusable local evidence, fall
back to all desktop targets for `others` when verification cannot be established.
Resolve the selected remote ref to a commit and verify the actual run SHA.
Distinguish concurrent requests for the same branch.
Run frontend checks once per request, native formatting, Clippy
and tests for selected desktop systems, and WASM lint and declaration checks for Web.
Build mode also compiles the corresponding applications. Keep outputs temporary.
Use read-only repository access for tests. No release or Pages deployment permissions.

Update `task:check`, optional `--watch`, recovery and previous-task reporting to distinguish
no request, pending, passed, failed, cancelled and superseded results. An absent request
returns immediately. A different SHA cannot satisfy a request. Submission still ends
at the verified PR URL without dispatching or waiting for checks.

### Protection and rollout
1. Prepare one transition PR that removes ordinary PR and push triggers from both CI
   and Web app workflows, including automatic Pages publication on merge. Preserve
   manual web deployment and existing release entry points. Validate the workflow
   changes locally with fixtures. No preliminary PR or remote test run is required.
2. Before opening the transition PR, save the effective rules and complete ruleset
   outside the checkout. Remove only the required contexts `frontend`,
   `rust (ubuntu-latest)`, `rust (macos-latest)`, `rust (windows-latest)` and `build`.
   Preserve required PRs, resolved conversations, zero required approvals, no bypasses,
   direct-push, force-push and deletion restrictions, and automatic branch deletion.
   Verify the effective rules. If the setting cannot be changed, report the blocker.
3. Submit the transition PR for human review without waiting for platform jobs.
   Changing the ruleset alone does not disable triggers. Verify the absence of routine
   runs on the updated workflows after merge. Do not cancel unrelated runs.
4. After merge, verify manual dispatch is available on the default branch. Until
   PW-0023 is active, document that packaging alone does not enforce release tests.
   If a release is needed in this interval, explicitly run and verify the full suite
   on that exact commit before starting the existing release workflow.
5. If the transition is abandoned before merge, restore the saved requirements while
   the original workflows are still in place. After merge, restore and verify the old
   triggers and names before reinstating requirements. Preserve unrelated settings
   and never disable protection.

## Acceptance criteria
- A documentation PR, a code PR, subsequent pushes and ordinary merges to main allocate
  zero Actions runners. No required check stays pending. Direct pushes remain blocked.
- Test manual branch selection from GitHub and CLI. A Windows/Linux request on a Mac
  starts no macOS job. Verify explicit macOS, Web-only, all, cloud and invalid selections.
- Verify both modes, run links, exact SHA matching, concurrent runs, cancellation,
  stale results and failure reporting. A manual build creates no release or deployment.
- Task submission and status work with no scheduled checks. Watching an existing run
  never starts a new one. Test the manual workflow and ruleset migration with fixtures
  and verify the resulting GitHub configuration.
- The transition PR can merge without waiting for legacy jobs. The PW-0023 and
  PW-0021 PRs trigger no automatic runs. The manual release fallback is documented.

## Open questions
None.

## Doc updates after implementation
Update WORKFLOW.md, README.md, AGENTS.md, client instructions and ARCHITECTURE.md.
Document dispatch examples, permissions, optional monitoring, the local verification
trust model, effective branch rules and rollback. Keep SPEC.md unchanged.
