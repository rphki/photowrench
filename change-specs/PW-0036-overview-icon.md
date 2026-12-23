# PW-0036: Own icon for the way to the overview

- **Status:** Implemented
- **Type:** Change

## Summary
The *Overview* button in the editor shows a triangle pointing up instead of the arrow that also
stands for the previous image.

## Motivation
On phones the button has no text, so two buttons with the same arrow did different things.

## Scope
- In: the *Overview*, previous and next buttons in the editor header, web and desktop app.
- Out: texts, shortcuts, header layout, the fullscreen viewer.

## Behaviour
- *Overview*: filled triangle pointing up, alone on narrow windows and phones, otherwise with text
  and a wider gap between the two.
- Previous and next image: filled triangles pointing left and right, so all three match.

## Technical approach
`Icon.svelte` gets `up`, and its navigation icons are filled.

## Acceptance criteria
- No two buttons in the editor header share an icon, at phone and desktop width.
- All three triangles are filled, and text and icon of *Overview* are clearly separated.

## Doc updates after implementation
SPEC.md: header bullet of the editor. ARCHITECTURE.md: frontend table.
