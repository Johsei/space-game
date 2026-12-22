// GLSL for the 3D view (AP-13). Pure presentation: the lighting direction is the Sun's
// position from the core, surfaces are photo maps where there is one (public/textures/CREDITS.md), else procedural.
// All materials use three.js' logarithmic depth buffer, the scene spans 10 orders of magnitude.

const NOISE = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
        mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
        mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * noise3(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}
`;

/** Shared vertex shader for spheres: world position, world normal, unit position, uv. */
export const SPHERE_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUv;
varying vec2 vTileUv;
uniform vec4 uTileRect; // part of the whole map this mesh covers; all of it if zero
void main() {
  vLocal = position;
  vTileUv = uv;
  vUv = uTileRect.z > 0.0 ? uTileRect.xy + uv * uTileRect.zw : uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

/** Surface kinds of PLANET_FRAGMENT. */
export const SURFACE = {
  rock: 0,
  earth: 1,
  venus: 2,
  mars: 3,
  gas: 4,
  ice: 5,
  cracked: 6,
} as const;

export const PLANET_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
uniform int uKind;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uAtmo;
uniform float uAtmoStrength;
uniform float uBands;
uniform float uTime;
uniform sampler2D uLand;
uniform sampler2D uNight;
uniform sampler2D uMap;
uniform sampler2D uClouds;
uniform float uHasClouds;
uniform sampler2D uTile;
uniform float uTileFade;
varying vec2 vTileUv;
uniform float uHasMap;
uniform vec3 uAxisX; // the globe's own axes
uniform vec3 uAxisY;
uniform vec3 uAxisZ;
uniform vec3 uRingN;
uniform vec3 uCenter;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUv;
${NOISE}
void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunPos - vWorldPos);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndl = dot(N, L);
  vec3 p = normalize(vLocal); // body-fixed, y = north pole
  float lat = p.y;
  vec3 albedo;
  float spec = 0.0;
  float cloud = 0.0;
  if (uKind == 0) {
    float n = fbm(p * 7.0);
    float craters = smoothstep(0.62, 0.7, fbm(p * 22.0));
    albedo = mix(uColorA, uColorB, n) * (1.0 - 0.25 * craters);
  } else if (uKind == 1) {
    float land = texture2D(uLand, vUv).r;
    float n = fbm(p * 9.0);
    vec3 ocean = vec3(0.015, 0.06, 0.19);
    vec3 green = vec3(0.12, 0.27, 0.09);
    vec3 dry = vec3(0.50, 0.42, 0.26);
    float desert = smoothstep(0.15, 0.35, abs(lat)) * (1.0 - smoothstep(0.45, 0.6, abs(lat)));
    vec3 ground = mix(green, dry, clamp(desert * 0.9 + (n - 0.5) * 0.8, 0.0, 1.0));
    albedo = mix(ocean, ground, land);
    float ice = smoothstep(0.90, 0.93, abs(lat) + 0.05 * (n - 0.5));
    float seaIce = smoothstep(0.965, 0.985, abs(lat));
    albedo = mix(albedo, vec3(0.88, 0.92, 0.96), max(ice * land, seaIce));
    vec3 map = texture2D(uMap, vUv).rgb;
    if (uTileFade > 0.0) map = mix(map, texture2D(uTile, vTileUv).rgb, uTileFade);
    albedo = mix(albedo, map * 1.15, uHasMap);
    spec = (1.0 - land) * (1.0 - seaIce);
    if (uHasClouds > 0.5) {
      // Which way the Sun is on the map, per km along the ground.
      vec3 east = normalize(vec3(p.z, 0.0, -p.x) + vec3(1e-6, 0.0, 0.0));
      vec3 north = cross(p, east);
      vec3 sunL = normalize(vec3(dot(L, uAxisX), dot(L, uAxisY), dot(L, uAxisZ)));
      float cosLat = max(sqrt(1.0 - lat * lat), 0.1);
      vec2 toSun = vec2(dot(sunL, east) / cosLat / 40075.0, dot(sunL, north) / 20037.0) / max(ndl, 0.25);
      float real = texture2D(uClouds, vUv).b;
      // Billows below the picture's resolution, as far as a pixel can show them.
      float px = length(fwidth(p)) * 6371.0; // km
      float billow = 0.0;
      float edge = min(real * (1.0 - real) * 4.0, 1.0);
      if (edge > 0.02) {
        billow += (noise3(p * 130.0) - 0.5) * 0.55 * (1.0 - smoothstep(12.0, 30.0, px));
        billow += (noise3(p * 290.0 + 5.0) - 0.5) * 0.45 * (1.0 - smoothstep(5.0, 14.0, px));
        billow += (noise3(p * 710.0 + 9.0) - 0.5) * 0.32 * (1.0 - smoothstep(2.0, 6.0, px));
        billow += (noise3(p * 1700.0 + 3.0) - 0.5) * 0.22 * (1.0 - smoothstep(0.8, 2.5, px));
      }
      float full = real + billow * edge * 0.9;
      cloud = smoothstep(0.1, 0.72, full);
      float slope = texture2D(uClouds, vUv + toSun * 9.0).b - real;
      float lit = mix(0.62, 0.97, smoothstep(0.15, 0.95, full)) - clamp(slope, -0.3, 0.4) * 0.6 + billow * 0.22;
      float shade = smoothstep(0.15, 0.9, texture2D(uClouds, vUv + toSun * 5.0).b);
      albedo *= 1.0 - 0.45 * shade;
      albedo = mix(albedo, vec3(0.97, 0.985, 1.0) * lit, cloud * 0.96);
    } else {
      float c = fbm(p * 4.5);
      cloud = smoothstep(0.52, 0.78, c + 0.12 * fbm(p * 18.0));
      albedo = mix(albedo, vec3(0.93, 0.94, 0.96), cloud * 0.85);
    }
    spec *= 1.0 - cloud;
  } else if (uKind == 2) {
    float n = fbm(vec3(p.x * 2.5, p.y * 8.0, p.z * 2.5) + fbm(p * 3.0));
    albedo = mix(uColorA, uColorB, n);
  } else if (uKind == 3) {
    float n = fbm(p * 5.0);
    albedo = mix(uColorA, uColorB, smoothstep(0.3, 0.75, n));
    albedo = mix(albedo, vec3(0.93, 0.91, 0.88), smoothstep(0.93, 0.96, abs(lat)));
  } else if (uKind == 4) {
    float warp = fbm(p * vec3(3.0, 1.0, 3.0) * 2.5);
    float b = sin(lat * uBands + warp * 3.0) * 0.6 + sin(lat * uBands * 2.7 + warp * 5.0) * 0.4;
    float polar = smoothstep(0.75, 0.95, abs(lat));
    albedo = mix(uColorA, uColorB, 0.5 + 0.45 * b);
    albedo = mix(albedo, uColorA * 0.8, polar * 0.6);
    albedo *= 0.88 + 0.24 * fbm(p * 14.0 + vec3(warp));
  } else if (uKind == 6) {
    // Ice crust with long dark cracks: narrow valleys of a warped noise.
    vec3 q = p * 3.0 + 1.5 * vec3(fbm(p * 2.0), fbm(p * 2.0 + 7.0), fbm(p * 2.0 + 13.0));
    float crack = 1.0 - smoothstep(0.0, 0.035, abs(noise3(q * 1.7) - 0.5));
    crack = max(crack, 0.7 * (1.0 - smoothstep(0.0, 0.03, abs(noise3(q * 4.1) - 0.5))));
    albedo = mix(uColorB * (0.85 + 0.25 * fbm(p * 6.0)), uColorA, crack * 0.75);
  } else {
    float b = sin(lat * uBands + 1.5 * fbm(p * 4.0));
    albedo = mix(uColorA, uColorB, 0.5 + 0.2 * b);
  }
  // Photo maps (the Earth mixes its own above, under the clouds).
  if (uKind != 1) {
    // Bright maps (Jupiter, Saturn) would burn out at full sunlight.
    vec3 map = texture2D(uMap, vUv).rgb;
    albedo = mix(albedo, uKind == 0 ? map : pow(map, vec3(1.35)) * 0.92, uHasMap);
  }
  float diff = max(ndl, 0.0);
  // Shadow of Saturn's rings on the planet: where the way to the Sun crosses the ring plane.
  if (dot(uRingN, uRingN) > 0.5) {
    vec3 d = vWorldPos - uCenter;
    float t = -dot(d, uRingN) / dot(L, uRingN);
    float r = length(d + L * t);
    if (t > 0.0) {
      float shade = smoothstep(92000.0, 93500.0, r) * (1.0 - smoothstep(116500.0, 117580.0, r)) * 0.75
        + smoothstep(122170.0, 123000.0, r) * (1.0 - smoothstep(136000.0, 136775.0, r)) * 0.5
        + smoothstep(74658.0, 76000.0, r) * (1.0 - smoothstep(91000.0, 92000.0, r)) * 0.15;
      diff *= 1.0 - shade;
    }
  }
  vec3 color = albedo * (diff * 1.15 + 0.012);
  if (spec > 0.0 && ndl > 0.0) {
    vec3 H = normalize(L + V);
    color += vec3(1.0, 0.95, 0.85) * spec * pow(max(dot(N, H), 0.0), 70.0) * 0.55;
  }
  if (uKind == 1) {
    // Brighter than any real night, so that land and clouds can still be made out.
    color += albedo * vec3(0.06, 0.09, 0.16) * (1.0 - smoothstep(-0.1, 0.25, ndl));
    // City lights on the night side, dimmed by clouds.
    float lights = texture2D(uNight, vUv).r * (1.0 - smoothstep(-0.15, 0.08, ndl)) * (1.0 - 0.8 * cloud);
    color += vec3(1.0, 0.78, 0.45) * lights * 1.1;
  }
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  color += uAtmo * uAtmoStrength * rim * smoothstep(-0.25, 0.6, ndl);
  gl_FragColor = vec4(color, 1.0);
}
`;

