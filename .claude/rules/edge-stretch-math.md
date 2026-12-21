---
paths:
  - "crates/core/src/edge_stretch.rs"
  - "src/lib/edgeStretch.ts"
  - "src/lib/edgeStretchShader.ts"
  - "src/lib/EdgeStretchCanvas.svelte"
---
# Edge Stretch Correction math

- `crates/core/src/edge_stretch.rs` is the source of truth for the formulas (math docs at the top of the file).
- `src/lib/edgeStretchShader.ts` (GPU preview) must implement exactly the same inverse mapping.
  A change on one side without the other makes the preview differ from the saved file.
- `EdgeStretchSettings` (fields, ranges, defaults) must match in `edge_stretch.rs` and `src/lib/edgeStretch.ts`;
  the Rust `Mapping` struct must match `EdgeStretchMapping` in `edgeStretch.ts` and the uniforms that
  `EdgeStretchCanvas.svelte` passes to the shader.
- After a change: `cargo test -p photowrench-core edge_stretch::` and `npm run check`, and update the
  defaults in SPEC.md if they changed.
