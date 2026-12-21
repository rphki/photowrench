---
paths:
  - "crates/core/src/correction.rs"
  - "crates/core/src/edge_stretch.rs"
  - "crates/core/src/perspective.rs"
  - "src/lib/correction.ts"
  - "src/lib/correctionShader.ts"
  - "src/lib/CorrectionCanvas.svelte"
---
# Correction math

- `crates/core/src/correction.rs` (chain, auto crop, warp), `edge_stretch.rs` and `perspective.rs`
  are the source of truth for the formulas (math docs at the top of each file).
- `src/lib/correctionShader.ts` (GPU preview) must implement exactly the same inverse mapping as
  `Mapping::source_of`. A change on one side without the other makes the preview differ from the
  saved file.
- `Settings` and its parts (fields, ranges, defaults) must match `CorrectionSettings` in
  `src/lib/correction.ts`; the Rust `Mapping` struct must match `CorrectionMapping` there and the
  uniforms that `CorrectionCanvas.svelte` passes to the shader.
- After a change: `cargo test -p photowrench-core` and `npm run check`, and update the defaults in
  SPEC.md if they changed.
