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

`proposed` → `accepted` → `implemented` (or `rejected` / `superseded`).
The status is the `status` field in the front matter at the top of the spec, before the heading. The
maintainer's project dashboard lists every spec with `proposed` or `accepted` there, so change the field
when the status changes. Optional fields: `priority` (`high` or `medium`, shown first; leave it out for
normal) and `updated` (last status change, `YYYY-MM-DD`). Specs from before 2026-12-28 have a
`- **Status:**` line in the text instead. They stay as they are; add front matter when you reopen one.
Follow the [shared workflow](../WORKFLOW.md) when starting or resuming implementation. GitHub tracks PR submission and merge separately.

| Status | Meaning |
| --- | --- |
| `proposed` | Ready for review and discussion. |
| `accepted` | Approved for implementation. An explicit implementation request counts as approval. |
| `implemented` | Implemented and locally verified. |
| `rejected` | Declined. |
| `superseded` | Replaced by another spec; name it in the text. |

## Template

```markdown
---
status: proposed
updated: YYYY-MM-DD
---

# PW-nnnn: Title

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
