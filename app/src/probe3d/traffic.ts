// The civil traffic (AP-32): who flies where is the core's timetable (sim::civil), this draws the
// vessels with their lights and flames, and the small piers they use.
import * as THREE from "three/webgpu";

import type { PortScene, SortieVessel, VesselKind } from "@/core/sortie";
import type { Quaternion, Vector } from "@/core/pilot";

import type { Glows } from "./effects";
import type { Place } from "./fleet";
import type { Afar } from "./far";
import type { Materials } from "./models";
import { type Nozzle, Plumes } from "./plumes";
import type { Quality } from "./quality";
import type { Plated } from "./scars";
import { FLAME } from "./ships";
import { MODEL_TURN } from "./stage";
import { buildPier, buildVessel, VESSELS, vesselName } from "./vessels";

/** Vessels with real gas at once, and how near they have to be, m. */
const WITH_GAS = 2;
const GAS_NEAR = 1500;
const DETAIL_NEAR = 500;
/** Beyond this, m, a vessel is only its lights. */
const HULL_NEAR = 30_000;
const MOST_NOZZLES = 4;
const PORT = new THREE.Color(1, 0.16, 0.1);
const STARBOARD = new THREE.Color(0.16, 1, 0.36);
const WHITE = new THREE.Color(1, 0.96, 0.88);
const FIRE = new THREE.Color(0.7, 0.84, 1);
/** Hydrogen from a modest engine is not as bright as a warship's flame. */
const SOFT = { ...FLAME, power: 9, glowPower: 5 };

const BACK = new THREE.Vector3(0, -1, 0);
const nozzles = (kind: VesselKind): Nozzle[] => VESSELS[kind].engines.map((at) => ({ at: new THREE.Vector3(...at), blow: BACK }));

export class Traffic {
  private readonly vessels = new Map<string, THREE.Group>();
  private readonly hulls = new Map<VesselKind, THREE.Group>();
  private readonly flames = Array.from({ length: WITH_GAS }, () => ({ gas: new Plumes([], SOFT, MOST_NOZZLES), of: "" }));

  /** `made`: gets the first vessel of each kind while it is still far away, to have it drawn once unseen. */
  constructor(private readonly scene: THREE.Scene, private readonly materials: Materials, private readonly afar: Afar, private readonly quality: Quality,
    private readonly made: (o: THREE.Object3D, kind: VesselKind) => void) {
    for (const f of this.flames) scene.add(f.gas.mesh);
  }

  /** Gas that the Sun lights up. */
  get gases(): Plumes[] {
    return this.flames.map((f) => f.gas);
  }

  private model({ kind, name }: SortieVessel): THREE.Group {
    let g = this.vessels.get(name);
    if (g) return g;
    let hull = this.hulls.get(kind);
    if (!hull) {
      this.hulls.set(kind, hull = buildVessel(this.materials, kind));
      this.afar.prepare(hull);
      hull.visible = false;
      this.scene.add(hull);
      this.made(hull, kind);
    }
    g = hull.clone();
    g.add(vesselName(kind, name));
    this.vessels.set(name, g);
    this.scene.add(g);
    return g;
  }

  /** The model of a vessel in the picture. */
  plated(v: SortieVessel): Plated | undefined {
    const body = this.vessels.get(v.name);
    return body && { key: `vessel ${v.kind}`, body };
  }

  /** `at` gives the place of vessel `i` from the own ship. */
  draw(all: readonly SortieVessel[], at: readonly Vector[], place: Place, glows: Glows, camera: THREE.Camera, time: number, dt: number): void {
    const here = new Set(all.map((v) => v.name));
    for (const [name, g] of this.vessels) if (!here.has(name)) g.visible = false;
    const burning: { v: SortieVessel; g: THREE.Group; d: number }[] = [];
    all.forEach((v, i) => {
      const p = new THREE.Vector3(at[i].x, at[i].y, at[i].z);
      const d = p.distanceTo(camera.position);
      const g = this.model(v);
      g.visible = d < HULL_NEAR;
      place(g, p);
      g.quaternion.copy(turnOf(v.attitude)).multiply(MODEL_TURN);
      this.afar.show(g, DETAIL_NEAR * this.quality.detail);
      const look = VESSELS[v.kind];
      // Red to port, green to starboard, a white flash behind: whoever sees them knows which way
      // the vessel points.
      const spot = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(g.quaternion).add(p);
      const small = Math.max(0.12 * look.beam + 0.8, d * 0.0021);
      glows.lamp(spot(0, 0, -look.beam), small, PORT, 3.2, camera);
      glows.lamp(spot(0, 0, look.beam), small, STARBOARD, 2.6, camera);
      if ((time * 0.8 + i * 0.29) % 1 < 0.1) glows.lamp(spot(0, -look.long / 2, 0), small * 2.2, WHITE, 7, camera);
      if (v.engineMPerS2 > 0) {
        for (const e of look.engines) {
          glows.dot(spot(e[0], e[1] - 0.6, e[2]), Math.max(15 * look.flame, d * 0.0055), FIRE, 7 / look.engines.length ** 0.5, camera);
        }
        if (d < GAS_NEAR) burning.push({ v, g, d });
      }
    });
    this.blow(burning.sort((a, b) => a.d - b.d).slice(0, WITH_GAS), dt);
  }

  private blow(all: readonly { v: SortieVessel; g: THREE.Group }[], dt: number): void {
    for (const { v } of all) {
      if (this.flames.some((f) => f.of === v.name)) continue;
      const free = this.flames.find((f) => !all.some((x) => x.v.name === f.of));
      if (!free) continue;
      free.of = v.name;
      free.gas.place(nozzles(v.kind), VESSELS[v.kind].flame);
    }
    for (const { gas, of } of this.flames) {
      const g = this.vessels.get(of);
      if (!g) continue;
      gas.mesh.position.copy(g.position);
      gas.mesh.quaternion.copy(g.quaternion);
      const on = all.some((x) => x.v.name === of);
      gas.update(() => (on ? 1 : 0), dt);
    }
  }
}

const turnOf = (a: Quaternion) => new THREE.Quaternion(a.x, a.y, a.z, a.w);

/** How far their piers stand off the walls, m, by how far their tips are from the axis. */
const REACH = [[60, 48], [40, 13], [0, 13]] as const;

/** All small piers of a station, in the station's frame. */
export function buildPiers(m: Materials, piers: readonly PortScene[]): THREE.Group {
  const group = new THREE.Group();
  const models = new Map<number, THREE.Group>();
  for (const { at, out } of piers) {
    const axis = new THREE.Vector3(out.x, out.y, out.z);
    const long = REACH.find(([r]) => axis.dot(new THREE.Vector3(at.x, at.y, at.z)) > r)![1];
    let model = models.get(long);
    if (!model) models.set(long, model = buildPier(m, long));
    const g = model.clone();
    g.position.set(at.x, at.y, at.z);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    group.add(g);
  }
  return group;
}
