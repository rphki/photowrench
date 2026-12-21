/**
 * Fragment shader of the GPU preview. It computes the same inverse mapping as
 * `Mapping::source_of` in `crates/core/src/correction.rs` (with the edge stretch step from
 * `edge_stretch.rs`); mirror changes made there.
 */
export const VERTEX_SHADER = `#version 300 es
in vec2 position;
out vec2 vUv;
void main() {
  // vUv: (0,0) top left, like the texture rows.
  vUv = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform bool corrected;  // false: show the original
uniform int mode;        // edge stretch: 0 = off, 1 = horizontal/vertical, 2 = diagonal
uniform float k;         // parameter of the projection family
uniform float q;         // exponent of the vertical squeeze
uniform float focal;     // focal length in half image diagonals
uniform float scale;     // zoom for the auto crop
uniform vec2 aspect;     // aspect factors (x, y)
uniform mat3 homography; // inverse perspective homography (corrected -> original)
uniform vec2 halfSize;   // half width/height in half image diagonals
in vec2 vUv;
out vec4 color;

const float HALF_PI = 1.5707963267948966;

// Inverse of g_k: image coordinate -> angle. false outside the domain.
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

// Edge stretch step (EdgeMapping::source_of). false if there is no source.
bool edgeStretch(inout vec2 p) {
  vec2 a = p / focal;
  vec2 s = a;
  if (mode == 1) {
    float phi;
    if (!inverseProjection(k, a.x, phi)) return false;
    s = vec2(tan(phi), a.y / pow(cos(phi), q));
  } else if (mode == 2) {
    float rho = length(a);
    if (rho > 1e-9) {
      float theta;
      if (!inverseProjection(k, rho, theta)) return false;
      s = a / rho * tan(theta);
    }
  } else {
    return true;
  }
  p = s * focal;
  return true;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * halfSize;
  if (corrected) {
    p = p * scale / aspect;
    if (!edgeStretch(p)) { color = vec4(0.0); return; }
    vec3 h = homography * vec3(p, 1.0);
    if (h.z <= 1e-9) { color = vec4(0.0); return; }
    p = h.xy / h.z;
  }
  vec2 uv = p / (2.0 * halfSize) + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { color = vec4(0.0); return; }
  color = texture(image, uv);
}`;
