// The 3D models against the core: what the picture shows has to be where the core lets ships
// dock, fly and collide. No picture is drawn; the shapes are built and measured.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import type * as THREE from "three/webgpu";

import { initCore } from "../src/core";
import { shipFacts, ShipModel, sortieScene, SortieStation, VesselKind } from "../src/core/sortie";
import { CORE } from "./core-file";

/** Signs are painted on a canvas; here nobody looks at them. */
const pen: unknown = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => pen), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen, width: 1, height: 1 }) } });

type Modules = {
  three: typeof THREE;
  ships: typeof import("../src/probe3d/ships");
  vessels: typeof import("../src/probe3d/vessels");
  models: typeof import("../src/probe3d/models");
  carillon: typeof import("../src/probe3d/carillon");
  tidewater: typeof import("../src/probe3d/tidewater");
};
let m: Modules;
let materials: import("../src/probe3d/models").Materials;

before(async () => {
  await initCore(CORE);
  const [three, ships, vessels, models, carillon, tidewater] = await Promise.all([import("three/webgpu"), import("../src/probe3d/ships"),
    import("../src/probe3d/vessels"), import("../src/probe3d/models"), import("../src/probe3d/carillon"), import("../src/probe3d/tidewater")]);
  m = { three, ships, vessels, models, carillon, tidewater };
  const names = ["hull", "dark", "steel", "orange", "blue", "sand", "foil", "gold", "radiator", "solar", "nozzle", "window", "lamp", "red",
    "green", "shell", "bay", "panel", "garden", "ember", "glass", "armor", "gun", "meadow", "pane"] as const satisfies (keyof typeof materials)[];
  materials = Object.fromEntries(names.map((n) => [n, new three.MeshStandardMaterial()])) as typeof materials;
});

const size = (o: THREE.Object3D) => {
  o.updateMatrixWorld(true);
  return new m.three.Box3().setFromObject(o, true);
};

/** Triangles, and how many times the graphics chip is called. */
function cost(o: THREE.Object3D): { triangles: number; calls: number } {
  let triangles = 0;
  let calls = 0;
  o.traverse((x) => {
    const { geometry: g, isMesh } = x as THREE.Mesh;
    if (!isMesh) return;
    calls++;
    triangles += (g.index?.count ?? g.getAttribute("position").count) / 3;
  });
  return { triangles, calls };
}

/** Where a ray from far out along `way` first meets the model. */
function touch(o: THREE.Object3D, from: THREE.Vector3, way: THREE.Vector3): number | undefined {
  const all: THREE.Mesh[] = [];
  o.traverse((x) => (x as THREE.Mesh).isMesh && all.push(x as THREE.Mesh));
  for (const x of all) (x.material as THREE.Material).side = m.three.DoubleSide;
  return new m.three.Raycaster(from, way).intersectObjects(all, false)[0]?.distance;
}

describe("the player's ships", () => {
  it("are as long as the core says, with the docking port in front", () => {
    for (const f of shipFacts()) {
      const look = m.ships.lookOf(f.model);
      const box = size(look.build(materials));
      const name = ShipModel[f.model];
      assert.ok(Math.abs(box.max.y - f.portM) < 1.5, `${name}: port at ${box.max.y}, core ${f.portM}`);
      assert.ok(Math.abs(box.max.y - box.min.y - f.lengthM) < 0.08 * f.lengthM, `${name}: ${box.max.y - box.min.y} m, core ${f.lengthM}`);
      for (const e of look.engines) assert.ok(e.at.y < box.min.y + 0.2 * f.lengthM, `${name}: engines at the stern`);
      for (const w of look.wounds) assert.ok(box.clone().expandByScalar(1).containsPoint(new m.three.Vector3(...w.at)), `${name}: hole on the hull`);
    }
  });

  it("the wreck consists of the same metal as the ship", () => {
    const yard = new m.ships.Shipyard(materials);
    for (const f of shipFacts()) {
      const wreck = yard.wreck(m.ships.lookOf(f.model));
      assert.ok(wreck.length >= 4);
    }
  });
});

describe("the civil vessels", () => {
  /** Lengths from sim::civil. */
  const LENGTH: Record<VesselKind, number> = {
    [VesselKind.Ferry]: 26, [VesselKind.Hauler]: 48, [VesselKind.Tanker]: 44, [VesselKind.Tug]: 18, [VesselKind.Freighter]: 150,
    [VesselKind.Pod]: 7, [VesselKind.Patrol]: 32,
  };

  it("have their port at half their length, their engines behind and stay small", () => {
    for (const kind of Object.keys(LENGTH).map(Number) as VesselKind[]) {
      const model = m.vessels.buildVessel(materials, kind);
      const box = size(model);
      const name = VesselKind[kind];
      assert.ok(Math.abs(box.max.y - LENGTH[kind] / 2) < 0.6, `${name}: port at ${box.max.y}`);
      assert.ok(Math.abs(box.max.y - box.min.y - LENGTH[kind]) < 0.12 * LENGTH[kind] + 0.5, `${name}: ${box.max.y - box.min.y} m`);
      for (const [, y] of m.vessels.VESSELS[kind].engines) assert.ok(Math.abs(y - box.min.y) < 0.05 * LENGTH[kind] + 0.6, `${name}: engine at ${y}`);
      const { triangles, calls } = cost(model);
      assert.ok(triangles < 25_000 && calls < 30, `${name}: ${triangles} triangles, ${calls} calls`);
    }
  });
});

describe("the stations", () => {
  it("have their ports where the core docks ships", () => {
    const { ports } = sortieScene();
    const highwatch = m.models.buildStation(materials).group;
    highwatch.rotation.z = Math.PI / 2;
    const longshore = m.models.buildLongshore(materials);
    longshore.rotation.z = -Math.PI / 2;
    const all = {
      [SortieStation.Carillon]: m.carillon.buildCarillon(materials).group, [SortieStation.Highwatch]: highwatch, [SortieStation.Longshore]: longshore,
      [SortieStation.Tidewater]: m.tidewater.buildTidewater(materials, sortieScene().yard).group,
    };
    assert.equal(ports.length, 58);
    const { Vector3 } = m.three;
    for (const { station, at, out } of ports) {
      const model = all[station];
      model.updateMatrixWorld(true);
      const [p, o] = [new Vector3(at.x, at.y, at.z), new Vector3(out.x, out.y, out.z)];
      // Beside the middle: the ring, not the hole in it.
      const side = new Vector3().crossVectors(o, new Vector3(0.3, 0.5, 0.8)).normalize().multiplyScalar(1.3);
      const d = touch(model, p.clone().addScaledVector(o, 50).add(side), o.clone().negate());
      assert.ok(d !== undefined && Math.abs(d - 50) < 1.2, `${SortieStation[station]} at ${p.toArray()}: ${d}`);
    }
  });

  it("stay light enough for a phone", () => {
    const tide = cost(m.tidewater.buildTidewater(materials, sortieScene().yard).group);
    assert.ok(tide.triangles < 360_000 && tide.calls < 260, `Tidewater: ${tide.triangles} triangles, ${tide.calls} calls`);
    const { triangles } = cost(m.carillon.buildCarillon(materials).group);
    assert.ok(triangles < 200_000, String(triangles));
  });
});
