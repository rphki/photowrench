# agent-workflow

**Concept and handoff for a new project** · Agreed direction · Implementation deferred

The goal is to set up a consistent development workflow in a new project and to
maintain that workflow across existing projects. A developer should be able to fix
a rule or script once, then request reviewed updates across ten repositories in one
operation. Each project must remain usable independently at its chosen version.

The working name for the new, separate GitHub repository is `agent-workflow`.
PhotoWrench is the reference implementation and a future migration candidate.
This document can move to the new repository on its own. Repository creation,
installation and rollout are deferred.

## Decisions already made

| Question | Decision | Reason |
| --- | --- | --- |
| Who is it for? | Design for one developer's own projects first. Keep personal details and repository identifiers configurable. | Solve the actual day-to-day problems while leaving a future public release possible. |
| Which tools can we require? | Use Node.js for the development tooling, Git for local history and GitHub CLI for GitHub operations. | Reuse the existing JavaScript tooling across application languages. A Python application can keep its own runtime independent of Node.js. |
| When do shared changes take effect? | Publish versioned releases. Apply updates only on explicit request, to one project or several. | A central change cannot silently alter a working project. Each repository can review, defer or revert an update. |
| What does scaffolding cover? | Support both creating a runnable application and installing the workflow. Keep those operations independent. | Existing projects can adopt the workflow without regenerating the application. New projects can combine both operations. |

## How the developer works

One person uses one checkout and one active writer at a time. They may start a task
in Codex, resume it in Claude Code and finish it in Cursor. The next agent should
recover the task from the repository, branch, change spec, diff and PR feedback
without requiring a conversation export. Routine work needs no separate worktrees.

Two requests capture the desired experience.

> Create InvoiceCheck as a Tauri and Svelte desktop application for macOS and
> Windows. Use my usual development workflow.

> Update the development workflow in all my registered projects and show me the
> PRs, projects already up to date and conflicts that need a decision.

The first request should produce a runnable project with documented, verified
development commands. The second should leave a reviewable change in each affected
repository. Neither request implies permission to merge those PRs.

## What belongs where

| Owner | Responsibilities |
| --- | --- |
| Central repository | Common rules, task lifecycle, check selection and reuse, hook adapters, spec conventions, templates, profiles, CLI, skill and shared tests |
| Project | Application code, architecture, product specification, actual change specs, test and build commands, platform choices, release details, local conventions and explicit exceptions |
| Developer's machine | Personal defaults, local project registry, credentials, client trust, hook activation, task reminders and check cache |

Keep the common rules readable by humans. Put repeatable operations in the CLI and
shared scripts. Use small client-specific entry points for instructions and events.
The same project configuration must drive both the written rules and the behaviour
of the tools. For example, a project that explicitly disables change specs cannot
use a submission command that always requires a spec ID.

### Common defaults inherited from PhotoWrench

- Discussion and review are read-only by default. A request for a proposal produces
  only that proposal. Respect pauses, cancellations and local-only work.
- Start features and fixes with a change spec. Use a project prefix, a separate fix
  series, stable numbering and explicit status. Keep product and developer docs current.
- Inspect the checkout before editing. Preserve unrelated work and staged changes.
  Resume an existing task on its branch and PR. Avoid silent stashing, discarding,
  force-pushing and direct work on the default branch.
- An implementation normally ends with local verification and a verified,
  ready-for-review PR. Report what ran, what was reused and what remains unverified.
  Merge only when explicitly requested.
- Select local checks from the complete relevant change set. Combine affected
  components, handle moves and deletions, and use full checks when classification
  is uncertain. Documentation-only changes ordinarily need no application tests.
- Reuse successful checks only for matching inputs and environments. Keep quick
  checks distinct from full tests. Never certify a different staged or pushed
  revision. Offer an explicit fresh full run.
- Ordinary pushes, PRs and merges start no hosted test runners. Make remote checks
  available on request. Require full verification of the exact release revision
  before preparing a release. Publishing remains a separate decision.
- Where GitHub protection is enabled, require PRs and resolved review discussions,
  block direct pushes, force pushes and branch deletion on the default branch,
  and delete eligible merged branches. Preserve unrelated repository settings.
  GitHub does not independently enforce local test success under this policy.

Keep application-specific choices in profiles or project configuration. For example,
PhotoWrench ships desktop installers and a web app. Its web deployment runs on
release publication or explicit request. A command-line tool needs neither Pages
nor a desktop build matrix.

## Distribution and configuration

Maintain a versioned template and update tool in the central repository. Install
real files into each participating project and commit them with that project.
Cloning a project restores its rules and tools at the recorded version. Reading
rules and running local checks should work without fetching the central repository
once the project's development dependencies are installed.

Use the central repository for releases and requested updates. Avoid dependencies
on machine-specific symlinks, Git submodules, a running service, a database or a
mandatory package registry. A template alone would leave independent copies without
a reliable update path. A package alone would still need to install the files that
agents discover when they open a project.

### Proposed layout

