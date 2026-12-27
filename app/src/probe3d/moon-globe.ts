// The Moon close by or far away, and the Earth far away (AP-62): two balls of the backdrop, in its kilometres.
// No air: where the Sun does not shine it is dark, and right beside that every crater throws its shadow.
import { dot, Fn, float, max, mix, normalize, positionGeometry, smoothstep, texture, uniform, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import { KEEP_NORMALS } from "./normals";

const Y = vec3(0, 1, 0);

/** A ball with a map on it, y to its North Pole, x to longitude 0. */
export abstract class Globe {
  readonly mesh: THREE.Mesh;
  /** Camera and Sun in the axes of the ball, the camera in its radii. */
  protected readonly eye = uniform(new THREE.Vector3(0, 0, 3));
  protected readonly sun = uniform(new THREE.Vector3(0, 1, 0));
  private readonly back = new THREE.Quaternion();
  protected readonly trash: { dispose(): void }[] = [];

  constructor(private readonly radius: number, wide: number, high: number) {
    const mat = new THREE.MeshBasicNodeMaterial({ mrtNode: KEEP_NORMALS });
    mat.depthWrite = false;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, wide, high), mat);
    this.mesh.frustumCulled = false;
    this.trash.push(this.mesh.geometry, mat);
  }

  protected paint(color: THREE.Node<"vec3">): void {
    (this.mesh.material as THREE.MeshBasicNodeMaterial).colorNode = color;
  }

  protected map(url: string, onError: () => void, color: boolean): THREE.Texture {
    const t = new THREE.TextureLoader().load(url, undefined, undefined, onError);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    this.trash.push(t);
    return t;
  }

  /** `at`: from the camera, `size` times as big as it is made. */
  place(at: THREE.Vector3, size: number, turn: THREE.Quaternion, sun: THREE.Vector3): void {
    this.mesh.position.copy(at);
    this.mesh.scale.setScalar(size);
    this.mesh.quaternion.copy(turn);
    this.back.copy(turn).invert();
    this.eye.value.copy(at).multiplyScalar(-1 / (size * this.radius)).applyQuaternion(this.back);
    this.sun.value.copy(sun).applyQuaternion(this.back);
  }

  /** Too small for any pixel. It stays in the picture: what comes and goes makes shaders. */
  away(): void {
    this.mesh.scale.setScalar(1e-9);
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}

export class MoonGlobe extends Globe {
  /** `light`: radiance of a white surface in the Sun. */
  constructor(textures: string, radius: number, light: number, onError: (what: string) => void) {
    super(radius, 160, 80);
    const face = this.map(`${textures}/moon.jpg`, () => onError("moon.jpg"), true);
    const relief = this.map(`${textures}/moon-relief.jpg`, () => onError("moon-relief.jpg"), false);
    this.paint(Fn(() => {
      const P = normalize(positionGeometry).toVar();
      const V = normalize(this.eye.sub(P)).toVar();
      const east = normalize(Y.cross(P)).toVar();
      const north = P.cross(east);
      const r = texture(relief, uv()).toVar();
      // Seen under a flat angle the slopes add up to more than there is.
      const slope = r.xy.sub(0.5).mul(2 * 0.55 * 1.25);
      const N = normalize(P.sub(east.mul(slope.x)).sub(north.mul(slope.y))).toVar();
      const flat = dot(P, this.sun).toVar();
      const mu0 = max(dot(N, this.sun), 0).mul(smoothstep(-0.03, 0.03, flat)).toVar();
      const mu = max(dot(P, V), 0.02).toVar();
      // Dust throws light back to where it came from: a full Moon is as bright at its rim as in the middle.
      const dusty = mu0.mul(2).div(mu0.add(mu).add(0.02));
      const shine = mix(mu0, dusty.mul(0.62), 0.55);
      const albedo = texture(face, uv()).rgb.mul(vec3(0.6, 0.58, 0.55)).mul(r.z.mul(0.9).add(0.55));
      return albedo.mul(shine.mul(light / Math.PI).add(0.0012));
    })());
  }
}

/** The Earth as the sky of the Moon has it: two degrees wide. */
export class FarEarth extends Globe {
  constructor(textures: string, radius: number, light: number, onError: (what: string) => void) {
    super(radius, 48, 24);
    const face = this.map(`${textures}/earth-far.jpg`, () => onError("earth-far.jpg"), true);
    this.paint(Fn(() => {
      const P = normalize(positionGeometry).toVar();
      const V = normalize(this.eye.sub(P));
      const sunny = dot(P, this.sun).toVar();
      const mu = max(dot(P, V), 0);
      const day = smoothstep(-0.12, 0.25, sunny).mul(max(sunny, 0).mul(0.75).add(0.25));
      const rim = float(1).sub(mu).pow(3).mul(0.55);
      return texture(face, uv()).rgb.mul(0.85).add(vec3(0.2, 0.42, 0.9).mul(rim)).mul(day).mul(light / Math.PI);
    })());
  }
}
