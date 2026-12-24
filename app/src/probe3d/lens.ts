// What a good camera adds at the highest level: faint ghosts of what dazzles, corners a little darker, and the fine grain of
// a dark picture. All of it stays below what one would notice first.
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";
import { lensflare } from "three/addons/tsl/display/LensflareNode.js";
import { float, fract, int, screenUV, sin, smoothstep, time, vec2, vec4 } from "three/tsl";
import type * as THREE from "three/webgpu";

/** `glow`: only what is brighter than white, already blurred. */
export function cinema(picture: THREE.Node<"vec4">, glow: THREE.Node<"vec4">, passes: { dispose(): void }[]): THREE.Node<"vec4"> {
  const ghosts = lensflare(glow, { threshold: float(0.35), ghostSamples: int(4), ghostSpacing: float(0.28), ghostAttenuationFactor: float(24), downSampleRatio: 4 });
  const soft = gaussianBlur(ghosts, vec2(6), 3);
  passes.push(ghosts, soft);
  const from = screenUV.sub(0.5);
  const corners = smoothstep(0.95, 0.35, from.length()).mul(0.22).add(0.78);
  const grain = fract(sin(screenUV.dot(vec2(127.1, 311.7)).add(time.fract())).mul(43758.5453)).sub(0.5).mul(0.012);
  return vec4(picture.rgb.add(soft.rgb.mul(0.35)).mul(corners).mul(grain.add(1)).add(grain.mul(0.04)), 1);
}