/** The air seen edge on, a thin shell around the globe drawn from behind. */
export const AIR_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
uniform vec3 uCenter;
uniform float uRadius;
varying vec3 vWorldPos;
void main() {
  #include <logdepthbuf_fragment>
  // How high the line of sight passes over the ground, and whether the Sun shines there.
  vec3 D = normalize(vWorldPos - cameraPosition);
  vec3 C = uCenter - cameraPosition;
  vec3 low = D * max(dot(C, D), 0.0) - C;
  float h = max(length(low) - uRadius, 0.0);
  float day = smoothstep(-0.22, 0.25, dot(normalize(low), normalize(uSunPos - uCenter)));
  vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(0.12, 0.32, 0.95), smoothstep(0.0, 45.0, h));
  float a = exp(-h / 17.0) * (1.0 - smoothstep(70.0, 95.0, h)) * day;
  // At night a faint glow, so that the rim of the Earth shows against the stars.
  float glow = exp(-h / 30.0) * (1.0 - smoothstep(70.0, 95.0, h)) * (1.0 - day) * 0.16;
  gl_FragColor = vec4(col * a * 0.95 + vec3(0.3, 0.55, 0.8) * glow, max(a, glow));
}
`;

export const SUN_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUv;
${NOISE}
void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float mu = max(dot(N, V), 0.0);
  float limb = 0.35 + 0.65 * pow(mu, 0.55);
  vec3 p = normalize(vLocal);
  float g = fbm(p * 60.0 + vec3(uTime * 0.03));
  vec3 col = mix(vec3(1.0, 0.62, 0.25), vec3(1.0, 0.95, 0.82), limb) * limb * (0.88 + 0.24 * g);
  gl_FragColor = vec4(col * 1.25, 1.0);
}
`;

