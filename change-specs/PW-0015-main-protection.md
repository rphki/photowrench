# PW-0015: Protect main and clean up merged branches on GitHub

- **Status:** Implemented
- **Type:** Change

## Summary
Require a pull request, successful checks and resolved review conversations before changes
reach `main`. The repository owner can review and merge their own PRs. GitHub removes
eligible remote head branches after merge.

## Motivation
Pushing to `main` triggers the web deployment workflow. Local agent instructions and Git
hooks cannot enforce the same checks across every client and the GitHub web interface.
A repository ruleset applies the merge requirements regardless of how a PR was submitted.

## Scope
Configure a GitHub branch ruleset and the repository's automatic head branch deletion setting.
Roll this out separately after validating the workflow in [PW-0014](PW-0014-agent-workflow.md).
PW-0014 handles local branches, agent behaviour and optional CI monitoring.

Keep existing CI, deployment and release workflows, check names and merge methods unchanged.
Exclude automatic merging, separate agent accounts and retrospective deletion of old branches.

## Behaviour

### Protect main

| Setting | Decision |
| --- | --- |
| Ruleset name and enforcement | `Protect main`, active |
| Target | Only `refs/heads/main` |
| Bypass list | Empty, including for administrators |
| Branch deletion and force pushes | Block both |
| Pull request | Required |
| Required approving reviews | Zero, so a solo maintainer can merge their own PR |
| Review conversations | Require resolution before merging |
| Status checks | Require all five checks listed below |
| Require branch to be up to date before merging | Off |
| Signed commits, linear history, merge queue and successful deployments | No additional requirements |

The user decides when to merge. A ruleset cannot distinguish an agent using the owner's
credentials from the owner. The explicit merge instruction in PW-0014 remains necessary.

### Required checks

| Workflow | Check name | Coverage |
| --- | --- | --- |
| CI | `frontend` | Frontend type checks and production build |
| CI | `rust (ubuntu-latest)` | Linux, formatting, Clippy including WASM, and tests |
| CI | `rust (macos-latest)` | macOS Clippy and tests |
| CI | `rust (windows-latest)` | Windows Clippy and tests |
| Web app | `build` | WASM build, generated declarations and web build |

GitHub enforces these requirements independently of agent monitoring. A missing, pending
or failed required check blocks merging. Exclude `deploy`, which runs after integration
on `main` and is skipped for PRs.

### Remote branch cleanup

Enable **Automatically delete head branches** at repository level. This applies to eligible
merged PR branches in the repository regardless of client or naming convention. GitHub may
retain branches protected by other rules. Closing a PR without merging must preserve its
branch. Local branches remain available for the checks in PW-0014.

## Technical approach

1. Record existing rules, branch protections and the current head branch deletion setting.
   Check for overlapping policies before making changes.
2. Verify the exact check names and their GitHub Actions source on an actual PR against
   `main`. Resolve mismatches before activation to avoid requiring a check that never runs.
3. Configure the ruleset for `main` with the verified contexts and GitHub Actions as their
   expected source. Enable repository-wide head branch deletion separately.
4. Inspect the effective rules and verify behaviour on a normal PR. Use a disposable
   repository for destructive or negative tests. Never test a force push or deletion on live
   `main`. For rollback, restore the recorded settings without disturbing unrelated rules.
   Disabling cleanup cannot restore branches already deleted.

## Acceptance criteria

- Effective rules target only `main`. Ordinary feature branch pushes remain possible.
  Direct updates, force pushes and deletion of `main` are blocked for accounts without bypass.
- A failed, pending or missing required check blocks merging even when the agent finishes
  immediately after submission. An unresolved review conversation also blocks merging.
- With all five checks passing, all conversations resolved and no merge conflict, the PR
  author can merge without another reviewer or a deployment. No merge happens automatically.
- GitHub deletes an eligible remote head branch after merge, preserves one after an unmerged
  close and leaves the local branch untouched.

### Documentation acceptance criteria

- [x] The README development section identifies `main` as protected and links directly to
  the merge requirements in `WORKFLOW.md`.
- [x] Compare the documented target, restrictions, bypass list and review settings with the
  effective GitHub rules. Verify all five check names and sources against an actual PR.
- [x] A maintainer can use the guide to diagnose a blocked merge, locate failed checks,
  request a fix and verify the new revision. The guide explains why deployment is excluded.
- [x] The guide distinguishes GitHub's remote cleanup from local cleanup at the next task
  start and explains what happens when a PR is closed without merging.
- [x] Verify the documented rollback steps in a disposable repository. Restore the previous
  rules and cleanup setting independently and confirm unrelated protections remain intact.

## Rollout and verification
Before rollout, the repository had no rulesets, `main` was unprotected and
`delete_branch_on_merge` was false. The [active ruleset](https://github.com/rphki/photowrench/rules/30126900)
and automatic branch deletion are live GitHub settings. Reverting the documentation PR
does not revert them. See the [rollback instructions](../WORKFLOW.md#inspect-or-roll-back-repository-settings).

Verified the five contexts and GitHub Actions app ID 15368 against
[PR #23](https://github.com/rphki/photowrench/pull/23). Read back the effective rules,
empty bypass list and enabled branch deletion. A disposable local Git remote with simulated
GitHub settings exercised independent rollback and preservation of an unrelated branch rule.
No destructive tests or test merges were run on the live repository.

## Open questions
None.

## Doc updates after implementation

Add a short protected-branch notice and link in `README.md`. Maintain the details in the
shared `WORKFLOW.md` introduced by PW-0014.

- Record the active ruleset, exact check names, source workflows, review requirements and
  who can merge. Explain how GitHub enforces checks after the agent returns the PR link.
- Document how to inspect missing, pending or failed checks, resolve review conversations
  and confirm merge eligibility. Explain the effects of merging on deployment and branches.
- Identify where to inspect and change the ruleset and automatic head branch deletion
  setting. Explain how to record and restore their prior values and verify the result.
  State that rollback cannot recover already deleted branches.

Keep `SPEC.md` and `ARCHITECTURE.md` unchanged because this change only configures GitHub.
