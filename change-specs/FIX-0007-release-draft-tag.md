# FIX-0007: Keep the version tag of the release draft

- **Status:** Implemented
- **Type:** Bug fix

## Summary
The finished release draft keeps its version tag instead of a placeholder `untagged-...`.

## Motivation
The last step of the release script updated the name and notes of the draft without sending
the tag. GitHub then replaced the tag with a placeholder. Version 0.1.0 was published under
it, and the web deployment rejected the release.

## Scope
`scripts/release.py` and its offline tests. No change to the app.

## Technical approach
The final update sends the tag and the commit again. The script then reads the draft and fails
if the tag is wrong, which removes the draft only if it is still marked INCOMPLETE. The test
fixture now drops a missing tag as GitHub does.

## Acceptance criteria
- The offline release tests pass and fail without the fix.
- The next draft shows its version tag before publication.

## Doc updates after implementation
None.
