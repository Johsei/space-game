// The Sun as a camera sees it (AP-74): a disc so bright that it burns out, and what its light does in the lens: a wide glow
// and fine rays. Flight (`backdrop.ts`) and journey (`sky.ts`) show the same one. From farther out all of it is smaller,
// just as the Sun is: at Jupiter it is little more than a bright star.
//
// Two squares that face the camera. The disc lies behind Earth and Moon, which cover it exactly. The glow comes about in the
// lens and therefore lies over them, for as long as something of the disc can be seen.
import { abs, atan, cos, exp, Fn, length, sin, smoothstep, uniform, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import { AIR, AIR_H, ALONG } from "./night-air";
import { KEEP_NORMALS } from "./normals";

const RAD = Math.PI / 180;
/** Radius of the disc from the Earth, degrees. */
export const SUN_DEG = 0.265;
/** How far the glow reaches there, degrees. */
const REACH = 27;
/** Edge of the disc in its square, so that it is smooth. */
const EDGE = 0.8;

export interface Ball {
  /** Middle from the camera, km, and radius, km. */
  at: THREE.Vector3;
  radius: number;
  air: boolean;
}

/** How much of the Sun is left behind these balls, and its colour: near the ground its light goes through all the air there
 *  is, and red comes through best. */
export function sunlightPast(sun: THREE.Vector3, balls: readonly Ball[]): { share: number; tint: [number, number, number] } {
  let share = 1;
  const tint: [number, number, number] = [1, 1, 1];
  for (const { at, radius, air } of balls) {
    const far = at.length();
    const off = Math.acos(THREE.MathUtils.clamp(at.dot(sun) / far, -1, 1));
    const above = off - Math.asin(Math.min(1, radius / far));
    share *= THREE.MathUtils.smoothstep(above / RAD, -SUN_DEG, SUN_DEG);
    if (!air || off > Math.PI / 2) continue;
    const height = Math.max(0, far * Math.sin(off) - radius);
    AIR.forEach((x, i) => (tint[i]! *= Math.exp(-x * ALONG * Math.exp(-height / AIR_H))));
  }
  return { share, tint };
}

export class Sun {
  readonly disc: THREE.Mesh;
  readonly glow: THREE.Mesh;
  private readonly tint = uniform(new THREE.Vector3(1, 1, 1));
  private readonly power = uniform(1);
  private readonly ahead = new THREE.Vector3();

  /** `far`: how far away it is drawn. */
  constructor(private readonly far: number) {
    const additive = { blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthWrite: false };
    const disc = new THREE.MeshBasicNodeMaterial(additive);
    disc.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      return vec3(1, 0.96, 0.9).mul(this.tint).mul(smoothstep(EDGE + 0.06, EDGE - 0.06, d)).mul(60);
    })();
    const glow = new THREE.MeshBasicNodeMaterial(additive);
    glow.colorNode = Fn(() => {
      const p = uv().sub(0.5).mul(2 * REACH).toVar();
      /** Degrees from the middle. */
      const r = length(p).toVar();
      const a = atan(p.y, p.x).toVar();
      // Overexposed: what one sees as the Sun is several times as wide as the Sun.
      const burnt = exp(r.div(0.85).pow(2).negate()).mul(30);
      const near = exp(r.div(-0.95)).mul(4.5);
      const wide = r.div(2.6).pow(2).add(1).reciprocal().mul(0.14).add(exp(r.div(-9)).mul(0.035));
      // Eight needles of light from the blades of the aperture, some longer than others; between them many fine ones of any length.
      const needle = exp(r.mul(abs(sin(a.add(0.21).mul(4)))).div(r.mul(0.05).add(0.22)).negate()).mul(exp(r.div(sin(a.mul(3).add(0.6)).mul(1.5).add(3.6)).negate())).mul(1.1);
      const strands = sin(a.mul(23).add(1.3)).mul(sin(a.mul(14).add(4))).mul(cos(a.mul(37))).mul(0.5).add(0.5);
      const fine = strands.pow(5).mul(exp(r.div(-2.6))).mul(1.5);
      const all = burnt.add(near).add(wide).add(needle).add(fine).mul(smoothstep(REACH, REACH * 0.45, r));
      // Farther out a little cooler, as coatings of lenses are.
      const color = vec3(1, 0.965, 0.91).mul(exp(r.div(-5))).add(vec3(0.8, 0.9, 1).mul(exp(r.div(-5)).oneMinus()));
      return color.mul(this.tint).mul(all).mul(this.power);
    })();
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), disc);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow);
    this.disc.frustumCulled = this.glow.frustumCulled = false;
  }

  /** `towards`: length 1, in the axes of the group they hang in, `face` turns them to the camera there. `size`: of the disc,
   *  against that from the Earth. Answers how much it dazzles, 0 to 1. */
  place(towards: THREE.Vector3, face: THREE.Quaternion, size: number, past: { share: number; tint: readonly [number, number, number] }): number {
    this.tint.value.set(...past.tint);
    this.power.value = past.share;
    for (const mesh of [this.disc, this.glow]) {
      mesh.position.copy(towards).multiplyScalar(this.far);
      mesh.quaternion.copy(face);
    }
    this.disc.scale.setScalar((2 * this.far * Math.tan(SUN_DEG * RAD) * size) / EDGE);
    // Hidden it stays in the picture as next to nothing, so that nothing has to be made ready when it rises.
    this.glow.scale.setScalar(past.share > 0 ? 2 * this.far * Math.tan(REACH * RAD) * size : 1e-3);
    const middle = this.ahead.set(0, 0, -1).applyQuaternion(face).dot(towards);
    return THREE.MathUtils.smoothstep(middle, Math.cos(48 * RAD), Math.cos(12 * RAD)) * past.share * Math.min(1, size);
  }

  dispose(): void {
    for (const mesh of [this.disc, this.glow]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}

/** What is left of the stars when the Sun dazzles that much: the camera is set for it. */
export const besideSun = (dazzle: number) => 1 - 0.6 * dazzle;
