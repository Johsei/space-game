// The sky behind everything: the 9,096 stars of the Yale Bright Star Catalogue at their real
// places, brightness and colour (tools/make_sky_assets.py), and a hint of the Milky Way along
// the real galactic plane. Decoration on real data: parallax is far below a pixel anywhere in
// the solar system. Frame: ecliptic of J2000, like the scene.

import * as THREE from "three";

const STAR_VERTEX = /* glsl */ `
attribute float aMag;
attribute vec3 aColor;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  // Flux falls by 100^(1/5) per magnitude. Bright stars grow, faint ones fade.
  float flux = pow(2.512, 2.0 - aMag);
  gl_PointSize = uScale * clamp(2.0 + 1.9 * pow(flux, 0.35), 2.2, 8.0);
  vAlpha = clamp(0.22 + 0.75 * pow(flux, 0.42), 0.0, 1.0);
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * vec4(position * 5.0, 1.0);
}
`;

const STAR_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-d * d * 3.5) * (1.0 - smoothstep(0.85, 1.0, d));
  gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.35 * a) * a * vAlpha * 1.4, 1.0);
}
`;

const BAND_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
`;

// Galactic north pole at ecliptic longitude 180.02 deg, latitude 29.81 deg; galactic centre at
// 266.84 deg, -5.54 deg (J2000).
const BAND_FRAGMENT = /* glsl */ `
varying vec3 vDir;
const vec3 POLE = vec3(-0.86767, -0.00030, 0.49714);
const vec3 CENTRE = vec3(-0.05487, -0.99383, -0.09654);
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1) * 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 d = normalize(vDir);
  float b = dot(d, POLE);
  float c = dot(d, CENTRE) * 0.5 + 0.5;
  float n = 0.55 * noise(d * 6.0) + 0.3 * noise(d * 15.0) + 0.15 * noise(d * 37.0);
  float width = mix(0.10, 0.19, c * c);
  float glow = exp(-(b * b) / (width * width)) * mix(0.35, 1.0, c * c) * (0.45 + 0.9 * n);
  float dust = exp(-(b * b) / 0.0025) * smoothstep(0.42, 0.68, n) * 0.6;
  vec3 col = mix(vec3(0.55, 0.65, 0.95), vec3(1.0, 0.86, 0.68), c);
  gl_FragColor = vec4(col * glow * (1.0 - dust) * 0.2, 1.0);
}
`;

/** Rough colour of a black body of `k` kelvin, washed out like stars look to the eye. */
function starColor(k: number): [number, number, number] {
  const t = Math.min(Math.max((k - 3000) / 9000, 0), 1);
  return t < 0.33
    ? [1, 0.72 + 0.75 * t, 0.5 + 1.35 * t]
    : [1 - 0.45 * (t - 0.33), 0.97 - 0.2 * (t - 0.33), 1];
}

/** Milky Way at once, stars as soon as the catalogue is loaded. */
export function buildSky(starsUrl: string): THREE.Group {
  const group = new THREE.Group();
  const band = new THREE.Mesh(
    new THREE.SphereGeometry(6, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: BAND_VERTEX,
      fragmentShader: BAND_FRAGMENT,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    }),
  );
  group.add(band);
  fetch(starsUrl)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`stars: ${r.status}`))))
    .then((buffer) => group.add(stars(new DataView(buffer))))
    .catch((e: unknown) => console.warn("star catalogue not loaded", e));
  return group;
}

function stars(data: DataView): THREE.Points {
  const n = Math.floor(data.byteLength / 8);
  const pos = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  const color = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) pos[3 * i + k] = data.getInt16(8 * i + 2 * k, true) / 32767;
    mag[i] = data.getUint8(8 * i + 6) / 25 - 2;
    color.set(starColor(data.getUint8(8 * i + 7) * 100), 3 * i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aMag", new THREE.BufferAttribute(mag, 1));
  geo.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: { uScale: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  points.frustumCulled = false;
  return points;
}
