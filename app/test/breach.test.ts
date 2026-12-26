import assert from "node:assert/strict";
import { it } from "node:test";
import * as THREE from "three/webgpu";

import { punch } from "../src/probe3d/breach";

/** Area of all triangles. */
function measure(g: THREE.BufferGeometry): number {
  const p = g.getAttribute("position");
  const [a, b, c] = [0, 0, 0].map(() => new THREE.Vector3());
  let area = 0;
  for (let i = 0; i < g.index!.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, g.index!.getX(i + k)));
    area += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
  }
  return area;
}

it("a hole in a wall is round and leaves the rest as it was", () => {
  // Two triangles, 6 by 4 m, and a round hole of 1 m radius away from the middle
  const wall = new THREE.PlaneGeometry(6, 4);
  const into = new THREE.Matrix4().makeTranslation(-0.7, 0.4, 0);
  const cut = punch(wall, into, 1, -0.5, 0.5)!;
  assert.ok(Math.abs(measure(cut) - (24 - Math.PI)) < 0.03, `${measure(cut)}`);
  const p = cut.getAttribute("position");
  for (const i of cut.index!.array) assert.ok(Math.hypot(p.getX(i) - 0.7, p.getY(i) + 0.4) > 0.98);
  // The picture on the wall does not slip.
  const uv = cut.getAttribute("uv");
  for (const i of cut.index!.array) assert.ok(Math.abs(uv.getX(i) - (p.getX(i) / 6 + 0.5)) < 1e-6);
});

it("a wall that is not in the way stays whole", () => {
  assert.equal(punch(new THREE.PlaneGeometry(6, 4), new THREE.Matrix4().makeTranslation(0, 0, 3), 1, -0.5, 0.5), undefined);
});
