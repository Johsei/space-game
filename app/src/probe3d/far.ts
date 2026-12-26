// Ships and stations far away in one stroke (docs/LEISTUNG.md): a model is made of up to a hundred meshes, one for every
// material and moving part, and each costs the phone a command, whether it fills the screen or ten pixels. From where its
// surfaces cannot be told apart any more, one mesh takes their place. Every corner only knows which material it is of; what
// that looks like from afar, the mean of its pictures, stands in a small table that all far models share.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute, renderGroup, uniformArray, varying } from "three/tsl";
import * as THREE from "three/webgpu";

import { detail } from "./kit";
import type { Materials } from "./models";

/** Farther away than this many times where small parts vanish, a model is drawn in one stroke. */
const FAR = 1.6;

/** So many pictures long everything is drawn as if it were near, even behind the camera: what a model needs on the chip is
 *  ready then, and nothing stops when somebody comes closer or turns around. */
const FIRST = 2;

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
    this.lens = Math.min(1, Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(22.5)));
    this.glow();
  }

  private glow(): void {
    this.all.forEach((m, i) => {
      const k = m.emissiveIntensity * mean(m.emissiveMap)[0];
      this.shine[i].set(m.emissive.r * k, m.emissive.g * k, m.emissive.b * k, m.metalness * mean(m.metalnessMap)[2]);
    });
  }

  /** From now on this model throws its shadows as the one mesh it is from afar, whatever is shown of it: a station has a
   *  hundred meshes, and all of its shadow has to be drawn again whenever something of it turns. */
  cast(model: THREE.Object3D): void {
    model.userData.farReady = model.userData.casts = true;
    model.updateMatrixWorld(true);
    this.merge(model);
    model.traverse((o) => {
      if (o.userData.near) o.castShadow = false;
      if (o.userData.afar) o.layers.set(1);
    });
  }

  /** Shows a model as well as it can be told apart at this distance; small parts vanish at `fine`. */
  show(model: THREE.Object3D, distance: number, fine: number): void {
    if (this.first(model)) return;
    const d = distance * this.lens;
    const far = d > FAR * fine;
    if (!far) {
      if (model.userData.far) {
        this.swap(model, false);
        model.userData.detail = undefined;
      }
      detail(model, d < fine);
    } else if (!model.userData.far && (model.userData.farReady || !this.busy)) this.swap(model, true);
  }

  /** Puts together what a model is from afar, before anybody sees one. */
  prepare(model: THREE.Object3D): void {
    model.userData.farReady = true;
    model.updateMatrixWorld(true);
    this.merge(model);
    model.traverse((o) => {
      if (o.userData.afar) o.visible = false;
    });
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

  private swap(model: THREE.Object3D, far: boolean): void {
    model.userData.far = far;
    if (far && !model.userData.farReady) {
      model.userData.farReady = this.busy = true;
      model.updateMatrixWorld(true);
      this.merge(model);
    }
    model.traverse((o) => {
      if (o.userData.afar && model.userData.casts) o.layers.set(far ? 0 : 1);
      else if (o.userData.afar) o.visible = far;
      else if (o.userData.near) o.visible = !far;
    });
  }

  /** What turns within a model (`userData.turns`) gets a mesh of its own, and what comes and goes by itself
   *  (`userData.apart`) stays as it is. */
  private merge(root: THREE.Object3D): void {
    const parts: { mesh: THREE.Mesh; number: number }[] = [];
    const turning: THREE.Object3D[] = [];
    const visit = (o: THREE.Object3D) => {
      if (o.userData.apart) return;
      if (o !== root && o.userData.turns) {
        turning.push(o);
        return;
      }
      if (o instanceof THREE.Mesh) {
        const number = this.numbers.get(o.material as THREE.Material);
        // Names on the hull cannot be read from there.
        if (number !== undefined && !o.userData.fine) parts.push({ mesh: o, number });
        o.userData.near = true;
      }
      o.children.forEach(visit);
    };
    visit(root);
    if (parts.length > 0) {
      const back = root.matrixWorld.clone().invert();
      const at = parts.map(({ mesh }) => back.clone().multiply(mesh.matrixWorld));
      const key = parts.map(({ mesh, number }, i) => `${mesh.geometry.id} ${number} ${at[i].elements.map((x) => x.toFixed(2)).join()}`).join("|");
      let form = this.forms.get(key);
      if (!form) this.forms.set(key, form = mergeGeometries(parts.map(({ mesh, number }, i) => this.plain(mesh, at[i], number))));
      const mesh = new THREE.Mesh(form, this.material);
      mesh.userData.afar = true;
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    turning.forEach((o) => this.merge(o));
  }

  /** Place, direction and number of the material: 16 bytes for a corner. */
  private plain(mesh: THREE.Mesh, at: THREE.Matrix4, number: number): THREE.BufferGeometry {
    const from = mesh.geometry as THREE.BufferGeometry;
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
