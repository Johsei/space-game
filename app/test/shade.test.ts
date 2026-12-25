import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";

import { Shade } from "../src/probe3d/shade";

const box = () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(20, 60, 20), new THREE.MeshBasicMaterial());
  m.castShadow = true;
  return new THREE.Group().add(m);
};

test("the shadow map is drawn anew only when something in it moves by more than half a texel", () => {
  const [scene, ship, other, shade] = [new THREE.Scene(), box(), box(), new Shade()];
  const [sun, at] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3()];
  const stale = () => shade.stale(scene, sun, at, 100, 1000); // a texel is 20 cm
  scene.add(ship, other);
  other.position.x = 5000;
  assert.equal(stale(), true, "the first one");
  assert.equal(stale(), false, "nothing has moved");
  other.position.x = 4000;
  assert.equal(stale(), false, "too far away to throw a shadow here");
  ship.rotation.z = 0.0015; // 5 cm at the bow
  assert.equal(stale(), false);
  ship.rotation.z = 0.0045; // 15 cm: slow turns add up
  assert.equal(stale(), true);
  assert.equal(stale(), false);
  other.position.x = 80;
  assert.equal(stale(), true, "somebody comes");
  other.visible = false;
  assert.equal(stale(), true, "and goes");
  sun.set(1, 0.01, 0).normalize();
  assert.equal(stale(), true, "the Sun wanders on");
  scene.add(box());
  assert.equal(stale(), true, "a new one");
  // The ship is where the world begins: a station passes with everything on it, and its shadows stay.
  for (const { position } of scene.children) position.add(new THREE.Vector3(900, 30, 7));
  at.set(900, 30, 7);
  assert.equal(stale(), false, "all of it has moved together");
});

test("what turns within a station counts as well", () => {
  const [scene, station, ring, shade] = [new THREE.Scene(), box(), box(), new Shade()];
  ring.userData.turns = true;
  station.add(ring);
  scene.add(station);
  const stale = () => shade.stale(scene, new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 100, 1000);
  assert.equal(stale(), true);
  assert.equal(stale(), false);
  ring.rotation.y = 0.01;
  assert.equal(stale(), true);
});
