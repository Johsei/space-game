// Ships and stations far away in one stroke (docs/LEISTUNG.md): a model is made of up to a hundred meshes, one for every
// material and moving part, and each costs the phone a command, whether it fills the screen or ten pixels. From where its
// surfaces cannot be told apart any more, one mesh takes their place. Every corner only knows which material it is of; what
// that looks like from afar, the mean of its pictures, stands in a small table that all far models share.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, renderGroup, uniformArray, varying } from "three/tsl";
import * as THREE from "three/webgpu";

import { coarse } from "./kit";
import type { Materials } from "./models";

/** Farther away than this many times where small parts vanish, a model is drawn in one stroke. */
const FAR = 1.6;
/** Farther away than this many times that, round parts have fewer corners: nothing is off by more than a pixel. */
const MIDDLE = 0.2;

/** On the layer `FULL` stations are as well as they can be told apart from the ship, on `PLAIN` as from afar. Shadows and
 *  small pictures only need the latter. */
export const [PLAIN, FULL] = [1, 2];
/** On this one is what throws shadows and is seen by the camera at the bow, but not by the player: the hull around them. */
export const HULL = 3;

/** So many pictures long everything is drawn as if it were near, even behind the camera: what a model needs on the chip is
 *  ready then, and nothing stops when somebody comes closer or turns around. */
const FIRST = 2;

/** What of a model moves as one, or is looked at by itself. */
interface Part {
  root: THREE.Object3D;
  /** All of its surfaces, and those that were not hidden from the beginning. */
  all: THREE.Mesh[];
  near: THREE.Mesh[];
  /** Instead of those they have fewer corners in the middle. */
  middles?: Map<THREE.Mesh, THREE.Mesh>;
  afar?: THREE.Mesh;
  /** Whether it was tried. */
  merged: boolean;
  /** The ball around it, in the axes of `root`. */
  middle: THREE.Vector3;
  reach: number;
  as?: "near" | "middle" | "far";
  small?: boolean;
}

const AT = new THREE.Vector3();
const TO = new THREE.Matrix4();

/** Means of a picture as `textures.ts` works them out; without one everything counts fully. */
const mean = (t: THREE.Texture | null): readonly [number, number, number] => (t?.userData.mean as [number, number, number] | undefined) ?? [1, 1, 1];

export class Afar {
  private readonly all: THREE.MeshStandardMaterial[];
  private readonly numbers: Map<THREE.Material, number>;
  private readonly material = new THREE.MeshStandardNodeMaterial();
  private readonly paint: THREE.Vector4[];
  private readonly shine: THREE.Vector4[];
  /** One for all copies of a model: they share the forms it is made of. */
  private readonly forms = new Map<string, THREE.BufferGeometry>();
  /** Whether a model has been put together for this picture: that takes a moment, so it is one at a time. */
  private busy = false;
  /** How much nearer things seem than to the plain eye. */
  private lens = 1;
  private readonly eye = new THREE.Vector3();
  private readonly known = new WeakMap<THREE.Object3D, Part[]>();

  constructor(materials: Materials) {
    this.all = Object.values(materials);
    this.numbers = new Map(this.all.map((m, i) => [m, i]));
    this.paint = this.all.map((m) => {
      const [tint] = mean(m.map);
      return new THREE.Vector4(m.color.r * tint, m.color.g * tint, m.color.b * tint, m.roughness * mean(m.roughnessMap)[1]);
    });
    this.shine = this.all.map(() => new THREE.Vector4());
    this.glow();
    const which = varying(attribute<"vec4">("normal", "vec4").w.mul(127).round().toInt());
    const paint = uniformArray(this.paint, "vec4").setGroup(renderGroup).element(which) as unknown as THREE.Node<"vec4">;
    const shine = uniformArray(this.shine, "vec4").setGroup(renderGroup).element(which) as unknown as THREE.Node<"vec4">;
    this.material.colorNode = paint.rgb;
    this.material.roughnessNode = paint.w;
    this.material.emissiveNode = shine.rgb;
    this.material.metalnessNode = shine.w;
  }

