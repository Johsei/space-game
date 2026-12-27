// The bridges (AP-33): what the displays say has to be what the core says; from the player's place
// the way out of the windows is free, the displays can be read and the crew can be seen; and whoever
// works there can reach the keys. No picture is drawn.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import type * as THREE from "three/webgpu";

import { BRIDGE_RIM, markFor } from "../src/combat/hud";
import { initCore } from "../src/core";
import { type SortieOrbit, SortieStart, SortieStation } from "../src/core/sortie";
import { bridgeData, orbitPicture } from "../src/flight/bridge-data";
import type { Flight } from "../src/flight/flight";
import { SortieSession } from "../src/flight/sortie";
import { KEYS } from "../src/probe3d/people/places";
import { CORE } from "./core-file";

// Displays want a canvas to paint on; here nobody looks at it.
const pen: unknown = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : () => pen), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => pen, width: 1, height: 1 }) } });

let three: typeof THREE;
type Room = import("../src/probe3d/bridge/parts").Room;
const rooms: Record<string, Room> = {};
const DEG = 180 / Math.PI;

before(async () => {
  await initCore(CORE);
  three = await import("three/webgpu");
  const mats = Object.fromEntries(["panel", "pale", "black", "steel", "orange", "leather", "cyan", "amber", "green", "white", "red", "strip"]
    .map((n) => [n, new three.MeshStandardMaterial({ side: three.DoubleSide })])) as unknown as import("../src/probe3d/bridge/parts").Mats;
  rooms.Kestrel = (await import("../src/probe3d/bridge/kestrel")).kestrel(mats);
  rooms.Heron = (await import("../src/probe3d/bridge/heron")).heron(mats);
  rooms.Albatross = (await import("../src/probe3d/bridge/albatross")).albatross(mats);
  for (const r of Object.values(rooms)) {
    r.group.updateMatrixWorld(true);
    r.glass.updateMatrixWorld(true);
  }
});

const vec = (v: readonly [number, number, number]) => new three.Vector3(...v);
/** How far one sees from `from` towards `to` until something solid is in the way, m. */
function sight(room: Room, from: THREE.Vector3, to: THREE.Vector3): number {
  const ray = new three.Raycaster(from, to.clone().sub(from).normalize(), 0.01, 100);
  return ray.intersectObject(room.group, true)[0]?.distance ?? Infinity;
}
/** Direction and height of something as the captain sees it, degrees to the right and up. */
const seen = (from: THREE.Vector3, at: THREE.Vector3) => {
  const d = at.clone().sub(from);
  return { yaw: Math.atan2(d.x, -d.z) * DEG, pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) * DEG };
};
/** The captain's own display of this kind: the nearest one. */
const own = (r: Room, shows: string) => r.screens.filter((s) => s.shows === shows)
  .sort((a, b) => vec(a.at).distanceTo(vec(r.tall.eye)) - vec(b.at).distanceTo(vec(r.tall.eye)))[0];

