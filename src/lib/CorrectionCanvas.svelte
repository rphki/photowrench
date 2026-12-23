<script lang="ts">
  /**
   * GPU preview of the corrections: loads the image as a WebGL2 texture and computes the
   * correction in the fragment shader. Without `mapping`, the original is shown.
   * Until the texture is ready, the small image `low` stands in for it.
   * `overlay` is drawn on top of the image, in a box of exactly the displayed image size.
   */
  import type { Snippet } from "svelte";
  import type { CorrectionMapping } from "./correction";
  import { FRAGMENT_SHADER, SHADER_FACES, VERTEX_SHADER } from "./correctionShader";

  let {
    src,
    low,
    alt,
    mapping,
    onsize,
    onunsupported,
    overlay,
  }: {
    src: string;
    low: string;
    alt: string;
    mapping: CorrectionMapping | null;
    /** Reports the pixel size of the loaded image. */
    onsize?: (width: number, height: number) => void;
    /** WebGL2 is missing or the image cannot be loaded as a texture. */
    onunsupported?: () => void;
    overlay?: Snippet;
  } = $props();

  let stage: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let box = $state({ width: 0, height: 0 });
  let imageSize = $state<{ width: number; height: number } | null>(null);
  let ready = $state(false);
  let failed = $state(false);
  /** URL of a small image that failed to load; it is hidden instead of showing a broken icon. */
  let failedLow = $state("");
  /** Counts restored GPU contexts; each one needs the texture again. */
  let restored = $state(0);

  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let texture: WebGLTexture | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};

  function compile(type: number, source: string): WebGLShader {
    const shader = gl!.createShader(type)!;
    gl!.shaderSource(shader, source);
    gl!.compileShader(shader);
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      throw new Error(gl!.getShaderInfoLog(shader) ?? "Shader error");
    }
    return shader;
  }

  function init(): boolean {
    gl = canvas.getContext("webgl2", { premultipliedAlpha: false, antialias: false });
    if (!gl) return false;
    try {
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "");
    } catch (e) {
      console.error("Correction shader:", e);
      return false;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["image", "corrected", "mode", "k", "q", "focal", "scale", "aspect", "homography", "halfSize", "faceCount", "faceEllipse", "faceParams"]) {
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    texture = gl.createTexture();
    return true;
  }

  function unsupported() {
    failed = true;
    onunsupported?.();
  }

  $effect(() => {
    if (!init()) unsupported();
    // Phones take the GPU context away, e.g. in the background. The canvas would then show a
    // broken image icon: hide it (`ready`) and draw again once the context is back.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = () => {
      if (document.visibilityState === "visible") unsupported();
      else timer = setTimeout(giveUp, 5000);
    };
    const onLost = (e: Event) => {
      e.preventDefault(); // allows the browser to restore it
      ready = false;
      clearTimeout(timer);
      timer = setTimeout(giveUp, 5000);
    };
    const onRestored = () => {
      clearTimeout(timer);
      if (init()) restored++;
      else unsupported();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    const observer = new ResizeObserver(([entry]) => {
      box = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    observer.observe(stage);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  });

  // Load the image and upload it as a texture.
  $effect(() => {
    const url = src;
    restored;
    // "" = the web app is still preparing the image; the effect runs again when it is ready.
    if (!gl || failed || !url) return;
    ready = false;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      // While the context is lost, `restored` triggers another load.
      if (cancelled || !gl || gl.isContextLost()) return;
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
      let source: TexImageSource = img;
      if (img.naturalWidth > max || img.naturalHeight > max) {
        const f = max / Math.max(img.naturalWidth, img.naturalHeight);
        const c = document.createElement("canvas");
        c.width = Math.floor(img.naturalWidth * f);
        c.height = Math.floor(img.naturalHeight * f);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        source = c;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      } catch (e) {
        console.error("Texture:", e);
        unsupported();
        return;
      }
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      imageSize = { width: img.naturalWidth, height: img.naturalHeight };
      onsize?.(img.naturalWidth, img.naturalHeight);
      ready = true;
    };
    img.onerror = () => {
      if (!cancelled) unsupported();
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  });

  // Canvas as large as the fitted image, in device pixels.
  const fitted = $derived.by(() => {
    if (!imageSize || box.width === 0 || box.height === 0) return null;
    const f = Math.min(box.width / imageSize.width, box.height / imageSize.height);
    return { width: imageSize.width * f, height: imageSize.height * f };
  });

  $effect(() => {
    if (!gl || !ready || !fitted) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(fitted.width * dpr));
    canvas.height = Math.max(1, Math.round(fitted.height * dpr));
    const m = mapping;
    const size = imageSize!;
    const diag = Math.hypot(size.width, size.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(uniforms.image, 0);
    gl.uniform1i(uniforms.corrected, m?.active ? 1 : 0);
    gl.uniform1i(uniforms.mode, m?.edge.mode ?? 0);
    gl.uniform1f(uniforms.k, m?.edge.k ?? 1);
    gl.uniform1f(uniforms.q, m?.edge.q ?? 0);
    gl.uniform1f(uniforms.focal, m?.focal ?? 1);
    gl.uniform1f(uniforms.scale, m?.scale ?? 1);
    gl.uniform2f(uniforms.aspect, m?.aspect[0] ?? 1, m?.aspect[1] ?? 1);
    // The core sends the matrix row-major; WebGL2 can transpose it on upload.
    gl.uniformMatrix3fv(uniforms.homography, true, m?.homography ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const faces = (m?.faces ?? []).slice(0, SHADER_FACES);
    gl.uniform1i(uniforms.faceCount, faces.length);
    if (faces.length > 0) {
      gl.uniform4fv(uniforms.faceEllipse, faces.flatMap((f) => [f.cx, f.cy, f.rx, f.ry]));
      gl.uniform4fv(uniforms.faceParams, faces.flatMap((f) => [f.cos, f.sin, f.k, f.e]));
    }
    gl.uniform2f(uniforms.halfSize, size.width / diag, size.height / diag);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  });
</script>

<div class="stage" bind:this={stage}>
  {#if !ready && low && low !== failedLow}
    <img class="low" src={low} {alt} draggable="false" onerror={() => (failedLow = low)} />
  {/if}
  <div
    class={["frame", { hidden: !ready }]}
    style:width={fitted ? `${fitted.width}px` : undefined}
    style:height={fitted ? `${fitted.height}px` : undefined}
  >
    <canvas bind:this={canvas} aria-label={alt}></canvas>
    {#if ready && overlay}{@render overlay()}{/if}
  </div>
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .low {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    user-select: none;
  }
  .frame {
    position: relative;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  .hidden {
    display: none;
  }
</style>