/** Camera-facing quad around the Sun, additive. */
export const GLOW_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

export const GLOW_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uCore;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(vUv - 0.5) * 2.0;
  float halo = exp(-d * 3.2) * 0.75 + exp(-d * 12.0) * 1.1;
  float core = (1.0 - smoothstep(uCore * 0.7, uCore, d)) * 1.5;
  float a = (halo + core) * (1.0 - smoothstep(0.8, 1.0, d));
  gl_FragColor = vec4(uColor * a, a);
}
`;

export const RING_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vWorldPos;
varying float vR;
void main() {
  vR = length(position.xy);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

/** Saturn's rings: density by radius (C, B, Cassini division, A), shadow of the planet. */
export const RING_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
uniform vec3 uCenter;
uniform float uPlanetR;
uniform vec3 uNormal;
uniform float uInner;
uniform float uOuter;
uniform float uCassIn;
uniform float uCassOut;
varying vec3 vWorldPos;
varying float vR;
float density(float r) {
  float bStart = uInner + (uCassIn - uInner) * 0.4;
  float d = 0.0;
  if (r < bStart) d = 0.12 + 0.1 * smoothstep(uInner, bStart, r);
  else if (r < uCassIn) d = 0.72 + 0.18 * sin(r * 0.00035);
  else if (r < uCassOut) d = 0.04;
  else d = 0.5 + 0.08 * sin(r * 0.0006);
  d *= 0.9 + 0.1 * sin(r * 0.0021) * sin(r * 0.00083);
  d *= smoothstep(uInner, uInner * 1.01, r) * (1.0 - smoothstep(uOuter * 0.995, uOuter, r));
  return clamp(d, 0.0, 1.0);
}
void main() {
  #include <logdepthbuf_fragment>
  float dens = density(vR);
  vec3 L = normalize(uSunPos - vWorldPos);
  vec3 oc = vWorldPos - uCenter;
  float b = dot(oc, L);
  float c = dot(oc, oc) - uPlanetR * uPlanetR;
  float lit = (b < 0.0 && b * b - c > 0.0) ? 0.06 : 1.0;
  float sunAngle = abs(dot(normalize(uNormal), L));
  vec3 col = vec3(0.86, 0.79, 0.66) * lit * (0.25 + 0.75 * sqrt(sunAngle));
  gl_FragColor = vec4(col * dens * 1.1, dens * 0.95);
}
`;