  /** Before the things of a picture are shown: lights change with the time of the day, some blink, and `camera` may look
   *  through a longer lens. */
  begin(camera: THREE.PerspectiveCamera): void {
    this.busy = false;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.lens = Math.min(1, Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(22.5)));
    this.glow();
  }

  private glow(): void {
    this.all.forEach((m, i) => {
      const k = m.emissiveIntensity * mean(m.emissiveMap)[0];
      this.shine[i].set(m.emissive.r * k, m.emissive.g * k, m.emissive.b * k, m.metalness * mean(m.metalnessMap)[2]);
    });
  }

  /** From now on this model throws its shadows as the few meshes it is from afar, whatever is shown of it: a station has a
   *  hundred meshes, and all of its shadow has to be drawn again whenever something of it turns. Pictures for which it is
   *  enough (`PLAIN` without `FULL`) show it like that, too. */
  cast(model: THREE.Object3D): void {
    model.userData.casts = true;
    for (const p of this.partsOf(model)) {
      this.merge(p, false);
      for (const o of p.near) {
        o.castShadow = false;
        o.layers.set(FULL);
      }
      p.afar?.layers.set(PLAIN);
    }
  }

  /** Shows a model as well as it can be told apart, every part of it (`userData.turns`, `userData.chunk`) for itself: small
   *  things vanish at `fine`, m. */
  show(model: THREE.Object3D, fine: number): void {
    const parts = this.partsOf(model);
    if (this.first(model)) return;
    for (const p of parts) {
      if (!p.root.visible) continue;
      p.root.updateWorldMatrix(true, false);
      const d = Math.max(0, AT.copy(p.middle).applyMatrix4(p.root.matrixWorld).distanceTo(this.eye) - p.reach) * this.lens;
      const far = d > FAR * fine && (p.merged || !this.busy);
      if (far && !p.merged) {
        this.busy = true;
        this.merge(p);
      }
      const as = far ? "far" : d > MIDDLE * fine ? "middle" : "near";
      if (as === "middle" && !p.middles) this.coarsen(p);
      const small = d < fine;
      if (as === p.as && small === p.small) continue;
      [p.as, p.small] = [as, small];
      for (const o of p.near) o.visible = as === "near" && (small || !o.userData.fine) || as === "middle" && !p.middles!.has(o) && (small || !o.userData.fine);
      p.middles?.forEach((o) => (o.visible = as === "middle" && (small || !o.userData.fine)));
      if (!p.afar) continue;
      if (model.userData.casts) p.afar.layers.set(far ? 0 : PLAIN);
      else p.afar.visible = far;
    }
  }

  /** Puts together what a model is from afar, before anybody sees one. */
  prepare(model: THREE.Object3D): void {
    for (const p of this.partsOf(model)) {
      this.merge(p);
      if (p.afar) p.afar.visible = false;
    }
  }

  private first(model: THREE.Object3D): boolean {
    const n = (model.userData.pictures as number | undefined) ?? 0;
    if (n > FIRST) return false;
    model.userData.pictures = n + 1;
    if (n === 0) model.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.frustumCulled) return;
      o.userData.culled = true;
      o.frustumCulled = false;
    });
    if (n < FIRST) return true;
    model.traverse((o) => o.userData.culled && (o.frustumCulled = true));
    return false;
  }

  /** What moves or is looked at by itself (`userData.turns`, `userData.chunk`); what comes and goes by itself
   *  (`userData.apart`) stays as it is. */
  private partsOf(model: THREE.Object3D): Part[] {
    const known = this.known.get(model);
    if (known) return known;
    const all: Part[] = [];
    model.updateMatrixWorld(true);
    const collect = (root: THREE.Object3D) => {
      const part: Part = { root, near: [], all: [], middle: new THREE.Vector3(), reach: 0, merged: false };
      const back = root.matrixWorld.clone().invert();
      const box = new THREE.Box3();
      const inner: THREE.Object3D[] = [];
      const visit = (o: THREE.Object3D) => {
        if (o.userData.apart) return;
        if (o !== root && (o.userData.turns || o.userData.chunk)) {
          inner.push(o);
          return;
        }
        if (o.userData.afar) {
          // A copy of a model that was put together before
          part.afar = o as THREE.Mesh;
          part.merged = true;
        } else if (o instanceof THREE.Mesh) {
          const g = o.geometry as THREE.BufferGeometry;
          if (!g.boundingBox) g.computeBoundingBox();
          box.union(g.boundingBox!.clone().applyMatrix4(TO.multiplyMatrices(back, o.matrixWorld)));
          part.all.push(o);
          if (o.visible) part.near.push(o);
        }
        o.children.forEach(visit);
      };
      visit(root);
      if (!box.isEmpty()) {
        box.getCenter(part.middle);
        part.reach = box.getSize(AT).length() / 2;
        all.push(part);
      }
      inner.forEach(collect);
    };
    collect(model);
    this.known.set(model, all);
    return all;
  }

  /** The same surfaces with fewer corners. */
  private coarsen(p: Part): void {
    p.middles = new Map();
    for (const o of p.near) {
      const form = coarse(o.geometry as THREE.BufferGeometry);
      if (form === o.geometry) continue;
      const mesh = new THREE.Mesh(form, o.material);
      // Scars, if it has some (scars.ts).
      Object.assign(mesh.userData, o.userData);
      mesh.layers.mask = o.layers.mask;
      [mesh.castShadow, mesh.receiveShadow] = [o.castShadow, o.receiveShadow];
      p.middles.set(o, mesh);
      // It stands where the other one stands, and moves with it.
      mesh.matrixAutoUpdate = false;
      mesh.matrix = o.matrix;
      o.parent!.add(mesh);
    }
  }

  /** `rough`: only seen from afar. What throws shadows on something close by has to be a little better. */
  private merge(p: Part, rough = true): void {
    p.merged = true;
    const { root } = p;
    const parts = p.near.flatMap((mesh) => {
      const number = this.numbers.get(mesh.material as THREE.Material);
      // Names on the hull cannot be read from there.
      return number !== undefined && !mesh.userData.fine ? [{ mesh, number }] : [];
    });
    if (parts.length === 0) return;
    const back = root.matrixWorld.clone().invert();
    const at = parts.map(({ mesh }) => back.clone().multiply(mesh.matrixWorld));
    const key = `${rough} ` + parts.map(({ mesh, number }, i) => `${mesh.geometry.id} ${number} ${at[i].elements.map((x) => x.toFixed(2)).join()}`).join("|");
    let form = this.forms.get(key);
    if (!form) this.forms.set(key, form = mergeGeometries(parts.map(({ mesh, number }, i) => this.plain(mesh, at[i], number, rough))));
    p.afar = new THREE.Mesh(form, this.material);
    p.afar.userData.afar = true;
    p.afar.castShadow = p.afar.receiveShadow = true;
    root.add(p.afar);
  }

  /** Place, direction and number of the material: 16 bytes for a corner. */
  private plain(mesh: THREE.Mesh, at: THREE.Matrix4, number: number, rough: boolean): THREE.BufferGeometry {
    const from = coarse(mesh.geometry as THREE.BufferGeometry, rough);
    const pos = from.getAttribute("position").clone().applyMatrix4(at);
    const dir = from.getAttribute("normal").clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(at));
    const twice = this.all[number].side === THREE.DoubleSide;
    const n = pos.count;
    const [place, turned] = [new Float32Array(n * 3 * (twice ? 2 : 1)), new Int8Array(n * 4 * (twice ? 2 : 1))];
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [dir.getX(i), dir.getY(i), dir.getZ(i)];
      place.set([pos.getX(i), pos.getY(i), pos.getZ(i)], 3 * i);
      turned.set([Math.round(127 * x), Math.round(127 * y), Math.round(127 * z), number], 4 * i);
      if (!twice) continue;
      place.set([pos.getX(i), pos.getY(i), pos.getZ(i)], 3 * (n + i));
      turned.set([Math.round(-127 * x), Math.round(-127 * y), Math.round(-127 * z), number], 4 * (n + i));
    }
    const corners = Array.from(from.index!.array);
    const other = twice ? corners.map((_, i) => n + corners[i - (i % 3) + 2 - (i % 3)]) : [];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(place, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(turned, 4, true));
    g.setIndex([...corners, ...other]);
    return g;
  }

  dispose(): void {
    for (const g of this.forms.values()) g.dispose();
    this.material.dispose();
  }
}
