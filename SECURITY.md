# Security policy

PhotoWrench opens and saves personal photos, in the browser or as a desktop app. Photos are processed
on the device and never uploaded. Security issues are taken seriously, and responsible disclosure is
appreciated.

## Supported versions

The project is in an early stage (`0.x`). Fixes are made on `main` and published as a new release, there
are no updates for older versions.

| Version | Supported |
| --- | --- |
| [Web app](https://photowrench.rphki.com/) | yes, always the current version |
| Latest `0.x` release of the desktop app | yes |
| Older releases | no |

The macOS build is signed and notarized by Apple, the Windows installer is signed. The Linux build is **not signed**.
Download all of them only from this repository's [releases page](https://github.com/rphki/photowrench/releases).

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Report them privately through GitHub's private vulnerability reporting:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**, or [open the form directly](https://github.com/rphki/photowrench/security/advisories/new).
3. Describe the issue, how to reproduce it and its possible impact. Say whether it affects the web app
   or the desktop app, and on which system and browser.

What to expect:

- an acknowledgement within 7 days,
- an assessment and, if confirmed, a plan for a fix,
- credit in the release notes, unless you prefer to stay anonymous.

Please allow reasonable time for a fix before disclosing the issue publicly.

## Scope

Relevant are, for example:

- photos, their metadata or file paths leaving the device without the user sharing them,
- crafted image files that run code, or that cause crashes, hangs or excessive memory use,
- the desktop app reading or changing the user's files outside the folder they opened,
- photos being overwritten or damaged without the user choosing to overwrite them,
- weaknesses in the release pipeline, the web deployment or the published downloads.

Not in scope:

- warnings from Windows that the installer is not known yet (SmartScreen),
- saved photos keeping their metadata, such as camera, date and location. This is intended,
- [known limitations](SPEC.md#known-limitations) without an effect on security.

## How the project handles security

- The desktop app only opens images directly inside the folder the user opened, see the security
  boundary in [ARCHITECTURE.md](ARCHITECTURE.md).
- Dependencies are checked with `cargo deny` and `npm audit` on Dependabot updates of dependencies,
  weekly and before every release. Dependabot proposes updates.
- CodeQL scans the source code weekly and before every release.
- GitHub Actions are pinned to commit SHAs. The release workflow uses no secrets besides its own token.