The following paths and command names illustrate the interface. Final names and
schemas can be settled in the new project's change specs.

| Central path | Purpose |
| --- | --- |
| `rules/` | Shared human-readable policies for tasks, Git, checks and documentation |
| `scripts/` and `hooks/` | Task commands, verification, Git hooks and client adapters |
| `templates/` | Agent entry points, documentation starters and change-spec templates |
| `profiles/` | Generic defaults and optional stack-specific commands and workflows |
| `skills/scaffold-project/SKILL.md` | Guidance for gathering inputs, invoking the CLI and checking the result |
| `cli/` and `tests/` | Installation, inspection, upgrades and isolated test fixtures |
| `README.md` and `CHANGELOG.md` | Usage, releases, compatibility and migration notes |

In an installed project, keep the shared rules and scripts in `.workflow/`. Put
client entry points, Git hooks and GitHub workflows in their normal discovery
locations. Keep project documentation and `change-specs/` easy to find at the root.

**Project configuration** lives in `.workflow/config.json`. Resolve common defaults,
then profile defaults, then explicit project overrides. Personal defaults may help
create this file. Once committed, the project configuration determines behaviour
for every contributor. Validate conflicting or unsupported combinations before
writing files. Make exceptions visible in the generated guidance and in `status`.

An illustrative configuration for a small project might look like this.

```json
{
  "project": {
    "name": "MyTool",
    "specPrefix": "MT",
    "defaultBranch": "main"
  },
  "profile": "python",
  "agents": ["codex", "claude", "cursor"],
  "workflow": {
    "changeSpecs": true,
    "submitPullRequests": true,
    "automaticRemoteChecks": false
  }
}
```

The profile or project also defines mappings from file paths to check groups,
their commands and dependencies, relevant cache inputs, supported platforms and
release options. Start with a generic profile and one concrete example. Add Python,
Web, Rust or Tauri/Svelte profiles as real projects require them.

**Installation records** live in `.workflow/manifest.json`. Record the installed
workflow version, source revision, profile, file ownership and checksums of the
last installed content. Keep the manifest in Git. Keep credentials, absolute local
paths and transient verification records out of it.

### File ownership and conflict handling

| File class | Examples | Update policy |
| --- | --- | --- |
| Centrally managed | Shared scripts, common rule files, dedicated hook adapters | Replace or retire only when the installed content still matches the recorded baseline. Flag local edits or unexpected removal. |
| Project-owned after creation | README, architecture, product spec, project configuration and actual change specs | Create missing starters during setup. Preserve subsequent edits. Offer migrations explicitly. |
| Shared ownership | Agent entry points, workflow guide, existing hook settings, GitHub workflow files | Manage clearly delimited portions or structured keys. Preserve unrelated content and report conflicts. |

For existing projects with no manifest, inventory files before claiming ownership.
Show a proposed mapping and preserve unknown content. For updates, compare the
installed baseline, current files and proposed version. A checksum detects divergence.
If a merge needs the original text, retrieve it from the pinned release or ask for
a decision. Never infer ownership from a filename alone.

Keep GitHub settings separate from file changes. Inspect the current configuration,
show the intended differences, obtain the necessary authorization, save a rollback
record and verify the effective settings. Reverting a file PR does not undo a change
to repository settings.

## Agent integration and scaffold skill

Give Codex, Claude Code and Cursor short native entry points. Use `AGENTS.md`,
`CLAUDE.md` and Cursor rules as appropriate. Confirm each client's actual discovery,
reference and hook behaviour during implementation. Where a reference is unreliable,
generate the relevant section from the same source. Avoid maintaining three copies
of the policy by hand.

The skill guides the conversation. The CLI performs the work and remains usable
without a skill. Installation must also work in a project whose application already
exists. Hooks can remind an agent about unfinished work. They never authorize a push,
merge or deployment.

### New project

1. Read the request and personal defaults. Ask only for missing decisions that
   affect the result. Typical inputs include name, purpose, project prefix, stack,
   target platforms, repository owner and visibility, license, language, supported
   agents, release policy and whether to configure Pages.
2. Show the planned application scaffold, workflow profile, files and external
   actions. Separate local setup from repository creation and remote configuration.
3. Generate the application using the chosen framework's tooling. Initialize Git
   where needed. Establish the initial default branch before enabling PR protection.
4. Install the workflow, render the client adapters, create documentation starters
   and configure local checks, ignore rules and hooks.
5. Apply requested and authorized GitHub settings. Leave account credentials and
   client trust decisions local to the developer.
6. Run installation diagnostics and the project's smoke test. Report the installed
   version, commands, remaining manual setup and any unverified capabilities.

### Existing project

Skip framework generation. Inspect current conventions, check commands, branch
rules, CI, hooks and agent files. Suggest a profile and identify differences.
Adopt the workflow through a dedicated PR that preserves application code, history,
project-specific rules and existing documentation. Repeating the same setup should
produce no additional changes.

## CLI and update workflow

