// GLSL for the Earth on the map (`earth.ts`). Light, clouds, sea and air follow the picture in flight
// (`probe3d/backdrop.ts`, where the reasons for the formulas stand), so that both show the same Earth; only what is
// costly is simpler. Everything is worked out in the axes of the globe, with its surface at length 1.
import { NOISE } from "./shaders";

/** The map: a stereographic one, squeezed towards its rim; middle = below the camera, rim = other side of the Earth. */
const FRAME = /* glsl */ `
uniform vec3 uCentre;
uniform vec3 uEast;
uniform vec3 uNorth;
uniform float uGrip;
vec2 flatten(vec3 p) {
  vec2 u = vec2(dot(p, uEast), dot(p, uNorth)) / max(dot(p, uCentre) + 1.0, 1e-3) * uGrip;
  return u / (sqrt(dot(u, u) + 1.0) + 1.0);
}
vec3 placeAt(vec2 m) {
  float r = max(dot(m, m), 1e-9);
  vec2 q = m / max(1.0, sqrt(r) / 0.995);
  vec2 s = q * 2.0 / max(1.0 - dot(q, q), 1e-3) / uGrip;
  float k = dot(s, s) + 1.0;
  return (uCentre * (2.0 - k) + (uEast * s.x + uNorth * s.y) * 2.0) / k;
}
`;

export const FLAT_VERTEX = /* glsl */ `
varying vec2 vMap;
void main() {
  vMap = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const PACK_FRAGMENT = /* glsl */ `
