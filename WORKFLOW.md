# Development workflow

Use one local checkout and one writer at a time. People and agents use the same commands.
An implementation request normally ends with local checks passing and a verified link to
an open, ready-for-review PR against `main`. Platform checks are opt-in. The user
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

Git needs read and push access. GitHub CLI needs to read Actions runs and create PRs.
Dispatch also requires Actions write access.
Local setup, credentials and client trust remain on each machine. The workflow tests
use temporary repositories and a simulated GitHub CLI. They never submit a real PR.

## Decide the scope first

- **Discuss or review** — inspect and report. Leave the checkout and remote alone.
- **Draft a proposal** — write only the requested [change spec](change-specs/README.md)
  as `proposed`. Wait for an implementation request.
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

### Local verification

Run `npm run check:changes` to select checks and reuse successful results. Use the same
command in a local-only task. `npm run check:all` forces every available check to run
from scratch. Both commands work without installed Git hooks. Continue to test the
acceptance criteria separately, including manual behaviour that automated tests miss.

| Change | Selected checks |
| --- | --- |
| Regular lowercase `.md` files anywhere and root `.gitignore`, `LICENSE` and `NOTICE` | None |
| `src/`, `static/` | Svelte and TypeScript, viewer tests |
| `src-tauri/` | Native formatting, Clippy and Rust tests |
| `crates/core/` | Native checks plus WASM formatting and Clippy |
| `crates/wasm/` | WASM formatting and Clippy |
| `src/lib/wasm/photowrench_wasm.d.ts` | Frontend and WASM |
| `Cargo.toml`, `Cargo.lock`, `deny.toml` | All of the above plus `npm run test:workflow` and `cargo deny check` |
| `package.json`, `package-lock.json` | All of the above plus `npm run test:workflow` and `npm audit` |
| Shared `src/lib/i18n/*.json`, build and tool configuration, hooks, workflows, unknown paths | All of the above plus `npm run test:workflow` |