| Proposed command | Expected outcome |
| --- | --- |
| `agent-workflow init` | Install the workflow into a new or existing project |
| `agent-workflow status` | Show installed version, effective profile, overrides and local divergence |
| `agent-workflow doctor` | Check installation, references, command availability, hooks and applicable repository settings |
| `agent-workflow update` | Preview and apply a selected release through a reviewable project change |

Provide a read-only preview before applying updates. Reject incompatible upgrades
with migration guidance. Validate the resulting project, update the manifest in the
same commit and return a PR link. Roll back file changes by reverting the update PR,
including its manifest. Keep an older version pinned when a project needs it.

### One correction across many projects

1. Fix and test the shared behaviour once in `agent-workflow`. Publish a versioned
   release with a changelog and any migration instructions.
2. Prove the update on one project. Check that a second run produces no diff.
3. On explicit request, select participating repositories from a local registry.
   Preview the versions, conflicts and expected changes across the selected set.
4. Update each eligible repository independently. Respect existing work, local
   exceptions and pinned versions. A conflict in one project should not stop the rest.
5. Return a per-project report with previous version, target version, outcome,
   PR link or reason for skipping. Allow a retry of the remaining projects.

The intended steady state is one request for a batch of separate update PRs.
Automatic rollout on every central commit or release, background polling, automatic
updates when opening a project and automatic merging are outside the initial scope.

## Starting point in PhotoWrench

The [PhotoWrench reference snapshot](https://github.com/rphki/photowrench/tree/ab0dcdf4353c0a04b16b4701d48fee256a4a2463)
is the merge of PR #34 into `main`. The following map is for extraction work.
The new project should have no runtime dependency on PhotoWrench.

| Reference files | Reuse or adapt |
| --- | --- |
| `AGENTS.md`, `WORKFLOW.md`, `change-specs/README.md` | Extract task lifecycle, spec conventions, handoff and recovery. Keep product rules separate. |
| `scripts/task.mjs`, `scripts/task-hook.mjs` | Preserve reviewed file selection, local-only work, PR verification and reminders. Parameterize branch names, prefixes, repository identifiers and metadata paths. |
| `scripts/local-checks.mjs`, `scripts/checks.sh` | Reuse selection, snapshot safeguards and successful-result caching. Move source paths, toolchains and commands into profiles. |
| `scripts/platform-checks.mjs`, `.github/workflows/ci.yml` | Reuse explicit dispatch and exact revision checks. Make platform lists and build jobs configurable. |
| `.githooks/`, `.codex/`, `.claude/`, `.cursor/` | Extract client adapters and preserve existing hooks. Keep machine-specific permissions outside the template. |
| `.github/workflows/release.yml`, `.github/workflows/web.yml`, `scripts/release.py` | Extract release principles. Keep Tauri installers, WASM and Pages details optional. |
| `scripts/task.test.mjs`, `scripts/test_release.py` | Reuse isolated Git fixtures, simulated GitHub responses and failure cases. |

The original design history is in PhotoWrench change specs PW-0014, PW-0015 and
PW-0021 through PW-0023. In particular, PW-0022 replaced the earlier policy of
mandatory remote PR checks.

## Suggested implementation sequence

1. In the new repository, inventory shared rules, configurable defaults and
   PhotoWrench-specific assumptions. Agree on file ownership and configuration.
2. Establish the repository, versioning model and a minimal bootstrap procedure.
   Use the workflow to maintain itself once the first working version exists.
3. Extract the common commands, hooks and tests. Verify them in disposable repositories.
4. Build the CLI for installation, inspection, diagnostics and single-project updates.
5. Add application scaffolding and the skill. Verify the same operations through
   the CLI alone.
6. Scaffold a small project with a different name, prefix and stack. Rehearse a
   central correction, a local conflict, an upgrade and rollback.
7. Migrate PhotoWrench in its own reviewed PR only after the independent trial passes.
8. Add explicitly requested updates across a registry of projects.

### What the first trial must demonstrate

- A fresh clone contains the rules and commands needed to work offline after setup.
  No PhotoWrench-specific name, path, tool requirement or GitHub identifier leaks in.
- A developer can start in one agent and resume in another on the same branch and
  PR. Test all three clients and the CLI without client hooks.
- A second installation is idempotent. Local-only work stays offline. A docs-only
  PR starts no hosted tests. Selected checks and their cache behave as documented.
- A centrally fixed rule reaches two different projects once each. Local exceptions
  survive. Conflicts are reported without overwriting files. Reverting one update
  leaves the other project untouched.
- Diagnostics identify missing tools, broken references and inactive hooks. They
  distinguish verified behaviour from setup that still needs a human or credentials.

## Resume here

The first design task in the new project is to classify the reference files by
ownership and sketch the smallest configuration that supports both PhotoWrench and
a deliberately different sample project. Use that comparison to settle the initial
CLI distribution method, profile schema and update-conflict format. Leave public
distribution, a GUI, a hosted service and unattended rollouts for later consideration.
