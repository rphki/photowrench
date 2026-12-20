/**
 * Fragment-Shader der GPU-Vorschau. Er rechnet dieselbe Rückabbildung wie
 * `Mapping::source_of` in `src-tauri/src/volume.rs`; Änderungen dort hier nachziehen.
 */
export const VERTEX_SHADER = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  // vUv: (0,0) oben links, wie die Zeilen der Textur.
  vUv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform int mode;      // 0 = aus, 1 = horizontal/vertikal, 2 = diagonal
uniform float k;       // Parameter der Projektionsfamilie
uniform float q;       // Exponent der vertikalen Stauchung
uniform float focal;   // Brennweite in halben Bilddiagonalen
uniform float scale;   // Zoom für den automatischen Zuschnitt
uniform vec2 halfSize; // halbe Breite/Höhe in halben Bilddiagonalen
in vec2 vUv;
out vec4 color;

const float HALF_PI = 1.5707963267948966;

// Umkehrung von g_k: Bildkoordinate -> Winkel. false außerhalb des Definitionsbereichs.
bool inverseProjection(float kk, float t, out float phi) {
  if (kk > 1e-6) {
    phi = atan(kk * t) / kk;
  } else if (kk < -1e-6) {
    float st = -kk * t;
    if (abs(st) > 1.0) return false;
    phi = asin(st) / -kk;
  } else {
    phi = t;
  }
  return abs(phi) < HALF_PI - 1e-4;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * halfSize;
  vec2 a = p * scale / focal;
  vec2 s = a;
  if (mode == 1) {
    float phi;
    if (!inverseProjection(k, a.x, phi)) { color = vec4(0.0); return; }
    s = vec2(tan(phi), a.y / pow(cos(phi), q));
  } else if (mode == 2) {
    float rho = length(a);
    if (rho > 1e-9) {
      float theta;
      if (!inverseProjection(k, rho, theta)) { color = vec4(0.0); return; }
      s = a / rho * tan(theta);
    }
  }
  vec2 uv = s * focal / (2.0 * halfSize) + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { color = vec4(0.0); return; }
  color = texture(image, uv);
}`;
