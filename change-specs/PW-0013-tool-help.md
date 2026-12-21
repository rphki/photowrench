# PW-0013: Tool help dialogs

- **Status:** Implemented
- **Type:** Change

## Summary
Show each correction tool's description on demand from a circled question mark at the right of its heading.

## Motivation
Keep the controls together and leave more space for them in the panel.

## Scope
Cover Edge Stretch Correction, Perspective when enabled, and Center Bloat Correction. Keep editing instructions and warnings inline.

## Behaviour
Open a modal directly below the heading across the full panel width, over the controls. OK, Escape or a backdrop click dismisses it without leaving the editor.

## Technical approach
Share heading markup and a native dialog in Editor.svelte. Reuse localized tool descriptions and labels.

## Acceptance criteria
- Each visible tool opens its own help without shifting controls.
- Help stays within the panel on desktop and phones, including after scrolling.
- Keyboard dismissal returns focus to the help button and preserves the editing mode.

## Open questions
None.

## Doc updates after implementation
Mention the help buttons in the Editor section of SPEC.md.
