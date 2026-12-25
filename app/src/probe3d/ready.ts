// Things that show up suddenly: gas out of a hole, the pieces of a ship, a blast. What is drawn for the first time makes
// the graphics chip compile its shaders and take its corners, and until that is done the picture stands still, on a phone
// for seconds when a ship blows up (Jojo, 25.12.2026). So everything is drawn once before anybody needs it, too small to
// be seen. `tools/dev/hitch.mjs` finds what was forgotten.
import * as THREE from "three";

/** Things that are made ready in one picture. */
const AT_ONCE = 4;
const TINY = 1e-5;

export class Ready {
  private waiting: THREE.Object3D[] = [];
  private back: (() => void)[] = [];

  /** Whether everything that could be drawn has been. */
  done = true;

  /** Each of these will be drawn once. They have to be in the scene by the time it is their turn. */
  add(...things: THREE.Object3D[]): void {
    this.waiting.push(...things);
  }

  /** After everything has its place: some of them go into this picture. */
  begin(scene: THREE.Scene): void {
    const later: THREE.Object3D[] = [];
    let n = 0;
    for (const o of this.waiting) {
      const there = n < AT_ONCE ? shown(o.parent, scene) : false;
      if (there === undefined) continue;
      if (!there) {
        later.push(o);
        continue;
      }
      n++;
      this.show(o);
    }
    this.waiting = later;
    this.done = n === 0;
  }

  /** Before anything moves again: as they were. */
  end(): void {
    for (const f of this.back.splice(0).reverse()) f();
  }

  private show(root: THREE.Object3D): void {
    const { scale } = root;
    const was = scale.clone();
    scale.setScalar(TINY);
    this.back.push(() => scale.copy(was));
    root.traverse((o) => {
      const { visible, frustumCulled } = o;
      o.visible = true;
      o.frustumCulled = false;
      // None yet: one that has no size.
      const empty = o instanceof THREE.InstancedMesh && o.count === 0 ? o : undefined;
      if (empty) empty.count = 1;
      this.back.push(() => {
        o.visible = visible;
        o.frustumCulled = frustumCulled;
        if (empty) empty.count = 0;
      });
    });
  }
}

/** Whether what hangs on `o` can be seen; undefined when it is not in the scene at all. */
function shown(o: THREE.Object3D | null, scene: THREE.Scene): boolean | undefined {
  let all = true;
  for (; o && o !== scene; o = o.parent) all &&= o.visible;
  return o ? all : undefined;
}
