// The real sky around the ship: every star down to magnitude 8 at its place, in its brightness and colour, and behind
// them the Milky Way as the Gaia satellite counted it, 1.8 billion stars with the dark clouds of dust before them
// (tools/make_sky_assets.py). Axes: ecliptic of J2000; whoever uses it turns the group.
import {
  attribute, cameraProjectionMatrix, exp, Fn, length, max, mix, modelViewMatrix, normalize, positionGeometry, positionLocal, screenSize,
  smoothstep, texture, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { starColor } from "./heavens";
import { KEEP_NORMALS } from "./normals";

/** Files in app/public. */
const STARS = "/stars-8m.bin";
const GALAXY = "milky-way.webp";
/** Smallest width of a star's quad in pixels; about half of it glows. */
const LEAST_PX = 3.7;
/** In a picture of fewer lines than this the quads are bigger, and the stars have to be as much fainter. */
const FULL_LINES = 800;

export class Stars {
  readonly group = new THREE.Group();
  private readonly trash: { dispose(): void }[] = [];
  private gone = false;

  /** Drawn around the camera at `far` units, first of all things. `light`: how bright, 1 = night. */
  constructor(textures: string, private readonly far: number, private readonly light: THREE.Node<"float">, onError: (what: string) => void) {
    const map = new THREE.TextureLoader().load(`${textures}/${GALAXY}`, undefined, undefined, () => onError(GALAXY));
    map.format = THREE.RedFormat;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.wrapS = THREE.RepeatWrapping;
    const mat = this.glow();
    mat.side = THREE.BackSide;
    mat.colorNode = Fn(() => {
      const d = normalize(positionLocal).toVar();
      const v = texture(map, vec2(d.y.atan(d.x).div(2 * Math.PI).add(0.5), d.z.clamp(-1, 1).asin().div(Math.PI).add(0.5))).r.toVar();
      // The map holds the logarithm, over a range of 1000; eyes squeeze that to about 60. The dark sky
      // between the stars stays black.
      const b = max(exp(v.sub(1).mul(4.1)).sub(0.045), 0);
      return mix(vec3(0.55, 0.66, 1), vec3(1, 0.82, 0.64), smoothstep(0.4, 0.8, v)).mul(b).mul(0.42).mul(light);
    })();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(far, 48, 32), mat);
    dome.renderOrder = -45;
    dome.frustumCulled = false;
    this.group.add(dome);
    this.trash.push(map, dome.geometry);
    fetch(STARS)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => !this.gone && this.add(new DataView(b)))
      .catch(() => onError(STARS));
  }

  private glow(): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthWrite: false });
    this.trash.push(m);
    return m;
  }

  /** One small triangle per star, around the disc one sees. */
  private add(data: DataView): void {
    const n = Math.floor(data.byteLength / 8);
    const dir = new Float32Array(n * 3);
    const look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) dir[3 * i + k] = data.getInt16(8 * i + 2 * k, true) / 32767;
      // Light falls by 100^(1/5) per magnitude; eyes squeeze that range together.
      const flux = Math.pow(2.512, 2 - (data.getUint8(8 * i + 6) / 25 - 2));
      const b = 1.25 * Math.pow(flux, 0.66);
      const [r, g, bl] = starColor(data.getUint8(8 * i + 7) * 100);
      look.set([b * r, b * g, b * bl, 0.9 + 0.6 * Math.pow(flux, 0.33)], 4 * i);
    }
    const g = new THREE.InstancedBufferGeometry();
    const x = Math.sqrt(3) / 2;
    g.setAttribute("position", new THREE.Float32BufferAttribute([-x, -0.5, 0, x, -0.5, 0, 0, 1, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0.5 - x, 0, 0.5 + x, 0, 0.5, 1.5], 2));
    g.setAttribute("starDir", new THREE.InstancedBufferAttribute(dir, 3));
    g.setAttribute("starLook", new THREE.InstancedBufferAttribute(look, 4));
    g.instanceCount = n;
    const mat = this.glow();
    const starDir = attribute<"vec3">("starDir", "vec3");
    const starLook = attribute<"vec4">("starLook", "vec4");
    mat.vertexNode = Fn(() => {
      const view = modelViewMatrix.mul(vec4(starDir, 0)).xyz.mul(this.far);
      const pixel = cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y).mul(0.5).reciprocal().mul(this.far);
      const size = max(pixel.mul(LEAST_PX), 0.0013 * this.far).mul(starLook.w);
      return cameraProjectionMatrix.mul(vec4(view.add(vec3(positionGeometry.xy.mul(size), 0)), 1));
    })();
    mat.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      return starLook.xyz.mul(exp(d.mul(d).mul(-5))).mul(smoothstep(1, 0.8, d)).mul(this.light).mul(screenSize.y.div(FULL_LINES).clamp(0.2, 1));
    })();
    const stars = new THREE.Mesh(g, mat);
    stars.frustumCulled = false;
    stars.renderOrder = -40;
    this.group.add(stars);
    this.trash.push(g);
  }

  dispose(): void {
    this.gone = true;
    for (const t of this.trash) t.dispose();
  }
}