Combine rows for mixed changes. Specific overrides precede directory defaults.
Unknown bases select all checks. A missing wasm32 target or `cargo-deny` is reported as unavailable.
Use `rustup target add wasm32-unknown-unknown` to enable that check. The automatic
suite requires no local installer or Pages build. Frontend, Rust, workflow tests and audits
run in parallel. A failed check prints its output, the others still finish. For release logic changes also run
the [offline release fixtures](#release-verification-and-pages).

- Review and Claude Stop checks include the branch diff from the cached `origin/main`
  merge base, index, working edits and non-ignored untracked files. Git uses both sides
  of moves and includes deleted inputs.
- The audits need network access and run on every request, because new advisories appear
  without a code change. Pre-commit and Claude Stop leave them out.
- Claude Stop sends Claude back to a failed check once. If Claude is already continuing
  after a Stop hook, the failure is only printed, so an unsolvable one cannot loop.
- Pre-commit checks staged files for applicable types, formatting and lint. Submission
  considers the complete pending branch plus the reviewed selection. Pre-push combines
  the branch and outgoing differences for each ref, including new branches. Both require
  all selected tests. A documentation follow-up cannot bypass earlier code changes.
- Checks execute in this checkout. If other edits affect the same inputs as a commit,
  submission or push, the command names the mismatch and stops. Review the index,
  working tree and pushed tip. Preserve unrelated edits and resolve ownership before
  retrying. No command automatically stashes or discards changes.

#### Reuse and recovery

Inside the Git directory, `photowrench-checks/` holds local per-check fingerprints.
Each binds relevant file contents, shared definitions, dependency locks, platform,
tool versions and environment settings. The same content can survive staging and
commit. Fast checks cannot satisfy unrun tests. Missing or invalid records cause
fresh verification. Failed or interrupted checks leave no reusable success for that
attempt. If inputs changed during execution, review them and rerun.

Read the summary for checks that ran, were reused, were unavailable or were outside
the selection. Report these distinctions in the handoff. To refresh after an external
environment change or suspected stale result, run `npm run check:all`. To locate the
disposable cache use `git rev-parse --git-path photowrench-checks`. Leave the separate
task and reminder records intact.

### Review and submit

Inspect the whole change, including commits already pushed. Test the acceptance criteria,
run local checks and mark the spec `implemented`. Stage only reviewed files. Inspect new
files as well as tracked edits. Include both paths of a rename.

```bash
npm run check:changes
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

Submission verifies the selected checks with reuse, commits the selected paths through the normal
Git hooks, pushes without force and creates or reuses the PR. Its initial title and summary
come from the spec. Existing descriptions are preserved. Verify the printed URL and SHA.
Report the link and local results immediately. Submission never requests platform checks.

### Resume, switch agents or recover

Open the same folder in the next client. Ask it to resume the specific task. No chat export
is needed. Inspect the spec's progress and decisions, `git status`, both diffs, prior commits
and any PR feedback. Run `npm run task:start -- PW-1234-example` again for a known task.
For an existing local branch without a workflow record, inspect its provenance and use
`--resume` after confirming ownership. Adopted branches are excluded from automatic deletion.
If only the remote branch exists, inspect it and check it out locally before using `--resume`.

`npm run task:check` is read-only. It prints local state and, for registered online tasks,
the remote tip, PR and requested checks once. For follow-up edits, repeat the review and
submission steps with the new SHA and changed paths. The original PR receives the new commits.

| Situation | Recovery |
| --- | --- |
| Local checks failed | Fix task-related errors, restage the affected paths and review again. |
| Authentication or connectivity failed | Check `gh auth status`, Git access and the remote. Restore access and inspect task state before retrying. |
| Commit succeeded but push or PR creation stopped | Inspect `git log origin/main..HEAD` and `task:check`. Retry submission with the reviewed current SHA and notes, omitting paths when everything is committed. |
| Remote diverged or PR head is stale | Fetch and compare both histories. Resolve the discrepancy with the user before retrying. Never force-push. |
| Existing PR is closed, merged, draft or ambiguous | Confirm the intended next step with the user. Do not silently reopen, publish or replace it. |

### Dependency checks and CodeQL

The rules are in [AGENTS.md](AGENTS.md#checks-and-security), the same in all of the
maintainer's Tauri and Rust projects.

| Trigger | What runs |
| --- | --- |
| Dependabot PR | **Dependency Checks**: `cargo deny`, `npm audit` and the platform checks for Linux and Web |
| Weekly (Monday morning, UTC) | `cargo deny`, `npm audit` and **CodeQL** on `main` |
| Release | The same audits and scan, in addition to the full platform checks |
| On request | `gh workflow run dependencies.yml` or `gh workflow run codeql.yml` |

- Other PRs that touch the same files show the dependency jobs as skipped. No runner starts.
- A failed audit fails the run. Update the package (`cargo update -p <crate>`,
  `npm audit fix`) and submit the change like any other.
- CodeQL findings do not fail the run. They are listed under **Security → Code scanning**.
  Resolve them before publishing a release.
- `cargo deny` also checks licenses and sources against `deny.toml`. Discuss a new license
  before allowing it, and keep `about.toml` in step. Builds stop at any other license, also of npm
  packages and of the components in [third-party/](third-party/README.md). Install the tool with `cargo install cargo-deny --locked`.
- Dependabot proposes a version once it is seven days old. Security updates do not wait.
- Dependabot skips `wasm-bindgen`. Update the crate, the CLI version in
  `.github/actions/build-web/action.yml` and the committed declarations together.
- Pin new actions to a commit SHA with the version as a comment.

### Optional platform checks

Ordinary PRs, pushes and merges allocate no Actions runners, except for Dependabot PRs and
merges that change `Cargo.toml`: they check whether the version is new and only then start a release. Local checks remain the
default verification. Only request remote verification when asked. For a release, follow
the mandatory release procedure below. Dispatch from **Actions → Platform Checks → Run
workflow** on a branch containing this workflow, or use the shared CLI.

```bash
npm run task:verify -- windows linux
npm run task:verify -- web --branch main --build
npm run task:verify -- all --build
npm run task:verify -- others
npm run task:check -- --watch --run 123456789 --branch main
```

Choose one or more of `linux`, `macos`, `windows` and `web`. The UI also offers a build
checkbox. Leave the two optional CLI fields blank in the UI. Each request runs frontend
checks once on Ubuntu. Only selected native runners perform Rust formatting, Clippy
and tests. Web verifies WASM lint and generated declarations. Build mode adds native
application builds without bundles and a web production build for the selected targets.
No test publishes assets, creates tags or deploys a site.

- `all` includes Web. `others` selects desktop systems and automatically omits this OS
  only for a clean, matching pushed checkout with verified native format, lint and
  test inputs. Without evidence all desktop systems run. Include `web` separately.
  Explicit selections always win. The manual option `--verified-local <full SHA>`
  remains available for an independently verified local revision. Never attest from
  a cloud session. Release verification always includes all platforms.
- The default target is the current pushed branch. Push reviewed work separately first.
  A mismatched local HEAD blocks dispatch. Uncommitted edits are excluded. Use
  `--branch <name>` to target another remote branch. Local-only tasks stay offline.
- Record the returned run URL and SHA. A different revision cannot verify your work.
  If dispatch was interrupted, locate the request ID under Actions before retrying.
  The workflow must exist on the default branch and the selected ref.
- `task:check` reports matching requests. Add `--watch` only when asked. It returns
  immediately without a request. Use `--run <id>` from the URL for concurrent requests
  and `--branch` for another branch. Monitoring never dispatches. A changed revision
  supersedes the result. Inspect the linked run and failed job logs.
- When asked to correct failures, fix the cause, verify locally and submit to the same
  PR. Request the affected checks again on the new revision. Limit correction to three
  unsuccessful rounds and infrastructure retries to one per submission. Never weaken a
  test. Report unresolved failures, skips and blockers. Manual results are advisory.

### Release verification and Pages

**Release** is an explicit publishing preparation step. See the [version and trigger
instructions](README.md#publishing-a-new-version). Review the selected commit first.
A merge that changes the version in `Cargo.toml` starts it, other merges do not. The tag is derived
from the version and created when the draft is published. The draft target is pinned to
the SHA of the run. An existing tag pointing elsewhere or an existing
release for that version blocks creation. Never move a tag silently.

Both routes require frontend checks and production build, Rust formatting, Clippy and
tests, platform packaging on Linux, macOS and Windows, WASM lint, a fresh comparison
of the generated TypeScript declarations, a production Pages build, both dependency
audits and a finished CodeQL scan. Local results
and optional checks cannot waive any of these. Only the last job creates a draft.
Verify its commit and downloads (universal DMG, deb and NSIS installer).
The macOS build is signed and notarized if the repository has the Apple credentials as
secrets, listed in [sign-macos.sh](scripts/sign-macos.sh). Without them the run shows a
warning and the app is only signed ad hoc. With some credentials missing, or if the
finished files do not pass the check, the release stops.
The Windows build is not signed on GitHub, so the draft is called UNSIGNED. The maintainer
runs [sign-windows.sh](scripts/sign-windows.sh) on the Mac. It signs the program from the
draft, packs the installer again at the same commit, replaces it under both names and
removes the word from the title. Only the maintainer can run it, because it asks for a
code from the phone.
Publishing remains a separate human decision. Preserve the final HTML comment in the
notes, including the version, commit, successful run ID and web digest.

**Recovery**

- Inspect the failed job and SHA. Retry infrastructure failures at the same revision.
  After a source fix, merge through a PR and rerun the entire release on the new
  commit. Use a fresh version if the old tag already exists at another commit.
- Merge no change to `.github/workflows/` until the draft exists.
  GitHub otherwise refuses to create it (403, "Resource not accessible by integration"),
  because the workflows of the release commit differ from `main`. Start a new run on `main`.
- Interrupted uploads normally remove their own incomplete draft. A hard cancellation
  or network outage may leave one behind. Inspect its ID, tag, target and run number
  against the logs. Never publish it. With explicit authorization, remove only that
  confirmed incomplete draft, then rerun the release. Preserve unrelated releases.
- Publication starts a short handoff from the tag to **Deploy web** on `main`, the
  branch permitted by the Pages environment. Inspect both runs. The deployment
  verifies the tag, release evidence and successful release run before restoring
  the matching web artifact. Expired artifacts trigger a fresh web build at that SHA.
  Missing evidence, a moved tag or a digest mismatch stops deployment. Restore a lost
  comment only from the release job’s verification record in the logs. Never substitute the newest main
  revision for missing release evidence.
- A Pages failure leaves the published desktop version intact. For an explicit retry
  or rollback, start **Deploy web** on `main` with the verified published version tag
  in `release`. Leave `published_sha` blank. This rechecks and rebuilds just Web
  at the selected revision. For an independent deployment of current main, leave
  both fields blank. A fresh request expresses rollback intent. Obsolete runs cannot
  override a newer successful deployment. Verify the SHA and URL in the job summary.
- If the release workflow itself must be reverted, require an explicit successful
  `npm run task:verify -- all --build` at the exact release SHA before using the old
  packaging workflow. Keep ordinary PRs and pushes free of remote checks.

Run offline release tests with Python 3.11+ from the repository root using
`python3 -B -m unittest discover -s scripts -p 'test_release.py'`. These use simulated
GitHub responses. Never test a release change by publishing to the live site.

## Merge requirements for main

The active [Protect main ruleset](https://github.com/rphki/photowrench/rules/30126900)
targets only `refs/heads/main`. It blocks direct pushes, force pushes and deletion. The
bypass list is empty, including for administrators. Use a pull request and resolve all
review conversations. The required approval count is zero, so an author with merge access
can merge their own PR. The branch does not have to be up to date with `main`, but merge
conflicts must be resolved. The ruleset adds no signing, linear history, merge queue or
deployment requirement.

There are no required status checks, CodeQL included. GitHub does not independently enforce local
verification. A missing manual run is normal. If merging is blocked, compare
`gh pr view --json headRefOid,mergeStateStatus` with the reviewed commit, inspect
the merge panel for conflicts or unresolved reviews and check effective branch rules.
Report unexpected requirements instead of bypassing protection.

### Review, merge and cleanup

Stay on the branch for feedback. Review the diff and check results on GitHub. Merge only
when the user decides to do so. Agents need an explicit merge request.
GitHub cannot distinguish the owner from an agent using the same credentials.

GitHub's repository-wide **Automatically delete head branches** setting removes eligible
remote branches after merge, regardless of client or branch name. Other protections may
keep a branch. Closing without merging leaves it in place. Local branches remain untouched
until the separate cleanup check below.

At the next independent online task start, the script checks the previous PR once. Report
failed platform checks with their URLs without taking over the earlier task. A prior failure alone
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

For the on-demand transition, save the effective rules and full ruleset before removing
only the five Actions contexts (frontend, three Rust runners and web build). Verify
all other rules, bypass actors and branch deletion settings against the baseline. If
abandoned before merge, restore the saved requirements while their triggers still exist.
After merge, first restore and verify the old workflows and job names. Only then restore
their required contexts. Never disable protection during this transition.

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
