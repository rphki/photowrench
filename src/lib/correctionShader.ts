/**
 * Fragment shader of the GPU preview. It computes the same inverse mapping as
 * `Mapping::source_of` in `crates/core/src/correction.rs` (with the steps from `edge_stretch.rs`,
 * `perspective.rs` and `center_bloat.rs`); mirror changes made there.
 */

/** Face slots of the shader, same as `MAX_FACES` in center_bloat.rs. */
export const SHADER_FACES = 8;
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
uniform int faceCount;
uniform vec4 faceEllipse[8]; // cx, cy, rx, ry
uniform vec4 faceParams[8];  // cos, sin, k, e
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

// Inverse of the Center Bloat Correction of one face (FaceMapping::source_of).
vec2 faceSource(vec2 p, vec4 ell, vec4 par) {
  vec2 d = p - ell.xy;
  vec2 local = vec2(d.x * par.x + d.y * par.y, -d.x * par.y + d.y * par.x) / ell.zw;
  float rhoOut = length(local);
  if (rhoOut >= 1.0 || rhoOut < 1e-9) return p;
  float k = par.z;
  float e = par.w;
  float rho = rhoOut;
  for (int i = 0; i < 6; i++) {
    float base = 1.0 - k * (1.0 - rho * rho);
    float s = pow(base, e);
    float ds = e * pow(base, e - 1.0) * 2.0 * k * rho;
    rho = clamp(rho - (rho * s - rhoOut) / (s + rho * ds), rhoOut, 1.0);
  }
  vec2 u = local * (rho / rhoOut) * ell.zw;
  return ell.xy + vec2(u.x * par.x - u.y * par.y, u.x * par.y + u.y * par.x);
}

vec2 facesSource(vec2 p) {
  for (int i = 0; i < 8; i++) {
    if (i >= faceCount) break;
    vec2 d = p - faceEllipse[i].xy;
    vec4 par = faceParams[i];
    vec2 local = vec2(d.x * par.x + d.y * par.y, -d.x * par.y + d.y * par.x) / faceEllipse[i].zw;
    if (length(local) < 1.0) return faceSource(p, faceEllipse[i], par);
  }
  return p;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0 * halfSize;
  if (corrected) {
    p = p * scale / aspect;
    if (!edgeStretch(p)) { color = vec4(0.0); return; }
    vec3 h = homography * vec3(p, 1.0);
    if (h.z <= 1e-9) { color = vec4(0.0); return; }
    p = facesSource(h.xy / h.z);
  }
  vec2 uv = p / (2.0 * halfSize) + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) { color = vec4(0.0); return; }
  color = texture(image, uv);
}`;
