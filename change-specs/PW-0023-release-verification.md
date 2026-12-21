# PW-0023: Verify every release and deploy the web app on publication or request

- **Status:** Implemented
- **Type:** Change

## Summary
Verify the exact release revision on all supported platforms before creating a desktop
release draft. Deploy the matching web app when the release is published. Also allow
an independent, explicit web deployment at any time.

## Motivation
The existing packaging workflow relies on earlier PR checks. Once routine remote CI
becomes optional, releases need their own mandatory verification. Publishing the web
app on each merge also exposes work before the intended release date.

## Scope
Implement second, after [PW-0022](PW-0022-on-demand-platform-checks.md) replaces routine
CI with on-demand checks and before PW-0021
optimizes local checks. Replace the interim manual pre-release test procedure with
mandatory release verification. Preserve desktop formats, supported architectures,
signing policy and human publication. Do not reintroduce routine PR or push jobs.

## Behaviour
1. Start a release explicitly by pushing a version tag such as `v0.2.0` or running
   **Actions → Release → Run workflow**. Resolve one immutable commit. Validate the
   version in the workspace, Tauri and npm manifests and any supplied tag. For manual
   runs derive the tag from that version. Reject conflicts with an existing tag or release.
2. Run the full release checks below even for documentation-only changes, a locally
   tested platform or a revision previously verified on demand. No automatic change
   classification or local result cache can exempt a release check.
3. Collect and verify all expected packages and web output for that same commit.
   Create one desktop draft only after every required job and artifact check succeeds.
   The draft remains available for review. Preparing it leaves the live site unchanged.
4. The user reviews the draft and publishes it on GitHub. Publication triggers deployment
   of the verified web version for that release. A new commit on main must not change
   what gets deployed. Editing a draft or pushing a version tag alone never deploys.
5. Separately, **Actions → Deploy web → Run workflow** can deploy the current main
   revision or an explicitly selected trusted release revision. Show the selected SHA,
   run web verification and build, then deploy. No desktop matrix, new release or tag
   is needed. A request to test or build Web alone never grants deployment intent.

## Technical approach

### Verification and packaging
Reuse the verification jobs introduced by PW-0022. Release mode fixes
the full target set and check depth independently of manual test inputs.

| Target | Required work |
| --- | --- |
| Frontend | Clean dependency install, workflow tests, viewer tests, Svelte and TypeScript checks, production build |
| Linux, macOS and Windows | Native Clippy with warnings as errors and Rust tests on each OS, workspace formatting once |
| Desktop packages | Linux AppImage and deb, macOS universal app in a DMG, Windows MSI or NSIS installer as supported by the existing build |
| Web | WASM target Clippy, WASM build, committed declaration comparison and production Pages build with the correct base path |

Reuse the platform runner, toolchain and build cache for checks and packaging within
each OS job where practical. Run that platform's checks before packaging. Parallel jobs
can stage artifacts while others finish. Keep release writes out of matrix jobs.
A single final job validates all results, expected assets, version and SHA before
creating a draft and attaching the complete desktop set. Verify uploaded assets.
On an interrupted upload, clearly report and reconcile any incomplete draft created
by that run before it can be treated as ready. Never overwrite an unrelated release.

### Pages lifecycle
- Keep ordinary PRs and pushes free of web jobs. Extend the manual Pages route
  retained by PW-0022 with release publication as the only automatic deployment event.
  Keep web verification separate from the privileged deployment job.
- Handle explicit publication of the reviewed release. Associate the web artifact
  with the verified run, SHA and version. If it has expired, rebuild and verify Web
  from the same verified release commit. Stop if provenance or tag identity is uncertain.
- Restrict write permissions to the jobs that create drafts or deploy Pages. Use the
  existing Pages environment and coordinate manual and release deployments so an older
  parallel run cannot accidentally overwrite a newer publication.
- Report the deployment URL, revision and outcome. A failed deployment after desktop
  publication is a separate failure. Preserve the desktop release and allow a web-only
  retry for that revision or an explicit rollback to a known good web version.

### Failure handling and rollout
A missing, failed, cancelled or skipped required job blocks draft creation. Report
the failing platform and relevant logs. Retry infrastructure failures on the same
revision. For source fixes, use the normal PR workflow and rerun full verification
on the corrected commit. Never move an existing tag silently or reuse green results
from a different revision. Keep publication under user control.

Test the release gate and deployment handoff with isolated fixtures or a staging
repository before retiring the interim manual procedure. Do not publish a real release or replace
the live site as a test. Preserve a documented recovery path to the previous verified
web revision. If rollout fails, retain the interim full verification procedure.

## Acceptance criteria
- Tag and manual entry points select the same mandatory checks. A version mismatch
  or conflicting tag stops the run. No host OS, local result or narrow diff removes jobs.
- Simulate each platform failing, an unexpected skip, cancellation, stale artifacts,
  missing packages and stale WASM declarations. None produces a ready release.
- A successful run yields one complete draft at the verified SHA, all expected
  installers and a verified web build. Repeated attempts cannot duplicate a draft.
- Ordinary pushes, PRs, merges, platform checks and draft creation never deploy.
  Human publication deploys the matching web revision even if main has advanced.
- Independent manual web deployment verifies just the web path and creates no
  desktop release. Test expired artifacts, unavailable verification evidence,
  concurrent requests, deployment failure, retry and rollback.
- Verify the mandatory gate and both deployment paths before retiring the interim
  manual procedure. Keep release and web results visible independently.

## Open questions
None.

## Doc updates after implementation
Update README.md, WORKFLOW.md, ARCHITECTURE.md and the release guidance for agents.
Document version preparation, manual and tag entry points, platform checks, draft
review, publication timing, independent web deployment, failure recovery and rollback.
Keep SPEC.md unchanged.