uniform sampler2D uDay;
uniform sampler2D uClouds;
varying vec2 vMap;
void main() {
  vec2 at = vMap * 0.5 + 0.5;
  gl_FragColor = vec4(texture2D(uDay, at).rgb, texture2D(uClouds, at).r);
}
`;

export const FAR_FRAGMENT = /* glsl */ `
#define PI 3.14159265359
${FRAME}
uniform sampler2D uBase;
uniform float uBaseDense;
varying vec2 vMap;
void main() {
  vec3 p = normalize(placeAt(vMap));
  vec2 at = vec2(atan(-p.z, p.x) / (2.0 * PI) + 0.5, asin(clamp(p.y, -1.0, 1.0)) / PI + 0.5);
  // The jump at longitude 180 would look like a coarse place, so the level is told.
  float wide = max(length(dFdx(p)), length(dFdy(p)));
  gl_FragColor = textureLod(uBase, at, max(log2(max(wide * uBaseDense, 1e-3)), 0.0));
}
`;

export const NEAR_VERTEX = /* glsl */ `
${FRAME}
uniform vec3 uCorner; // west, north, side; rad
varying vec2 vTile;
void main() {
  vTile = uv;
  float lon = uCorner.x + uv.x * uCorner.z;
  float lat = uCorner.y - (1.0 - uv.y) * uCorner.z;
  gl_Position = vec4(flatten(vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon))), 0.0, 1.0);
}
`;

export const NEAR_FRAGMENT = /* glsl */ `
uniform sampler2D uDay;
uniform sampler2D uClouds;
varying vec2 vTile;
void main() {
  gl_FragColor = vec4(texture2D(uDay, vTile).rgb, texture2D(uClouds, vTile).r);
}
`;

export const EARTH_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vBall;
varying vec2 vUv;
void main() {
  vBall = position;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

/** Air, night and what the lens makes of it: the same numbers as in flight. */
const AIR = /* glsl */ `
#define SUN_LIGHT 5.5
#define EARTH_R 6371.0
#define AIR_H 8.0
#define ALONG 72.0
const vec3 AIR = vec3(0.052, 0.112, 0.262);
const vec3 TWICE = vec3(1.12, 1.22, 1.45);
const vec3 NIGHT_AIR = vec3(0.0052, 0.0088, 0.0152);
const vec3 GLOW = vec3(0.0175, 0.035, 0.0175);
#define GLOW_H 95.0
#define GLOW_W 7.0
#define MOST 2.15
uniform vec3 uEye;
uniform vec3 uSun;
varying vec3 vBall;
float mass(float mu) { return 1.0 / (mu + 0.026); }
float molecules(float c) { return (c * c + 1.0) * 0.75; }
float dark(float s) { return 1.0 - smoothstep(-0.2, 0.0, s); }
vec3 fit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
// The film of the flight (ACES), and from light to the colours of the screen.
vec3 develop(vec3 c) {
  c *= 0.8 / 0.6;
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = fit(c);
  c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c;
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
`;

export const EARTH_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${AIR}
${FRAME}
${NOISE}
uniform sampler2D uMap; // colour, and in alpha the thickness of the clouds
uniform sampler2D uLights;
uniform float uSeen;
varying vec2 vUv;
vec2 gx;
vec2 gy;
float thickness(vec3 p) { return textureGrad(uMap, flatten(p) * 0.5 + 0.5, gx, gy).a; }
void main() {
  #include <logdepthbuf_fragment>
  if (uSeen < 0.5) { gl_FragColor = vec4(0.004, 0.008, 0.016, 1.0); return; }
  vec3 P = normalize(vBall);
  vec3 V = normalize(uEye - P);
  vec3 L = uSun;
  float ndl = dot(P, L);
  float mu = max(dot(P, V), 0.01);
  vec2 at = flatten(P) * 0.5 + 0.5;
  gx = dFdx(at);
  gy = dFdy(at);
  float px = length(fwidth(P)) * EARTH_R; // km
  vec4 raw = textureGrad(uMap, at, gx, gy);
  vec3 bare = raw.rgb * raw.rgb;
  float d = raw.a;

  // Wisps and heaps finer than the map, as far as a pixel can show them.
  float frayed = 0.0;
  if (px < 30.0) {
    frayed = (noise3(P * 260.0) - 0.5) * 0.34 * (1.0 - smoothstep(9.0, 24.0, px));
    if (px < 10.0) frayed += (noise3(P * 640.0 + 5.0) - 0.5) * 0.28 * (1.0 - smoothstep(3.0, 10.0, px));
    if (px < 4.0) frayed += (noise3(P * 1500.0 + 9.0) - 0.5) * 0.22 * (1.0 - smoothstep(1.2, 4.0, px));
  }
  float loose = min(d * (1.0 - d) * 4.0, 1.0) * 0.85 + 0.06;
  d = clamp(d + frayed * loose * smoothstep(0.015, 0.12, d), 0.0, 1.0);
  float cover = (1.0 - pow(1.0 - d, 3.4)) * smoothstep(0.005, 0.05, d);

  // Which way the clouds slope towards the Sun, and what stands between it and the ground.
  vec3 toSun = L - P * ndl;
  float level = max(length(toSun), 1e-3);
  vec3 ahead = toSun / level;
  float run = level / max(ndl, 0.09);
  float reach = max(3.5, px * 1.5) / EARTH_R;
  float side = clamp(0.5 - (thickness(normalize(P + ahead * reach)) - raw.a) * 2.3 * inversesqrt(reach * EARTH_R / 3.5), 0.0, 1.0);
  float over = thickness(normalize(P + ahead * min(run * 2.2, 14.0) / EARTH_R));
  float higher = thickness(normalize(P + ahead * min(run * 6.0, 45.0) / EARTH_R));
  float shut = clamp(smoothstep(0.0, 0.3, higher - d - 0.35) * 0.6 + smoothstep(0.0, 0.25, over - d - 0.12) * 0.5, 0.0, 1.0);
  float below = 1.0 - clamp(smoothstep(0.1, 0.5, over) * 0.5 + smoothstep(0.35, 0.8, higher) * 0.3, 0.0, 0.78);
  float bright = clamp((mix(0.5, 0.8, smoothstep(0.05, 0.9, d)) + (side - 0.5) * 0.55) * (1.0 - shut * 0.62) + frayed * 0.16, 0.05, 1.0);

  // Sunlight on its way down, a little of it bent around the edge of the day.
  float high = (ndl + sqrt(ndl * ndl + 0.0012)) * 0.5;
  vec3 down = exp(-AIR * mass(high)) * smoothstep(-0.05, 0.02, ndl);
  vec3 light = down * high * SUN_LIGHT / PI;
  vec3 glow = vec3(0.045, 0.075, 0.14) * sqrt(high) * smoothstep(-0.06, 0.1, ndl) * SUN_LIGHT / PI;

  float water = smoothstep(0.0, 0.06, raw.b - raw.r);
  vec3 land = bare * 1.35;
  vec3 sea = bare * vec3(0.34, 0.5, 0.62) + vec3(0.001, 0.004, 0.009);
  // The Sun on the waves.
  vec3 H = normalize(L + V);
  float ndh = max(dot(P, H), 0.05);
  float rough = mix(0.006, 0.034, noise3(P * 14.0));
  float facing = pow(1.0 - max(dot(V, H), 0.0), 5.0) * 0.98 + 0.02;
  float glint = min(exp((ndh * ndh - 1.0) / (ndh * ndh) / rough) / (rough * PI) * facing / (max(mu, 0.12) * 4.0 * pow(ndh, 4.0))
    * SUN_LIGHT * smoothstep(0.0, 0.05, ndl) * water * 0.42, 3.2);
  vec3 face = mix(land, sea, water) * (light * below + glow) + down * glint * below;
  vec3 cloud = bright * light + glow * 0.75;
  vec3 lit = mix(face, cloud, cover);

  float night = 1.0 - smoothstep(-0.12, 0.04, ndl);
  if (night > 0.0) {
    float lights = texture2D(uLights, vUv).r;
    // Streets and districts, finer than the picture of the lights.
    float close = 1.0 - smoothstep(3.0, 12.0, px);
    float town = 1.0;
    if (close > 0.0 && lights > 0.02) town = mix(1.0, smoothstep(0.35, 0.8, noise3(P * 900.0)) * (0.4 + 3.0 * pow(noise3(P * 2600.0), 2.0)) * 1.5 + 0.12, close);
    lit += vec3(1.0, 0.68, 0.36) * pow(lights, 1.5) * town * night * (1.0 - cover * 0.85) * 1.5;
  }

  // Brighter than in flight, and into the dusk: on a map land and clouds are to be made out at night, too.
  lit += vec3(0.02, 0.03, 0.052) * (cover * 1.3 + bare * 4.0 + 0.25) * (1.0 - smoothstep(-0.1, 0.25, ndl));

  // Air between ground and camera.
  vec3 some = AIR * (1.0 - cover * pow(d, 0.8) * 0.55);
  float out_ = mass(mu);
  vec3 seen = exp(-some * out_);
  float toEye = -dot(V, L);
  float forward = pow(max(toEye, 0.0), 8.0) * 0.5;
  vec3 haze = (1.0 - exp(-some * (out_ + mass(high)))) * (high / (high + mu)) * (molecules(toEye) + forward) * TWICE
    * SUN_LIGHT / (4.0 * PI) * smoothstep(-0.12, 0.04, ndl);
  vec3 dusk = mix(exp(-some * mass(high) * 0.35), vec3(1.0), smoothstep(0.0, 0.2, ndl));
  float steep = sqrt(1.0 - (1.0 - mu * mu) * pow(EARTH_R / (EARTH_R + GLOW_H), 2.0));
  vec3 veil = (NIGHT_AIR * (1.0 - seen) + GLOW * (GLOW_W * sqrt(PI) / (MOST * sqrt(2.0 * EARTH_R * GLOW_W))) / steep) * dark(ndl);
  gl_FragColor = vec4(develop(lit * seen + haze * dusk + veil), 1.0);
}
`;

/** The air seen edge on, a thin shell around the globe drawn from behind. */
export const AIR_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${AIR}
float layer(float x) {
  float from = x - 0.441;
  return pow(from * from + 0.325, -0.25) * exp(-exp(-(x * 1.955 + 1.788))) * sqrt(PI) / MOST;
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 ray = normalize(vBall - uEye);
  // The lowest point of the line of sight.
  vec3 nearest = uEye + ray * max(-dot(uEye, ray), 0.0);
  float h = max((length(nearest) - 1.0) * EARTH_R, 0.0);
  float s = dot(normalize(nearest), uSun);
  float thin = exp(-h / AIR_H);
  float c0 = dot(ray, uSun);
  vec3 day = vec3(0.0);
  // Eight stretches of the way, and the share of the air in and before each.
  float before = 0.0;
  for (int i = 0; i < 8; i++) {
    float x = -1.75 + 0.5 * float(i);
    float share = exp(-x * x * 0.5) / 4.79634;
    float up = s + c0 * x * sqrt(AIR_H / EARTH_R);
    float rise = 1.0 / (abs(up) + 0.026);
    float dip = exp(min(up * up * EARTH_R / (2.0 * AIR_H), 12.0)) * 77.0 - rise;
    vec3 sunny = exp(-AIR * thin * exp(-x * x * 0.5) * (up >= 0.0 ? rise : dip));
    day += AIR * thin * share * ALONG * sunny * exp(-AIR * thin * (before + 0.5 * share) * ALONG);
    before += share;
  }
  float forward = pow(max(c0, 0.0), 24.0) * 2.5 + pow(max(c0, 0.0), 4.0) * 0.5;
  day *= (molecules(c0) + forward) * TWICE * SUN_LIGHT / (4.0 * PI);
  // At night a dull blue seam, and the green line of the airglow.
  vec3 seen = 1.0 - exp(-AIR * thin * ALONG);
  float haze = 1.0 - exp(-exp(-h / 20.0) * 2.0);
  float hidden = 1.0 - (1.0 - seen.g) * (1.0 - haze);
  vec3 glow = GLOW * layer((GLOW_H - h) / GLOW_W) * (1.0 - 0.5 * seen);
  vec3 night = (NIGHT_AIR * seen + glow + NIGHT_AIR * (1.0 - seen) * haze) * dark(s);
  gl_FragColor = vec4(develop(day + night), hidden);
}
`;