describe("bridges: the rooms", () => {
  it("ahead there is nothing but glass", () => {
    for (const [name, r] of Object.entries(rooms)) {
      const eye = vec(r.tall.eye);
      let [free, all] = [0, 0];
      for (let yaw = -9; yaw <= 9; yaw += 3) {
        for (let pitch = -1; pitch <= 11; pitch += 1.5) {
          const way = new three.Vector3(Math.sin(yaw / DEG) * Math.cos(pitch / DEG), Math.sin(pitch / DEG), -Math.cos(yaw / DEG) * Math.cos(pitch / DEG));
          const open = sight(r, eye, eye.clone().add(way)) === Infinity;
          all++;
          if (open) free++;
          else assert.ok(Math.hypot(yaw, pitch) > 3, `${name}: something in the way at ${yaw}°, ${pitch}°`);
          assert.ok(new three.Raycaster(eye, way).intersectObject(r.glass).length > 0, `${name}: no window at ${yaw}°, ${pitch}°`);
        }
      }
      // Bars across the window are all that may be in the way, and none where the ship flies to.
      assert.ok(free / all > 0.75, `${name}: ${Math.round((100 * free) / all)} % free`);
    }
  });

  it("hologram and displays lie between the view ahead and the buttons, and nothing covers them", () => {
    for (const [name, r] of Object.entries(rooms)) {
      const eye = vec(r.tall.eye);
      const holo = seen(eye, r.holo.at);
      assert.ok(Math.abs(holo.yaw) < 1 && holo.pitch < -5 && holo.pitch > -11, `${name}: hologram at ${holo.pitch.toFixed(1)}°`);
      assert.ok(sight(r, eye, r.holo.at) > eye.distanceTo(r.holo.at), `${name}: something before the hologram`);
      const main = seen(eye, vec(own(r, "flight").at));
      assert.ok(Math.abs(main.yaw) < 1 && main.pitch < -21 && main.pitch > -29, `${name}: main display at ${main.pitch.toFixed(1)}°`);
      // In the narrow cockpit they stand further round.
      const [near, wide] = name === "Kestrel" ? [30, 40] : [19, 28];
      for (const [shows, side] of [["ship", -1], ["scope", 1]] as const) {
        const { yaw, pitch } = seen(eye, vec(own(r, shows).at));
        assert.ok(yaw * side > near && yaw * side < wide && pitch < -18 && pitch > -32, `${name}: ${shows} at ${yaw.toFixed(1)}°, ${pitch.toFixed(1)}°`);
      }
      for (const shows of ["flight", "ship", "scope", "lamps"]) {
        const s = own(r, shows);
        const middle = vec(s.at);
        const z = vec(s.to).sub(middle).normalize();
        const x = new three.Vector3(0, 1, 0).cross(z).normalize();
        const y = z.clone().cross(x);
        for (const [a, b] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
          const p = middle.clone().addScaledVector(x, a * s.w).addScaledVector(y, b * s.h);
          const far = eye.distanceTo(p);
          assert.ok(sight(r, eye, p) > far - 0.02, `${name}: something ${(far - sight(r, eye, p)).toFixed(2)} m before ${shows} at ${a}, ${b}`);
        }
      }
    }
  });

  it("the crew sits on the floor, sees its displays, reaches the keys, and the captain sees the helm", () => {
    assert.deepEqual(Object.values(rooms).map((r) => r.crew.length), [0, 4, 8]);
    for (const [name, r] of Object.entries(rooms)) {
      const captain = vec(r.tall.eye);
      // Nobody sits there twice.
      assert.equal(new Set(r.crew.map((p) => p.person)).size, r.crew.length, name);
      for (const post of r.crew) {
        const who = `${name}, ${post.person}`;
        const at = vec(post.at);
        const turn = new three.Quaternion().setFromAxisAngle(new three.Vector3(0, 1, 0), post.yaw + Math.PI);
        const world = (x: number, y: number, z: number) => new three.Vector3(x, y, z).applyQuaternion(turn).add(at);
        const floor = new three.Raycaster(at.clone().add(new three.Vector3(0.02, 0.2, 0.02)), new three.Vector3(0, -1, 0), 0, 1).intersectObject(r.group, true);
        assert.ok(floor.some((h) => Math.abs(h.point.y - at.y) < 0.03), `${who}: no floor`);
        const sex = post.person[0] as "f" | "m";
        const eyes = sex === "f" ? world(0, 1.27, 0.07) : world(0, 1.32, 0.18);
        assert.equal(post.displays.length, 2);
        for (const d of post.displays) {
          const far = eyes.distanceTo(vec(d));
          assert.ok(sight(r, eyes, vec(d)) > far - 0.04, `${who}: something before a display`);
        }
        for (const side of [1, -1]) {
          const [x, y, z] = KEYS[sex];
          // Fingertips 15 cm ahead of the wrist, 3 to 9 cm below it the key tops
          const over = world(side * x, y, z + 0.15);
          const drop = sight(r, over, over.clone().add(new three.Vector3(0, -1, 0)));
          assert.ok(drop > 0.03 && drop < 0.09, `${who}: keys ${(100 * drop).toFixed(1)} cm below the hand`);
        }
        if (post.duty === "helm") {
          const head = world(0, sex === "f" ? 1.3 : 1.35, sex === "f" ? -0.05 : 0.05);
          assert.ok(sight(r, captain, head) > captain.distanceTo(head), `${who} is hidden from the captain`);
        }
      }
    }
  });

  it("a phone can afford them", () => {
    for (const [name, r] of Object.entries(rooms)) {
      let [n, meshes] = [0, 0];
      r.group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g) return;
        meshes++;
        n += (g.index?.count ?? g.getAttribute("position").count) / 3;
      });
      assert.ok(n < 230_000 && meshes < 40, `${name}: ${n} triangles in ${meshes} parts`);
    }
  });
});

