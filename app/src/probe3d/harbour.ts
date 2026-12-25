// What a port does for a ship that may dock (AP-42): claws around every port that close when
// something lies there, and lights that lead the way in. Where the ports are and how far the
// clamps have closed comes from the core.
import * as THREE from "three/webgpu";

import type { PortScene, SortieStation } from "@/core/sortie";

import type { Glows } from "./effects";
import { Kit } from "./kit";
import type { Mat, Materials } from "./models";

const CLAWS = 4;
/** The hinge from the axis of the port, m, and how far a claw swings out, rad. */
const HINGE = 3.7;
const SWING = 1.2;
/** The lights that lead in: the first gate, the way from one to the next, how many, m. */
const GATES = { first: 9, step: 8, n: 7 } as const;

export const GRANTED = new THREE.Color(0.25, 1, 0.5);
export const ASKED = new THREE.Color(1, 0.62, 0.15);

/** One claw, hinge at the origin: x away from the axis of the port, z out of it. */
function claw(m: Materials): THREE.Group {
  const k = new Kit<Mat>();
  k.box("orange", 0.8, 1.2, 1.5, [0, 0, -0.55], [0, 0, 0], 0.1);
  for (const s of [1, -1]) k.rod("steel", [0.1, 0.34 * s, 0.1], [-0.75, 0.26 * s, 2.15], 0.2, 8);
  k.rod("dark", [0.42, 0, 0.2], [-0.5, 0, 1.75], 0.09, 8);
  k.box("steel", 0.62, 0.9, 0.62, [-0.8, 0, 2.2], [0, 0.5, 0], 0.1);
  k.box("orange", 1.05, 0.6, 0.34, [-1.35, 0, 1.95], [0, -0.42, 0], 0.08);
  k.box("dark", 0.16, 0.8, 0.8, [-1.86, 0, 1.6], [0, 0, 0], 0.04);
  return k.build(m, false);
}

interface Quay {
  port: PortScene;
  at: THREE.Vector3;
  /** z out of the port. */
  turn: THREE.Quaternion;
  closed: number;
}

/** The ports of one station, in its own axes. */
export class Harbour {
  readonly group = Object.assign(new THREE.Group(), { userData: { apart: true } });
  private readonly quays: Quay[];
  private readonly parts: THREE.InstancedMesh[];

  constructor(m: Materials, ports: readonly PortScene[], readonly station: SortieStation) {
    this.quays = ports.filter((p) => p.station === station).map((port) => ({
      port, at: new THREE.Vector3(port.at.x, port.at.y, port.at.z), closed: -1,
      turn: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(port.out.x, port.out.y, port.out.z)),
    }));
    this.parts = claw(m).children.map((c) => {
      const mesh = new THREE.InstancedMesh((c as THREE.Mesh).geometry, (c as THREE.Mesh).material as THREE.Material, this.quays.length * CLAWS);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
  }

  /** `closed` of every port, 0 to 1. */
  update(closed: (at: THREE.Vector3, index: number) => number): void {
    let moved = false;
    this.quays.forEach((q, i) => {
      const now = closed(q.at, i);
      if (Math.abs(now - q.closed) < 1e-3) return;
      q.closed = now;
      moved = true;
      const whole = new THREE.Matrix4().compose(q.at, q.turn, new THREE.Vector3(1, 1, 1));
      const swung = new THREE.Matrix4().makeRotationY(SWING * (1 - THREE.MathUtils.smootherstep(now, 0, 0.7))).setPosition(HINGE, 0, 0);
      for (let c = 0; c < CLAWS; c++) {
        const at = whole.clone().multiply(new THREE.Matrix4().makeRotationZ((c + 0.5) * (2 * Math.PI) / CLAWS)).multiply(swung);
        for (const mesh of this.parts) mesh.setMatrixAt(i * CLAWS + c, at);
      }
    });
    if (moved) for (const mesh of this.parts) mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Lights at the port and, once it is open to the ship, a lane of gates that runs towards it. */
export function guide(glows: Glows, camera: THREE.Camera, at: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, distance: number, time: number,
  state: "asked" | "granted"): void {
  const side = up.clone().cross(out).normalize();
  const corner = (r: number, i: number, away: number) => {
    const a = (i + 0.5) * (Math.PI / 2);
    return at.clone().addScaledVector(out, away).addScaledVector(up, r * Math.sin(a)).addScaledVector(side, r * Math.cos(a));
  };
  const color = state === "asked" ? ASKED : GRANTED;
  const blink = state === "asked" ? 0.5 + 0.5 * Math.sin(time * 7) : 1;
  // From far behind the ship they are still points of light.
  const lamp = (p: THREE.Vector3, size: number, power: number) => glows.lamp(p, Math.max(size, 0.008 * p.distanceTo(camera.position)), color, power, camera);
  for (let i = 0; i < 4; i++) lamp(corner(4.9, i, 0.3), 1.5, 4 * blink);
  if (state === "asked") return;
  for (let g = 0; g < GATES.n; g++) {
    const away = GATES.first + g * GATES.step;
    // Behind the bow they would only be in the way.
    if (away > distance - 6) break;
    const phase = (g / GATES.n + time * 0.9) % 1;
    for (let i = 0; i < 4; i++) lamp(corner(3.9 + 0.055 * away, i, away), 1.2, 1.2 + 4 * Math.max(0, 1 - 3 * phase));
  }
}
