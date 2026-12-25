// When the shadows have to be drawn anew. Their map is the biggest single picture of all (docs/LEISTUNG.md), and most of the
// time nothing in it moves: the ship lies docked, flies straight on, or drifts beside a station. Then the last one is as good.
import * as THREE from "three";

/** From so far away the Sun looks at the middle of a map, m: a whole station fits in between. */
export const SUN_M = 1000;

interface Caster {
  of: THREE.Object3D;
  /** Reach around its middle, m. */
  reach: number;
  middle: THREE.Vector3;
}

export class Shade {
  private casters: Caster[] = [];
  private children = -1;
  private newest?: THREE.Object3D;
  private readonly sun = new THREE.Vector3();
  private half = 0;
  /** Where everything stood in the last shadow map, from the middle of it. */
  private readonly last = new Map<THREE.Object3D, THREE.Matrix4>();
  private known = new WeakMap<THREE.Object3D, Caster[]>();

  /** Whether shadows of what is in this square around `at` have changed by more than half a texel. */
  stale(scene: THREE.Scene, sun: THREE.Vector3, at: THREE.Vector3, half: number, texels: number): boolean {
    const least = half / texels;
    this.look(scene);
    const near = this.casters.filter(({ of, reach, middle }) => {
      if (!shown(of)) return false;
      of.updateWorldMatrix(true, false);
      // As the Sun sees it: something a long way before the square throws its shadow into it, too.
      P.copy(middle).applyMatrix4(of.matrixWorld).sub(at);
      const along = P.dot(sun);
      return Math.abs(along) < SUN_M + reach && P.addScaledVector(sun, -along).length() < 1.45 * half + reach;
    });
    const still = half === this.half && near.length === this.last.size && sun.distanceTo(this.sun) * half < least
      && near.every(({ of, reach, middle }) => {
        const was = this.last.get(of);
        return was !== undefined && moved(was, from(at, of), Math.min(half, middle.length() + reach)) < least;
      });
    if (still) return false;
    this.half = half;
    this.sun.copy(sun);
    this.last.clear();
    for (const { of } of near) this.last.set(of, from(at, of).clone());
    return true;
  }

  /** Something has changed its form. */
  forget(): void {
    this.children = -1;
    this.known = new WeakMap();
    this.last.clear();
  }

  private look(scene: THREE.Scene): void {
    // Things only come to the end of the list, and whoever goes leaves a shorter one.
    if (scene.children.length === this.children && scene.children.at(-1) === this.newest) return;
    this.children = scene.children.length;
    this.newest = scene.children.at(-1);
    this.casters = scene.children.flatMap((c) => {
      let all = this.known.get(c);
      if (!all) this.known.set(c, all = casters(c));
      return all;
    });
  }
}

const P = new THREE.Vector3();
const M = new THREE.Matrix4();
const N = new THREE.Matrix4();

/** Where something stands, seen from `at`. */
const from = (at: THREE.Vector3, o: THREE.Object3D): THREE.Matrix4 =>
  N.copy(o.matrixWorld).setPosition(P.setFromMatrixPosition(o.matrixWorld).sub(at));

const shown = (o: THREE.Object3D): boolean => o.visible && (o.parent === null || shown(o.parent));

/** What moves as one: the thing itself and everything in it that turns. */
function casters(root: THREE.Object3D): Caster[] {
  const all: Caster[] = [];
  const box = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  const back = root.matrixWorld.clone().invert();
  const visit = (o: THREE.Object3D) => {
    if (o !== root && o.userData.turns) {
      all.push(...casters(o));
      return;
    }
    if (o instanceof THREE.Mesh && o.castShadow) {
      const g = o.geometry as THREE.BufferGeometry;
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(g.boundingBox!.clone().applyMatrix4(M.multiplyMatrices(back, o.matrixWorld)));
    }
    o.children.forEach(visit);
  };
  visit(root);
  if (!box.isEmpty()) all.push({ of: root, reach: box.getSize(new THREE.Vector3()).length() / 2, middle: box.getCenter(new THREE.Vector3()) });
  return all;
}

/** How far the middle of a thing, or what is `half` beside it, has moved. */
function moved(was: THREE.Matrix4, is: THREE.Matrix4, half: number): number {
  M.copy(was).invert().premultiply(is);
  let most = 0;
  for (const at of [[0, 0, 0], [half, 0, 0], [0, half, 0], [0, 0, half]] as const) {
    const [x, y, z] = at;
    P.set(x, y, z).applyMatrix4(M);
    most = Math.max(most, Math.hypot(P.x - x, P.y - y, P.z - z));
  }
  return most;
}
