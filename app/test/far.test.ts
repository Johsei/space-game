import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three/webgpu";

import { Afar } from "../src/probe3d/far";
import type { Materials } from "../src/probe3d/models";

const camera = new THREE.PerspectiveCamera(45);
const visible = (o: THREE.Object3D) => {
  const all: THREE.Mesh[] = [];
  o.traverseVisible((x) => x instanceof THREE.Mesh && all.push(x));
  return all;
};

test("far away a model is one mesh, and what turns in it another", () => {
  const [hull, bay] = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })];
  const afar = new Afar({ hull, bay } as unknown as Materials);
  const box = (m: THREE.Material, x: number) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), m);
    o.position.x = x;
    return o;
  };
  const model = new THREE.Group().add(box(hull, 0), box(bay, 10));
  const ring = new THREE.Group().add(box(hull, 50), box(hull, 60));
  ring.userData.turns = true;
  const small = box(hull, 5);
  small.userData.fine = true;
  model.add(ring, small);
  // Distances count from the ball around the ship's body: 7.3 m in reach, 5 m off its middle.
  const show = (d: number) => {
    model.position.set(0, 0, -d - 7.3);
    afar.begin(camera);
    afar.show(model, 100);
    return visible(model);
  };
  // What it needs later is drawn once while the picture is still loading.
  assert.equal(show(10_000).length, 5);
  assert.equal(show(10_000).length, 5);
  // One form is put together in a picture, the ring's with the next.
  assert.equal(show(10_000).length, 3);
  const far = show(10_000);
  assert.equal(far.length, 2);
  const [body] = far.filter((m) => m.parent === model);
  // 24 corners of the hull, twice as many of the bay, which shows from inside as well
  assert.equal(body.geometry.getAttribute("position").count, 24 + 48);
  body.geometry.computeBoundingBox();
  assert.deepEqual(body.geometry.boundingBox!.min.toArray(), [-1, -1, -1]);
  assert.deepEqual(body.geometry.boundingBox!.max.toArray(), [11, 1, 1]);
  assert.equal(show(120).length, 4, "nearer: everything but the small part");
  assert.equal(show(50).length, 5);
  // Through a long lens it is near again.
  camera.fov = 2;
  assert.equal(show(1000).length, 5);
  afar.dispose();
});
