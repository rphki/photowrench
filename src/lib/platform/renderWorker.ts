/**
 * Web Worker for the full-resolution export in the web app, so the page stays responsive.
 * Runs its own instance of the WebAssembly core (`crates/wasm`).
 */
import init, { render, renderRgba } from "../wasm/photowrench_wasm.js";

type Job =
  | { id: number; kind: "file"; data: Uint8Array; settings: unknown }
  | { id: number; kind: "rgba"; rgba: Uint8ClampedArray; width: number; height: number; settings: unknown };

const ready = init();
const scope = self as unknown as {
  onmessage: (e: MessageEvent<Job>) => void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = async (e) => {
  const job = e.data;
  try {
    await ready;
    const bytes =
      job.kind === "file"
        ? render(job.data, job.settings)
        : renderRgba(new Uint8Array(job.rgba.buffer), job.width, job.height, job.settings);
    scope.postMessage({ id: job.id, bytes }, [bytes.buffer]);
  } catch (err) {
    scope.postMessage({ id: job.id, error: err instanceof Error ? err.message : String(err) });
  }
};
