# FIX-0005: Restore keyboard focus across fullscreen transitions

- **Status:** Implemented
- **Type:** Fix

## Summary
On macOS, entering the viewer can leave all keys beeping until a menu action restores input.
The viewer should accept shortcuts immediately and return keyboard control on exit.

## Technical approach
Changing the window style in Tao can make the window's content view the first responder
instead of WKWebView. Restore native webview focus after switching fullscreen modes in the
desktop platform. Keep the existing modal focus and menu lifecycle.

## Acceptance criteria
- Repeatedly enter via Option-click, Space and editor double-click on macOS. Without a click
  or menu action, use arrows, 1, 0, Space and Escape. Check for missed keys and error sounds.
- Verify keyboard navigation after exit and preserve an already fullscreen window.
- Check command ordering with a simulated desktop bridge. Verify native focus on hardware.

## Doc updates after implementation
Describe immediate keyboard control in SPEC.md and native focus ownership in ARCHITECTURE.md.
