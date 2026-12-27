// The sky behind everything: the 41,411 stars down to magnitude 8 at their real
// places, brightness and colour (tools/make_sky_assets.py), and the Milky Way as Gaia counted it,
// the same as in flight (`probe3d/stars.ts`, `star-field.ts`). Decoration on real data: parallax is far below a pixel anywhere in
// the solar system. Frame: ecliptic of J2000, like the scene.

import * as THREE from "three";

import { BAND, GRAIN, grain } from "../star-field";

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

const num = (x: number) => x.toFixed(5);
const rgb = (c: readonly number[]) => `vec3(${c.map(num).join(", ")})`;

// The same sums as in `probe3d/stars.ts`; the map holds the logarithm of the count. Display values here, light there.
const BAND_FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform sampler2D uMap;
uniform sampler2D uGrain;
void main() {
  vec3 d = normalize(vDir);
  float v = textureLod(uMap, vec2(atan(d.y, d.x) / 6.2831853 + 0.5, asin(clamp(d.z, -1.0, 1.0)) / 3.1415927 + 0.5), 0.0).r;
  vec3 col = mix(${rgb(BAND.thin)}, ${rgb(BAND.dense)}, smoothstep(${num(BAND.from)}, ${num(BAND.to)}, v))
    * max(exp((v - 1.0) * ${num(BAND.steep)}) - ${num(BAND.floor)}, 0.0) * ${num(BAND.power)};
  vec3 a = abs(d);
  vec3 f = a.z >= a.x && a.z >= a.y ? d : (a.y >= a.x ? d.zxy : d.yzx);
  float size = max(length(dFdx(d)), length(dFdy(d))) * ${num(GRAIN.tiles * GRAIN.size / 2)};
  float seed = textureLod(uGrain, f.xy / f.z * ${num(GRAIN.tiles / 2)}, max(log2(size), 0.0)).r;
  col += vec3(0.82, 0.89, 1.0) * seed * (exp((v - 1.0) * ${num(GRAIN.steep)}) * ${num(GRAIN.many)} + ${num(GRAIN.few)});
  gl_FragColor = vec4(pow(col * 0.34 + ${rgb(BAND.dark)} * 0.12, vec3(0.5)), 1.0);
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
export function buildSky(starsUrl: string, map: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const faint = new THREE.DataTexture(grain(), GRAIN.size, GRAIN.size, THREE.RedFormat);
  faint.wrapS = faint.wrapT = THREE.RepeatWrapping;
  faint.magFilter = THREE.LinearFilter;
  faint.minFilter = THREE.LinearMipmapLinearFilter;
  faint.generateMipmaps = true;
  faint.needsUpdate = true;
  const band = new THREE.Mesh(
    new THREE.SphereGeometry(6, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: BAND_VERTEX,
      fragmentShader: BAND_FRAGMENT,
      uniforms: { uMap: { value: map }, uGrain: { value: faint } },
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
