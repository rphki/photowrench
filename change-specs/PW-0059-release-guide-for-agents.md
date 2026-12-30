---
status: implemented
updated: 2026-12-30
---

# PW-0059: Release guide for agents

- **Type:** Change

## Summary

`AGENTS.md` says how an agent prepares a release and what the maintainer clicks. The app does not change.

## Motivation

Cloud sessions cannot push tags, and a prefilled `releases/new` link would publish an empty release. Without a
rule, every session has to find this out again.

## Acceptance criteria

- `AGENTS.md` names the steps up to the draft and the reason against `releases/new` links.
