// The Earth's air at night, for both pictures of the Earth: from orbit (`backdrop.ts`) and from a voyage (`sky.ts`).
import { exp, Fn, smoothstep, vec3, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

const EARTH_R = 6371;
/** How much of the light the air scatters or swallows on the way straight down, for red, green and blue: molecules
 *  (680, 550 and 440 nm) and a little dust. */
export const AIR = [0.052, 0.112, 0.262] as const;
/** Scale height of the air, km. */
export const AIR_H = 8;
/** Air along the ground from space to space, 1 = straight up. */
export const ALONG = 72;
/** Ozone and dust reach further up than the thick air: their optical depth along such a ray and their scale height, km.
 *  Ozone alone takes 0.03 straight down, about 1.5 along its layer at 20 km; that it thins out evenly is a simplification. */
const [HAZE, HAZE_H] = [2, 20] as const;
/** What the dark air gives back of moonlight, starlight and its own glow, seen through all of it. Much brighter than it is,
 *  like the lights of the cities: next to a lit ship one would see neither. */
const NIGHT_AIR = [0.0052, 0.0088, 0.0152] as const;
/** Airglow: oxygen shines by itself in a thin layer, green at 95 km. Its height, half its thickness, km, and its light where
 *  one looks along the layer. */
const [GLOW_H, GLOW_W, GLOW] = [95, 7, [0.0175, 0.035, 0.0175]] as const;
/** The most the fit in `along` reaches. */
const MOST = 2.15;

/** Air shines and hides what is behind it; the share of the picture that is covered stays as it is. */
export const VEIL = {
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

/** How much of a layer like the airglow lies along a ray whose lowest point is `x` half thicknesses below its middle: the
 *  integral of exp(-(u² - x)²) over u, fitted to 0.05 of at most 2.15. Outside nothing, a bright line right at the layer, and a
 *  veil below, where the ray crosses it twice at a slant. The shader below says the same. */
export const layer = (x: number): number =>
  Math.sqrt(Math.PI) * ((x - 0.441) ** 2 + 0.325) ** -0.25 * Math.exp(-Math.exp(-(1.955 * x + 1.788)));

const along = (h: THREE.Node<"float">) => {
  const x = h.negate().add(GLOW_H).div(GLOW_W).toVar();
  const from = x.sub(0.441);
  return from.mul(from).add(0.325).pow(-0.25).mul(exp(exp(x.mul(1.955).add(1.788).negate()).negate())).mul(Math.sqrt(Math.PI) / MOST);
};

/** Night, by the sine of the Sun's height there. */
const dark = (s: THREE.Node<"float">) => smoothstep(0, -0.2, s);

/** Beside the Earth, along a ray whose lowest point is `h` km up: a dull blue seam on the ground that thins out upwards, and
 *  the green line of the airglow with its veil below. In w how much of what is behind is hidden: stars go down in the air
 *  instead of ending at a hard edge. For `VEIL`. */
export const nightRim = Fn(([h, s]: [THREE.Node<"float">, THREE.Node<"float">]) => {
  const seen = vec3(...AIR).mul(exp(h.div(-AIR_H))).mul(ALONG).negate().exp().oneMinus().toVar();
  const haze = exp(exp(h.div(-HAZE_H)).mul(-HAZE)).oneMinus().toVar();
  const hidden = seen.g.oneMinus().mul(haze.oneMinus()).oneMinus();
  // The far half of the glowing layer lies behind the thick air.
  const glow = vec3(...GLOW).mul(along(h)).mul(seen.mul(-0.5).add(1));
  return vec4(vec3(...NIGHT_AIR).mul(seen).add(glow).add(vec3(...NIGHT_AIR).mul(seen.oneMinus()).mul(haze)).mul(dark(s)), hidden);
});

/** The same air before the ground: `hidden` is how much of the ground it hides, `mu` the slope of the ray, 1 = straight
 *  down. The ray crosses the glowing layer once, so at the edge of the Earth this meets `nightRim`. */
export const nightHaze = (hidden: THREE.Node<"vec3">, mu: THREE.Node<"float">, s: THREE.Node<"float">) => {
  const steep = mu.mul(mu).oneMinus().mul((EARTH_R / (EARTH_R + GLOW_H)) ** 2).oneMinus().sqrt();
  const once = steep.reciprocal().mul((GLOW_W * Math.sqrt(Math.PI)) / (MOST * Math.sqrt(2 * EARTH_R * GLOW_W)));
  return vec3(...NIGHT_AIR).mul(hidden).add(vec3(...GLOW).mul(once)).mul(dark(s));
};
