/**
 * Web Worker for the heavy work in the web app (full-resolution export, face detection), so the
 * page stays responsive. Runs its own instance of the WebAssembly core (`crates/wasm`).
 */
import init, { detectFaces, render, renderRgba } from "../wasm/photowrench_wasm.js";

type Job =
  | { kind: "init"; wasmUrl: string }
  | { id: number; kind: "file"; data: Uint8Array; settings: unknown }
  | { id: number; kind: "rgba"; rgba: Uint8ClampedArray; width: number; height: number; settings: unknown }
  | { id: number; kind: "faces"; gray: Uint8Array; width: number; height: number };

// The page sends the URL of the .wasm file first.
let start: (url: string) => void;
const ready = new Promise<string>((resolve) => (start = resolve)).then((url) => init({ module_or_path: url }));
const scope = self as unknown as {
  onmessage: (e: MessageEvent<Job>) => void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = async (e) => {
  const job = e.data;
  if (job.kind === "init") {
    start(job.wasmUrl);
    return;
  }
  try {
    await ready;
    if (job.kind === "faces") {
      scope.postMessage({ id: job.id, result: detectFaces(job.gray, job.width, job.height) });
      return;
    }
    const bytes =
      job.kind === "file"
        ? render(job.data, job.settings)
        : renderRgba(new Uint8Array(job.rgba.buffer), job.width, job.height, job.settings);
    scope.postMessage({ id: job.id, result: bytes }, [bytes.buffer]);
  } catch (err) {
    scope.postMessage({ id: job.id, error: err instanceof Error ? err.message : String(err) });
  }
};
