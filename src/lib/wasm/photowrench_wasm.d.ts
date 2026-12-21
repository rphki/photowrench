/* tslint:disable */
/* eslint-disable */

/**
 * Shader constants for the GPU preview (same as the `correction_mapping` command).
 */
export function correctionMapping(settings: any, width: number, height: number): any;

/**
 * Finds faces in a grayscale image (one byte per pixel, about 1200 px), as on the desktop.
 */
export function detectFaces(gray: Uint8Array | number[], width: number, height: number): any;

/**
 * Image size and EXIF data (same as the `image_info` command).
 */
export function imageInfo(bytes: Uint8Array | number[]): any;

/**
 * Applies the correction at full resolution and encodes the result in the source format,
 * keeping EXIF data (fixed up like on the desktop) and the color profile.
 */
export function render(bytes: Uint8Array | number[], settings: any): Uint8Array;

/**
 * Like [`render`], for images the browser decoded itself (e.g. HEIC in Safari): takes RGBA pixels
 * and returns a JPEG without metadata.
 */
export function renderRgba(rgba: Uint8Array | number[], width: number, height: number, settings: any): Uint8Array;

/**
 * Perspective settings for guide lines (same as the `solve_perspective` command).
 */
export function solvePerspective(lines: any, width: number, height: number, settings: any): any;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly correctionMapping: (a: any, b: number, c: number) => [number, number, number];
    readonly detectFaces: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly imageInfo: (a: number, b: number) => [number, number, number];
    readonly render: (a: number, b: number, c: any) => [number, number, number, number];
    readonly renderRgba: (a: number, b: number, c: number, d: number, e: any) => [number, number, number, number];
    readonly solvePerspective: (a: any, b: number, c: number, d: any) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
