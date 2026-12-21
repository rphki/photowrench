# Change specs

Every change to PhotoWrench starts as a change spec in this folder. The spec is written first,
then implemented. SPEC.md and ARCHITECTURE.md describe the current state; the specs here record
how it got there.

## Naming

- Features and other changes: `PW-nnnn-<slug>.md`
- Bug fixes: `FIX-nnnn-<slug>.md`
- `nnnn` is a four-digit number; each prefix counts on its own (next free number, never reused).
- `<slug>` is 1–4 lowercase words joined by hyphens, e.g. `PW-0001-pwa-webapp-version.md`.

## Status

`Proposed` → `Accepted` → `Implemented` (or `Rejected` / `Superseded by PW-nnnn`).
Update the status in the spec's header when it changes. Follow the [shared workflow](../WORKFLOW.md)
when starting or resuming implementation. GitHub tracks PR submission and merge separately.

| Status | Meaning |
| --- | --- |
| `Proposed` | Ready for review and discussion. |
| `Accepted` | Approved for implementation. An explicit implementation request counts as approval. |
| `Implemented` | Implemented and locally verified. |
| `Rejected` | Declined. |
| `Superseded by PW-nnnn` | Replaced by the referenced spec. |

## Template

```markdown
# PW-nnnn: Title

- **Status:** Proposed
- **Type:** Feature | Change | Fix

## Summary
One paragraph: what changes for the user.

## Motivation
Why this is worth doing.

## Scope
What is in, and what is explicitly out (non-goals).

## Behaviour
What the user sees and does: UI, settings with ranges and defaults, shortcuts.

## Technical approach
How it fits the architecture: modules, commands, math, data flow.

## Implementation progress (optional)
Completed steps, remaining work and blockers for the next person or agent.

## Decisions (optional)
Agreed choices and their rationale, especially when handing off between agents.

## Acceptance criteria
Checkable statements that define "done".

## Open questions
Decisions still to make before or during implementation.

## Doc updates after implementation
Which sentences in SPEC.md / ARCHITECTURE.md change.
```

A bug fix spec can be short: symptom, cause, fix, how it is tested.
