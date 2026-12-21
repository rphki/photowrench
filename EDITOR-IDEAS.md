# Future editor idea: full-resolution correction inspection

Explore zooming the corrected result in the editor separately from the original-only
fullscreen viewer. The current GPU preview uses a source with a 2048-pixel long edge.
Scaling that texture cannot reveal missing detail. Compare a full-resolution source with
tiled rendering for images exceeding GPU texture or memory limits. The desktop CPU
`render_corrected` command accepts size zero for full resolution, but currently encodes
JPEG. Evaluate fidelity, latency, memory, cancellation and keeping face and guide overlays
aligned while panning. This is a research note, outside the viewer changes.