describe("bridges: the displays", () => {
  const real = () => new SortieSession(1, SortieStart.Approach);
  /** A flight with some things put somewhere else. */
  const flight = (change: (f: { now: Flight["now"]; around: Flight["around"]; [k: string]: unknown }) => void): Flight => {
    const s = real();
    const now = structuredClone(s.now);
    const f = {
      now, around: structuredClone(s.around), orders: { ...s.orders }, place: s.place, scene: s.scene, nameOf: () => "", armed: false, guns: true, stopping: false, seeks: true, picked: "carillon",
      get view() {
        return this.now.fight;
      },
    };
    f.now.traffic = [];
    f.now.ships = [];
    f.around = { ...f.around, traffic: [] };
    f.now.fight.position = { x: 0, y: 0, z: 0 };
    f.now.fight.attitude = { x: 0, y: 0, z: 0, w: 1 };
    f.now.goal = SortieStation.Carillon;
    // Far away unless the test says otherwise
    for (const st of [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore]) f.around.stations[st] = { x: 0, y: 0, z: -9e6 };
    change(f);
    return f as unknown as Flight;
  };
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

  it("say what the core says", () => {
    const s = real();
    const d = bridgeData(s, 40);
    assert.equal(d.ship, "Kestrel");
    assert.equal(d.hull, s.now.fight.hull);
    assert.equal(d.tank, s.now.fight.fuel);
    assert.equal(d.tubes, s.now.fight.tubesLeft);
    assert.equal(d.guns, undefined, "secured");
    s.armed = true;
    assert.equal(bridgeData(s, 40).guns!.on, true);
  });

  it("the scope turns with the ship", () => {
    // 8.4 km ahead: the 20 km step, drawn at √(8.4 / 20) of the way to the rim.
    const far = Math.sqrt(8.4 / 20);
    const ahead = bridgeData(flight((f) => (f.around.stations[SortieStation.Carillon] = { x: 8400, y: 0, z: 0 })), 40);
    assert.equal(ahead.range, "20 km");
    const goal = ahead.blips.find((b) => b.kind === "goal")!;
    near(goal.x, 0);
    near(goal.y, far);
    // The nose turned 90° to the left, about "up" through the ship: what was ahead is at the right.
    const turned = bridgeData(flight((f) => {
      f.around.stations[SortieStation.Carillon] = { x: 8400, y: 0, z: 0 };
      f.now.fight.attitude = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
    }), 40).blips.find((b) => b.kind === "goal")!;
    near(turned.x, far);
    near(turned.y, 0);
    // Above and to the left
    const up = bridgeData(flight((f) => {
      f.around.stations[SortieStation.Carillon] = { x: 8400, y: 0, z: 0 };
      f.around.stations[SortieStation.Highwatch] = { x: 0, y: 1800, z: -600 };
    }), 40).blips.find((b) => b.kind === "station")!;
    near(up.x, -Math.sqrt(Math.hypot(1800, 600) / 20_000));
    near(up.y, 0);
    assert.equal(up.above, true);
  });

  it("in a fight the scope shows the fight, not a goal thousands of kilometres away", () => {
    const d = bridgeData(flight((f) => {
      f.around.stations[SortieStation.Carillon] = { x: 4e6, y: 0, z: 0 };
      f.now.threatened = true;
      const missile = { id: 7, flag: true, position: { x: 900, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } };
      f.now.fight.missiles = [{ ...missile, timeToGoS: 6 }, { ...missile, id: 8, timeToGoS: 4.5 }, { ...missile, id: 9, flag: false, timeToGoS: 1 }] as unknown as typeof f.now.fight.missiles;
    }), 40);
    assert.equal(d.range, "20 km");
    assert.deepEqual(d.threat, { count: 2, inS: 4.5 }, "its own missile does not count");
    assert.equal(d.blips.filter((b) => b.kind === "missile").length, 2);
  });

  it("the way to the port: far off it sticks to the rim, near it is true to scale", () => {
    const at = (distanceM: number, rightM: number, upM: number, guided = true) => bridgeData(flight((f) => {
      f.now.guided = guided;
      f.now.threatened = false;
      f.now.approach = { ...f.now.approach, distanceM, rightM, upM };
    }), 40).dock;
    // 10 m before the port the gauge is ±3 m wide; 3 m right and 4 m up is 5 m off: on the rim, 3 : 4.
    const off = at(10, 3, 4)!;
    near(off.x, 0.6);
    near(off.y, 0.8);
    // 100 m before it ±20 m: 5 m to the left is a quarter.
    near(at(100, -5, 0)!.x, -0.25);
    assert.equal(at(100, 0, 0, false), undefined, "nobody has let it in");
  });

  it("the orbit is seen from above, the ship at the right, its way up", () => {
    const earth = 6.371e6;
    const r = earth + 4e5;
    // A tilted circle: the ship at -y, flying towards z
    const point = (a: number) => ({ x: 0, y: -r * Math.cos(a), z: r * Math.sin(a) });
    const orbit = { points: [0, Math.PI / 2, Math.PI].map(point), lowM: 4e5, highM: 4.1e5, periodS: 5554, burns: false } as unknown as SortieOrbit;
    const p = orbitPicture(orbit, point(0), { x: 0, y: 0, z: 7669 }, earth, "der Erde")!;
    const k = r / earth;
    [[k, 0], [0, k], [-k, 0]].forEach(([x, y], i) => {
      near(p.path[i][0], x);
      near(p.path[i][1], y);
    });
    assert.deepEqual(p.ship, [k, 0]);
    assert.equal(p.period, "93 min");
    assert.equal(p.low, "400 km");
  });

  it("arrows to things outside the picture stay above the displays", () => {
    for (let a = 0; a < 6.3; a += 0.3) {
      const m = markFor(3 * Math.cos(a), 3 * Math.sin(a), false, 400, 800, BRIDGE_RIM);
      assert.ok(!m.inside && m.y >= 0.13 * 800 && m.y <= 0.49 * 800 && m.x > 30 && m.x < 370, `${m.x}, ${m.y}`);
    }
    // What is in the picture does not care about the rim.
    assert.deepEqual(markFor(0.2, -0.4, false, 400, 800, BRIDGE_RIM), markFor(0.2, -0.4, false, 400, 800));
  });
});
