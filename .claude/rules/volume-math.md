---
paths:
  - "src-tauri/src/volume.rs"
  - "src/lib/volume.ts"
  - "src/lib/volumeShader.ts"
  - "src/lib/VolumeCanvas.svelte"
---
# Volume Deformation math

- `src-tauri/src/volume.rs` is the source of truth for the formulas (math docs at the top of the file).
- `src/lib/volumeShader.ts` (GPU preview) must implement exactly the same inverse mapping.
  A change on one side without the other makes the preview differ from the saved file.
- `VolumeSettings` (fields, ranges, defaults) must match in `volume.rs` and `src/lib/volume.ts`;
  the Rust `Mapping` struct must match `VolumeMapping` in `volume.ts` and the uniforms that
  `VolumeCanvas.svelte` passes to the shader.
- After a change: `cd src-tauri && cargo test volume::` and `npm run check`, and update the
  defaults in SPEC.md if they changed.
