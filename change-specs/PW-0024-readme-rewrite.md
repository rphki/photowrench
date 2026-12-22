# PW-0024: Explain in the README what PhotoWrench is for

- **Status:** Implemented
- **Type:** Change

## Summary
The README opens with the two problems PhotoWrench solves, then says which version to use
and presents the desktop app as a photo browser. A new CONTRIBUTING.md says how others can take part.

## Motivation
The previous intro ("Correct photos taken with your phone") did not say what the program does.

## Scope
README introduction, usage, download note and contribution section, its entry in AGENTS.md and
CONTRIBUTING.md. No change to the app, the maintainers' workflow or the release process.

## Decisions
- The web app comes first because most people will use it. The desktop app is for many photos
  and for browsing, mainly on the Mac.
- No comparison with named products, and Perspective is not mentioned while it is switched off.
- The download section says that no desktop version has been published yet.
  Remove that note with the first release.
- Issues are open to everyone. Pull requests from outside are not accepted, because reviewing them
  takes time the project does not have. Forking stays possible under Apache-2.0.

## Acceptance criteria
- The first paragraphs name both problems and link to the web app.
- Every feature mentioned is described in SPEC.md as available today.
- All links and anchors resolve.
