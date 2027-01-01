// The picture of the one flight near the Earth (AP-20, AP-21, AP-32): the fight's picture plus the
// stations with their traffic, the Earth at its true place below, and hot air when the ship is too low.
// Everything is drawn relative to the ship. Positions come from the core.
import * as THREE from "three/webgpu";

import { BRIDGE_RIM, type HudData, type HudMark, type Tag } from "@/combat/hud";
import { type CombatView, Danger, type Passing, type WearView } from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";
import { ShipModel, HunterMood, PersonDoing, type PlanBreach, shipPlan, SortieBody, SortieClearance, type SortieOrbit, SortiePhase, SortieStation } from "@/core/sortie";
import { boatName, callSign, passingStation, stationKey, STATIONS_AT } from "@/flight/contacts";
import type { Flight, Surroundings } from "@/flight/flight";
import { Roll, type Rolled } from "@/flight/roll";
import { BOARDERS, type SignShape } from "@/flight/signs";
import { hunted, MOOD_COLOR, MOOD_NAME } from "@/flight/stealth";
import { isStill, metres, nearing, pace, STATION_NAME, VESSEL_KIND } from "@/flight/words";
import { type BridgeData, bridgeData, orbitPicture } from "@/flight/bridge-data";

import { EARTH_R, type Sky } from "./backdrop";
import { buildCabin } from "./boarders";
import { buildCut, Sparks } from "./breach";
import { Bridge, ROOM_TURN } from "./bridge/bridge";
import { buildCarillon, type Carillon, CARILLON_LEVELS } from "./carillon";
import { type Body, CombatRenderer, type CombatOptions } from "./combat";
import type { Flying } from "./missiles";
import { HULL } from "./far";
import { Fleet, FOE, FRIEND } from "./fleet";
import { guide, Harbour } from "./harbour";
import { AimMarks } from "./inside/aim";
import { HOLE } from "./inside/skirmish";
import { TO_LADDER } from "./inside/walkers";
import { type Look, STRAIGHT, watchFingers } from "./look";
import { buildLongshore, buildStation, HIGHWATCH_DRUMS, RING_M, type Station } from "./models";
import { qualityOf } from "./quality";
import type { Scope, ScopeSpot } from "./scope";
import { lookOf, type ShipLook } from "./ships";
import { type Inset, type Light, type LightKey, LIGHTS, sunHeight, View } from "./stage";
import type { Plated } from "./scars";
import { buildTidewater, type Tidewater } from "./tidewater";
import { buildPiers, Traffic } from "./traffic";
import { Worn } from "./worn";

/** Share of the side engines' gas one sees from the bridge. */
const JETS_FROM_INSIDE = 0.22;
/** One room of the ship one is flying to is built every so many seconds. */
const EXPECT_S = 0.2;
/** So long after the first picture the bridge is prepared, s. */
const REHEARSE_S = 1.2;

/** Nearer than this to the port the camera at the bow shows the station as well as it can, m. */
const CLOSE_UP = 160;

/** Room for the numbers under the picture of the bow camera, px. */
const BOW_NOTES = 38;

export type CameraKey = "chase" | "bridge" | "nose";

export interface SortieOptions extends CombatOptions {
  session: Flight;
  /** The player has moved the camera, or it is back. */
  onLook: (moved: boolean) => void;
  /** The hologram on the bridge was tapped, or a finger rests on it. */
  onScope: (long: boolean) => void;
}

/** How near to an arrow a tap has to be, px. */
const ARROW = 32;

/** Hunters on the hologram, by what they are up to. */
const MOOD_LIGHT: Record<HunterMood, THREE.Color> = {
  [HunterMood.Calm]: new THREE.Color(MOOD_COLOR[HunterMood.Calm]), [HunterMood.Curious]: new THREE.Color(MOOD_COLOR[HunterMood.Curious]),
  [HunterMood.Hunting]: new THREE.Color(MOOD_COLOR[HunterMood.Hunting]),
};
const BOARD = new THREE.Color(BOARDERS);
const CUT = new THREE.Color("#ffd9a0");
const FLARE = new THREE.Color("#ff8a3a");
/** To climb through the hole one has burnt takes the eyes so long, s. */
const ENTER_S = 1.25;
const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
const X = new THREE.Vector3(1, 0, 0);
/** From what looks along x to what looks back along z. */
const BACKWARDS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
const turnOf = (q: Quaternion) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
const Y = new THREE.Vector3(0, 1, 0);
const { Carillon: MAIN, Highwatch: WATCH, Longshore: SHORE, Tidewater: TIDE } = SortieStation;
/** Beyond this, m, a station is a dot of light. */
const SEEN: Record<SortieStation, number> = { [MAIN]: 60_000, [WATCH]: 60_000, [SHORE]: 60_000, [TIDE]: 400_000 };
/** From here on, m, the small parts of a station are left out. */
const DETAIL: Record<SortieStation, number> = { [MAIN]: 3200, [WATCH]: 1800, [SHORE]: 1000, [TIDE]: 5200 };
/** With the weapons unlocked, civil vessels as near as this can be tapped, m. */
const AIMED = 12_000;
/** Names of civil vessels are shown from the one distance to the other, m, and how many. */
const NAMED: readonly [number, number, number] = [70, 1800, 3];
/** So long the camera takes to get back behind the ship, s. */
const GIVE_BACK_S = 0.7;
/** How far a station reaches around its middle, m; for where its name goes. */
const STATION_M: Record<SortieStation, number> = { [MAIN]: 660, [WATCH]: 200, [SHORE]: 60, [TIDE]: 2420 };
/** How near its middle has to be for its ports and walls to matter, m. */
const CLOSE: Record<SortieStation, number> = { [MAIN]: 1500, [WATCH]: 1500, [SHORE]: 1500, [TIDE]: 3200 };
/** Parts of Tidewater's axis have shadows at a time, m: half as long as such a part. */
const TIDE_PART = 480;
/** What the camera must not get into at Carillon: drums about the axis, from, to and radius in m.
 *  Only for the picture; contacts are the core's (sim::station, `solids`). */
const CARILLON_DRUMS: readonly (readonly [number, number, number])[] = [
  [-667, -633, 98], [-633, -576, 86], [-576, -498, 60], [-498, 420, 21], [420, 502, 64], [502, 548, 80], [548, 668, 60],
];
const PLASMA = new THREE.Color(1, 0.42, 0.2);
const WHITE_HOT = new THREE.Color(1, 0.8, 0.62);
const BEACON = new THREE.Color(1, 0.92, 0.75);
const GOAL = new THREE.Color("#ffd76a");
const ARC = new THREE.Color(0.55, 0.78, 1);
const ALL = [MAIN, WATCH, SHORE, TIDE] as const;
const LINE = new THREE.Color("#7fc8ff");
const CIVIL = new THREE.Color("#b9c6d8");
const LOST = [SortiePhase.BurntUp, SortiePhase.Ground, SortiePhase.Crash, SortiePhase.Shot, SortiePhase.CrewLost, SortiePhase.Taken];

/** Sunlight by the height of the Sun over the rim, degrees: what to mix of night, dawn and day. */
export function mixLight(height: number): Light {
  const [a, b, t] = height < 1.3
    ? [LIGHTS.night, LIGHTS.dawn, THREE.MathUtils.smoothstep(height, -12, 1.3)]
    : [LIGHTS.dawn, LIGHTS.day, THREE.MathUtils.smoothstep(height, 1.3, 22)];
  const mix = (k: "stars" | "exposure" | "earthPower" | "windows" | "lamps") => a[k] + (b[k] - a[k]) * t;
  return {
    sun: a.sun, below: a.below, earth: `#${new THREE.Color(a.earth).lerp(new THREE.Color(b.earth), t).getHexString()}`,
    stars: mix("stars"), exposure: mix("exposure"), earthPower: mix("earthPower"), windows: mix("windows"), lamps: mix("lamps"),
  };
}

/** The same at the Moon: no air, so there is day or night and nothing between them, and its grey ground far below gives
 *  only a little light. */
export function moonLight(height: number): Light {
  const day = THREE.MathUtils.smoothstep(height, -0.3, 0.4);
  const [a, b] = [LIGHTS.night, LIGHTS.day];
  const mix = (k: "stars" | "exposure" | "windows" | "lamps", most = 1) => a[k] + (b[k] - a[k]) * day * most;
  return { sun: a.sun, below: a.below, earth: "#b8b2a8", stars: mix("stars"), exposure: mix("exposure"), earthPower: 0.07 + 0.13 * day, windows: mix("windows", 0.75), lamps: mix("lamps") };
}

const SHOW_FOV = 42;

/** What a card hides at the right and at the bottom, px. */
export interface Cover {
  right: number;
  bottom: number;
}

export class SortieRenderer extends CombatRenderer {
  private fleet!: Fleet;
  private traffic!: Traffic;
  /** Scars of stations and civil vessels. */
  private worn!: Worn;
  private station?: Station;
  private carillon?: Carillon;
  private tidewater?: Tidewater;
  /** The stations in the station frame's axes. */
  private readonly near = { [MAIN]: new THREE.Group(), [WATCH]: new THREE.Group(), [SHORE]: new THREE.Group(), [TIDE]: new THREE.Group() };
  private readonly harbours: Harbour[] = [];
  private bow?: Inset;
  private cam: CameraKey = "chase";
  /** The room of the player's ship; built when somebody first goes there. */
  private bridge?: Bridge;
  /** What can be tapped in the picture, by its name on the map. */
  private contacts: { key: string; mark: HudMark }[] = [];
  private aboard = false;
  private prepared = false;
  private expectAt = 0;
  /** What is still to be built of the ships that may come. */
  private readonly classes = [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross].map(lookOf).flatMap((look) => [
    () => this.soon.add(...this.fleet.prepare(look)),
    () => this.expect(look),
  ]);
  /** The orbit on its displays, and when it was last worked out. */
  private route?: { at: number; path: SortieOrbit; picture: BridgeData["orbit"] };
  /** Beside this the docked or lost ship is shown; the last one while the picture moves back. */
  private cover: Cover = { right: 0, bottom: 0 };
  private covered = false;
  /** Share by which the picture has moved out from under the card. */
  private shifted = 0;
  /** How far the camera is at that: 0 = behind the ship as in flight. */
  private aside = 0;
  private gaze: Look = { ...STRAIGHT };
  /** See `unseen`. */
  private unseenHull?: THREE.Object3D;
  /** From outside the camera keeps its direction while the ship turns under it. */
  private free = false;
  /** Where ahead and up were when it was let go, and how far it still holds to that, 1 to 0. */
  private rig?: { dir: THREE.Vector3; up: THREE.Vector3; share: number };
  /** Where the player looks on foot, and whether they are. */
  private stroll: Look = { ...STRAIGHT };
  private strolling = false;
  private readonly aim = new AimMarks();
  /** Of the pod in which the player rides. */
  private cabin!: THREE.Group;
  /** The cut in the hull right before it, or in the nearest one that somebody burns through, and what sprays off. */
  private readonly cut = buildCut();
  private readonly molten = new Sparks();
  private readonly shipTurn = new THREE.Quaternion();
  /** The hole through which the player comes on board, and when it was open. */
  private hole?: { boat: number; ship: number; at: number };
  /** Since when the pod in which the player is holds on to a hull, s of the picture's clock. */
  private latched?: number;
  private readonly breaches = new Map<ShipModel, readonly PlanBreach[]>();
  private inked = 0;
  private rode = false;
  /** The map covers the picture; the flight goes on under it. */
  private covering = false;
  private readonly litUp = new THREE.Vector3();
  private litHeight = 0;
  private litPower = 0;
  private litAt = -99;
  private readonly litSun = new THREE.Vector3();
  /** Of the session: how often the ship was suddenly somewhere else. */
  private jumps = 0;
  /** When the ship was lost, s of the picture's clock. */
  private lostAt = 0;

  constructor(host: HTMLElement, protected override readonly opt: SortieOptions) {
    super(host, opt);
    this.sighted = false;
    watchFingers(this.gl.domElement, () => (this.strolling ? this.stroll : this.gaze), () => (this.strolling ? [1, 1] : [0.5, 6]), () => !this.strolling && this.opt.onLook(true), (x, y) => this.tap(x, y), (x, y) => {
      if (this.onScope(x, y)) this.opt.onScope(true);
    }, {
      catches: () => this.strolling && this.opt.session.now.foot.armed,
      press: (button, down) => this.opt.session.grip(button === 2 ? "aim" : "fire", down),
      pace: () => (this.strolling ? this.steady() : 1),
    });
  }

  protected override firstLook(): ShipLook {
    return lookOf(this.opt.session.now.model);
  }

  protected override build(): void {
    const m = this.materials;
    this.raise();
    // The first lamp is the floodlight at the port ahead, the second the headlight.
    this.addLamp(new THREE.Vector3(), new THREE.Vector3());
    this.addLamp(new THREE.Vector3(), new THREE.Vector3());
    super.build();
    this.cabin = buildCabin(m);
    this.cabin.visible = false;
    this.scene.add(this.cabin, this.cut, this.molten.mesh);
    this.soon.add(this.cabin, this.cut, this.molten.mesh);
    this.fleet = new Fleet(this.scene, this.yard, this.afar, this.scarring, this.look, qualityOf(this.opt.quality));
    this.worn = new Worn(this.scarring);
    this.traffic = new Traffic(this.scene, m, this.afar, qualityOf(this.opt.quality), (o, kind) => {
      this.soon.add(o);
      this.classes.push(() => this.soon.add(...this.hidden(this.scarring.prepare({ key: `vessel ${kind}`, body: o }))));
    });
    this.gases.push(...this.fleet.gases, ...this.traffic.gases);
    this.soon.add(...this.fleet.gas, ...this.traffic.gases.map((g) => g.mesh));
    this.lit(this.opt.light);
  }

  /** What the ship flies round, and so the stations one may see. */
  private get stations(): readonly SortieStation[] {
    return STATIONS_AT[this.opt.session.now.body];
  }

  /** Builds the stations at this body, once each: those of the other one nobody needs. */
  private raise(): void {
    const { place } = this.opt.session;
    for (const s of this.stations) {
      if (this.near[s].children.length > 0) continue;
      const harbour = new Harbour(this.materials, place.ports, s);
      this.harbours.push(harbour);
      this.near[s].add(this.stationModel(s), harbour.group, buildPiers(this.materials, place.piers.filter((p) => p.station === s)));
      this.scene.add(this.near[s]);
      this.afar.cast(this.near[s]);
      for (let part = 0, on = this.partOf(s, part); on; on = this.partOf(s, ++part)) {
        const plated = on;
        this.classes.push(() => this.soon.add(...this.hidden(this.scarring.prepare(plated))));
      }
    }
  }

  /** Into the picture, but not to be seen yet. */
  private hidden(all: THREE.Object3D[]): THREE.Object3D[] {
    for (const o of all) o.visible = false;
    if (all.length > 0) this.scene.add(...all);
    return all;
  }

  private stationModel(s: SortieStation): THREE.Group {
    const m = this.materials;
    if (s === MAIN) return (this.carillon = buildCarillon(m)).group;
    if (s === TIDE) return (this.tidewater = buildTidewater(m, this.opt.session.place.yard)).group;
    if (s === WATCH) {
      this.station = buildStation(m);
      this.station.group.rotation.z = Math.PI / 2; // port along -x
      return this.station.group;
    }
    const longshore = buildLongshore(m);
    longshore.rotation.z = -Math.PI / 2; // port along +x
    return longshore;
  }

  /** The light of the start is there. Under a real sky it is the wrong one and gives way at once. */
  private lit(light: LightKey): void {
    this.litUp.copy(this.sky.up);
    this.litSun.copy(LIGHTS[light].sun).normalize();
    this.litHeight = 400;
    this.litPower = LIGHTS[light].earthPower;
    this.litAt = this.opt.session.sky ? -99 : this.time;
    this.jumps = this.opt.session.jumps;
  }

  /** Another flight in the same scene. */
  setSession(session: Flight, light: LightKey): void {
    this.opt.session = session;
    this.opt.light = light;
    this.clearSparks();
    if (!this.started) return;
    this.sky.up.set(0, 1, 0);
    this.sky.height = 400;
    this.setLight(light);
    this.placed = false;
    this.lit(light);
  }

  setCamera(key: CameraKey): void {
    if (this.started && key !== this.cam) this.turnTo(`view-${key}`);
    this.cam = key;
    this.resetLook();
  }

  /** On foot: looks that way in the room, as if a finger had turned the head, rad. */
  face(yawRad: number): void {
    this.stroll = { yaw: yawRad - this.opt.session.now.foot.turnedRad, pitch: 0, zoom: 1 };
  }

  /** On foot: turns the head as a finger does that has moved so far over the picture, px. */
  turnHead(dx: number, dy: number): void {
    const k = 0.006 * this.steady();
    this.stroll.yaw -= dx * k;
    this.stroll.pitch -= dy * k;
    this.levelHead();
  }

  /** Nobody on their feet looks right up or down; afloat nearly so. */
  private levelHead(): void {
    const { adrift, tippedRad } = this.opt.session.now.foot;
    const most = adrift ? 1.48 : 1.3;
    this.stroll.pitch = THREE.MathUtils.clamp(this.stroll.pitch + tippedRad, -most, most) - tippedRad;
  }

  /** How fast the head turns, share of the usual: slower with the gun before the eye, and where somebody can be hit. */
  private steady(): number {
    const { foot } = this.opt.session.now;
    if (!foot.armed) return 1;
    const pitch = this.stroll.pitch + foot.tippedRad;
    const yaw = this.stroll.yaw + foot.turnedRad;
    const near = foot.people.some((p) => {
      if (!p.foe || p.doing === PersonDoing.Down || p.doing === PersonDoing.Yield) return false;
      const [x, y, z] = [p.at.x - foot.at.x, p.at.y - foot.at.y - 0.45, p.at.z - foot.at.z];
      const far = Math.hypot(x, z);
      const off = Math.atan2(-z, x) - yaw;
      return Math.hypot(Math.atan2(Math.sin(off), Math.cos(off)), Math.atan2(y, far) - pitch) < Math.atan2(0.5, far);
    });
    return (foot.aimed ? 0.6 : 1) * (near ? 0.55 : 1);
  }

  override parts(): Record<string, () => () => void> {
    return {
      ...super.parts(), stations: () => View.without(Object.values(this.near)),
      ...(this.aboard && {
        people: () => {
          const { without, persons } = this.bridge!;
          const back = View.without(persons);
          without.people = true;
          return () => {
            without.people = false;
            back();
          };
        },
        displays: () => {
          const { without } = this.bridge!;
          without.displays = true;
          return () => void (without.displays = false);
        },
      }),
    };
  }

  override get settled(): boolean {
    return super.settled && (this.prepared || this.aboard);
  }

  /** Tries out what this device can do, on the bridge: rooms ask for the most. */
  async tryOnBridge(camera: CameraKey): Promise<Awaited<ReturnType<View["tryOut"]>>> {
    this.setCamera("bridge");
    try {
      return await this.tryOut();
    } finally {
      this.setCamera(camera);
    }
  }

  /** Whether the camera outside keeps its direction, or turns with the ship. */
  setFree(on: boolean): void {
    this.free = on;
  }

  /** How the camera outside is turned against one that follows the ship. */
  private hold(dt: number): THREE.Quaternion {
    const now = { dir: this.dir.clone(), up: this.up.clone() };
    if (this.cam !== "chase" || this.opt.session.now.phase !== SortiePhase.Free) this.rig = undefined;
    else if (this.free) this.rig = { ...(this.rig ?? now), share: 1 };
    else if (this.rig && (this.rig.share -= dt / GIVE_BACK_S) <= 0) this.rig = undefined;
    const { rig } = this;
    if (!rig) return new THREE.Quaternion();
    const axes = ({ dir, up }: typeof now) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(dir, up, dir.clone().cross(up)));
    const all = axes(rig).multiply(axes(now).invert());
    return new THREE.Quaternion().slerp(all, THREE.MathUtils.smoothstep(rig.share, 0, 1));
  }

  resetLook(): void {
    this.rig = undefined;
    this.gaze = { ...STRAIGHT };
    this.opt.onLook(false);
  }

  /** Whether the map covers everything here. */
  setMap(on: boolean): void {
    if (on === this.covering) return;
    this.covering = on;
    if (!on) this.turnTo("map-closed");
    // Where the ship was before is long past.
    this.placed = false;
    this.clearSparks();
  }

  protected override get resting(): boolean {
    return this.covering;
  }

  protected override rest(dt: number): void {
    const { view, events } = this.opt.session.advance(dt);
    this.opt.onFrame(view, events);
  }

  setCover(cover: Cover | undefined): void {
    this.covered = cover !== undefined;
    if (cover) this.cover = cover;
  }

  /** The docked ship as a whole, from behind and the side, where no card hides it. */
  private showShip(dt: number): void {
    // At once when the page opens, softly when the ship docks or casts off.
    const near = (x: number, on: boolean) => (on && this.time < 1 ? 1 : THREE.MathUtils.damp(x, on ? 1 : 0, 3.2, dt));
    this.shifted = near(this.shifted, this.covered);
    this.aside = near(this.aside, this.covered && this.opt.session.docked);
    const { clientWidth: w, clientHeight: h } = this.host;
    const { right, bottom } = this.cover;
    if (this.shifted > 0.003) this.camera.setViewOffset(w, h, (right / 2) * this.shifted, (bottom / 2) * this.shifted, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (this.aside < 0.003) return;
    const [free, high] = [w - right, h - bottom];
    const { camera, dir, up } = this;
    const k = THREE.MathUtils.smoothstep(this.aside, 0, 1);
    const [from, turned] = [camera.position.clone(), camera.quaternion.clone()];
    const half = Math.tan(THREE.MathUtils.degToRad(SHOW_FOV / 2));
    const d = (2.4 * this.look.port * h) / (2 * half) / Math.min(free * 0.94, high * 1.5);
    const to = dir.clone().multiplyScalar(-0.62).addScaledVector(dir.clone().cross(up), 0.7).addScaledVector(up, 0.36).normalize().multiplyScalar(d);
    camera.position.copy(to);
    camera.up.copy(up);
    camera.lookAt(0, 0, 0);
    camera.quaternion.slerpQuaternions(turned, camera.quaternion.clone(), k);
    camera.position.lerpVectors(from, to, k);
    camera.fov = THREE.MathUtils.lerp(camera.fov, SHOW_FOV, k);
    camera.updateProjectionMatrix();
  }

  /** Whether this place is on the hologram of the bridge. */
  private onScope(x: number, y: number): boolean {
    if (this.strolling) return false;
    const spot = this.aboard ? this.scopeSpot() : undefined;
    return spot !== undefined && Math.hypot(spot.x - x, spot.y - y) < spot.size / 2;
  }

  /** Chooses the drone or enemy ship nearest to a tap for the weapons; anything else, until one taps it
   *  again or beside it, to be told more and to turn there. CSS pixels in the picture. Whether there was something. */
  tap(x: number, y: number): boolean {
    if (this.strolling) return false;
    const { session } = this.opt;
    const nearest = <T extends { mark: HudMark }>(all: T[], within: number): T | undefined =>
      all.map((t) => ({ t, far: Math.hypot(t.mark.x - x, t.mark.y - y) }))
        // What is outside the picture has an arrow at its rim to tap.
        .filter(({ t, far }) => far < (t.mark.inside ? within : ARROW)).sort((a, b) => a.far - b.far)[0]?.t;
    const ships = session.around.ships.filter((s) => !s.friend && s.phase === SortiePhase.Free);
    const here = vec(session.view.position);
    // Boarders first: they are small, and it is urgent.
    const pods = session.armed ? session.around.boats.filter((b) => b.flying && !b.friend) : [];
    const foe = nearest(pods.map((b) => ({ id: b.id, mark: this.mark(vec(b.position)) })), 48)
      ?? nearest((session.armed ? [...session.view.drones, ...ships] : []).map((d) => ({ id: d.id, mark: this.mark(vec(d.position).sub(here)) })), 48);
    if (foe) session.mark(foe.id);
    else if (this.onScope(x, y)) this.opt.onScope(false);
    else {
      // Right before a station its name is gone, but the station itself is big enough to hit.
      const key = nearest(this.contacts, 44)?.key ?? this.wall(x, y);
      session.pick(session.picked === key ? undefined : key);
      return key !== undefined;
    }
    return foe !== undefined;
  }

  /** The station whose walls are under a finger, looked for along the way of the light. */
  private wall(x: number, y: number): string | undefined {
    const { camera, host } = this;
    const way = new THREE.Vector3((2 * x) / host.clientWidth - 1, 1 - (2 * y) / host.clientHeight, 0.5).unproject(camera).sub(camera.position).normalize();
    const back = this.stationTurn().invert();
    const near = this.stations.map((s) => ({ s, to: vec(this.opt.session.around.stations[s]).sub(camera.position) })).filter(({ s, to }) => to.length() < 4 * STATION_M[s])
      .sort((a, b) => a.to.length() - b.to.length());
    for (const { s, to } of near) {
      // Longshore is no more than its docks.
      if (s === SHORE && way.angleTo(to) < Math.atan(STATION_M[s] / to.length())) return stationKey(s);
      for (let far = 5; far < to.length() + 1.1 * STATION_M[s]; far += Math.max(3, far * 0.02)) {
        if (this.inside(s, way.clone().multiplyScalar(far).sub(to).applyQuaternion(back))) return stationKey(s);
      }
    }
    return undefined;
  }

  protected override get manned(): boolean {
    return this.opt.session.manned;
  }

  /** Also while the ship lies docked. */
  protected override get flowing(): boolean {
    return !this.opt.session.paused && !this.opt.session.waiting;
  }

  protected override frame(dt: number): void {
    const { model } = this.opt.session.now;
    if (model !== this.look.model) this.dress(lookOf(model));
    super.frame(dt);
    // Without a crew the ship is still there.
    this.ship.visible = [SortiePhase.Free, SortiePhase.CrewLost, SortiePhase.Taken].includes(this.opt.session.now.phase) || this.opt.session.docked;
  }

  /** After the camera has moved, while glows and streaks are being filled. */
  protected override more(live: number, q: THREE.Quaternion): void {
    const { session } = this.opt;
    const { now, around } = session;
    this.settle(vec(now.position), around.seconds);
    const turn = this.stationTurn();
    this.raise();
    for (const s of ALL) if (!this.stations.includes(s)) this.near[s].visible = false;
    for (const s of this.stations) {
      const g = this.near[s];
      const p = vec(around.stations[s]);
      const d = p.length();
      g.visible = d < SEEN[s];
      g.quaternion.copy(turn);
      this.place(g, p);
      this.afar.show(g, DETAIL[s] * qualityOf(this.opt.quality).detail);
      if (d > 4000 && d < 2_000_000) this.glows.dot(p, Math.min(d * 0.004, 9000), BEACON, 3, this.camera);
    }
    if (this.station) this.station.spin.rotation.y = now.ringRad;
    this.carillon?.levels.forEach((g, i) => {
      g.rotation.y = now.levelsRad[i];
    });
    if (this.tidewater && this.near[TIDE].visible) this.atWork(this.tidewater, turn);
    this.shineLamps(q);
    this.workPorts(q, turn);
    const here = vec(session.view.position);
    const rel = (p: Vector) => vec(p).sub(here);
    const put = (g: THREE.Object3D, p: THREE.Vector3) => this.place(g, p);
    const read = (id: number) => session.scars(id);
    this.fleet.draw(around.ships, { worn: session.view.worn, read }, rel, put, this.glows, this.camera, this.time, live);
    this.fleet.berths(now.parked.map((s, i) => ({ ...s, position: around.parked[i] })), put);
    this.traffic.draw(now.traffic, around.traffic, put, this.glows, this.camera, this.time, live);
    this.worn.draw(session.view.worn, read, (w) => this.plated(w), this.glows, this.camera, this.time);
    if (session.armed || session.expecting) this.prepareClass();
    for (const s of around.ships) {
      this.expect(lookOf(s.model));
      if (s.phase !== SortiePhase.Free && s.phase !== SortiePhase.Docked) continue;
      this.arm({
        id: s.id, look: lookOf(s.model), at: rel(s.position), place: vec(s.position), velocity: vec(s.velocity),
        q: new THREE.Quaternion(s.attitude.x, s.attitude.y, s.attitude.z, s.attitude.w), guns: s.guns, own: s.friend,
      }, live);
    }
    this.shipTurn.copy(q);
    this.boarders(live);
    if (now.heat > 0.004 && session.running) this.burn(now.heat, vec(now.velocity).normalize(), live);
  }

  /** What has scars besides ships, as long as it is in the picture. */
  private plated({ station, part, vessel }: WearView): Plated | undefined {
    if (station === undefined) {
      const v = this.opt.session.now.traffic.find((x) => x.number === vessel);
      return v && this.traffic.plated(v);
    }
    return this.partOf(station, part);
  }

  private partOf(station: SortieStation, part: number): Plated | undefined {
    const body = this.near[station];
    const axes = body.children[0]?.quaternion;
    if (!axes) return undefined;
    const turning = { [MAIN]: this.carillon?.levels, [WATCH]: this.station && [this.station.spin], [TIDE]: this.tidewater && [this.tidewater.living, this.tidewater.fields],
      [SortieStation.Longshore]: undefined }[station] ?? [];
    if (part === 0) return { key: `station ${station}`, body, without: turning, axes };
    const turns = turning[part - 1];
    return turns && { key: `station ${station} ${part}`, body: turns, axes: new THREE.Quaternion(), stands: turns.position };
  }

  /** Tidewater turns, and in its yard there is welding. */
  private atWork({ living, fields, works, daylight }: Tidewater, turn: THREE.Quaternion): void {
    const { now, around } = this.opt.session;
    living.rotation.y = now.cylinderRad;
    // Who is in there sees it from within (inside/country.ts).
    living.visible = !(this.aboard && this.bridge?.outside);
    fields.rotation.y = now.fieldsRad;
    daylight(now.foot.daylight);
    const middle = vec(around.stations[TIDE]);
    works.forEach(({ at, reach }, i) => {
      const p = at.clone().applyQuaternion(turn).add(middle);
      const d = p.length();
      if (d > 9000) return;
      for (let k = 0; k < 4; k++) {
        // Each arc burns for some seconds at one place, then goes on at the next.
        const t = this.time / 5.5 + i * 0.37 + k * 0.61;
        const n = Math.floor(t) * 7.13 + i * 3.7 + k * 1.9;
        const [a, b, c] = [n, n * 1.7, n * 2.3].map((x) => (Math.sin(x * 12.9898) * 43758.5453) % 1);
        if (t % 1 > 0.55 + 0.4 * Math.abs(c)) continue;
        const flicker = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 47 + 9 * n) * Math.sin(this.time * 31 + n));
        const spot = new THREE.Vector3(14 * b, reach * Math.cos(2 * Math.PI * a), reach * Math.sin(2 * Math.PI * a)).applyQuaternion(turn).add(p);
        this.glows.dot(spot, Math.max(2.2, d * 0.0022) * (0.7 + 0.5 * flicker), ARC, 9 * flicker, this.camera);
        this.glows.dot(spot, Math.max(11, d * 0.006), ARC, 0.5 * flicker, this.camera);
      }
    });
  }

  protected override get held(): readonly number[] {
    return this.opt.session.now.boats.map((b) => b.id);
  }

  protected override afloat(view: CombatView): Flying[] {
    const { boats } = this.opt.session.around;
    return [...view.missiles, ...view.own].flatMap((body) => {
      const b = body.pod || body.suit ? boats.find((x) => x.id === body.id) : undefined;
      if (!b || b.id === this.riding) return [];
      return [{ body: { ...body, push: b.push }, at: vec(b.position), nose: X.clone().applyQuaternion(turnOf(b.attitude)) }];
    });
  }

  /** Pods and suits, from the ship they come from to the hull they burn through, and the light of their cutters. */
  private boarders(live: number): void {
    const { view, around } = this.opt.session;
    this.cut.scale.setScalar(1e-5);
    const burning = around.boats.filter((b) => !b.flying && b.burnt < 1);
    for (const b of around.boats) {
      const g = this.model(b.id, b.pod ? this.podModel : this.suitModel);
      this.place(g, vec(b.position));
      g.quaternion.copy(turnOf(b.attitude));
      // Whoever came in a suit has gone in and left nothing outside but the closed hole.
      if (b.id === this.riding || (!b.pod && b.burnt >= 1)) g.scale.setScalar(1e-5);
      // Lamps, so that one sees it from afar
      if (b.flying && Math.sin(this.time * 7 + b.id) > 0.55 && b.id !== this.riding) this.glows.dot(vec(b.position), Math.max(1.4, vec(b.position).length() * 0.005), b.friend ? FRIEND : FOE, 5, this.camera);
    }
    const near = burning.sort((a, b) => Number(b.id === this.riding) - Number(a.id === this.riding) || vec(a.position).length() - vec(b.position).length());
    near.forEach((b, i) => {
      const ship = b.on === view.id ? undefined : around.ships.find((s) => s.id === b.on);
      if (!ship && b.on !== view.id) return;
      const model = ship?.model ?? this.opt.session.now.model;
      let holes = this.breaches.get(model);
      if (!holes) this.breaches.set(model, holes = shipPlan(model).breaches);
      const skin = holes[b.hole] && vec(holes[b.hole].skin);
      if (!skin) return;
      const turn = ship ? turnOf(ship.attitude) : this.shipTurn;
      const out = new THREE.Vector3(0, 0, Math.sign(skin.z)).applyQuaternion(turn);
      const at = skin.applyQuaternion(turn).add(ship ? vec(ship.position).sub(vec(view.position)) : new THREE.Vector3());
      const face = turnOf(b.attitude).multiply(BACKWARDS);
      const seen = b.id === this.riding;
      // From within, the whole of it has to fit into the window.
      const r = (b.pod ? HOLE.pod : HOLE.suit) * (seen ? 0.8 : 1);
      if (i === 0) {
        this.cut.position.copy(at).addScaledVector(out, seen ? 0.05 : 0.02);
        this.cut.quaternion.copy(face);
        this.cut.scale.setScalar(r);
        // The pod has lamps that show the bare metal; from a suit one sees the hull as it is.
        (this.cut.userData.cut as THREE.Vector4).set(b.burnt, seen ? (b.pod ? 1 : 0.2) * (1 - THREE.MathUtils.smoothstep(vec(b.position).distanceTo(at), 2.05, 3.2)) : 0, 0, THREE.MathUtils.smoothstep(b.burnt, 0.72, 1));
      }
      if (b.burnt <= 0) return;
      const angle = 2 * Math.PI * b.burnt;
      const on = (a: number) => new THREE.Vector3(Math.sin(a), Math.cos(a), 0).multiplyScalar(r).applyQuaternion(face).add(at).addScaledVector(out, 0.06);
      const head = on(angle);
      const beat = 0.8 + 0.2 * Math.sin(this.time * 63) * Math.sin(this.time * 41);
      this.glows.dot(head, seen ? 0.22 * beat : 1.1 * beat, CUT, seen ? 7 : 6, this.camera);
      this.glows.dot(head, seen ? 0.9 * beat : 4.5 * beat, FLARE, seen ? 0.9 : 1.6, this.camera);
      // Metal sprays back along the cut and away from the hull.
      const back = head.clone().sub(on(angle + 0.05)).normalize();
      const many = seen ? 150 : 70;
      for (let n = live * many + Math.random(); n >= 1 && live > 0; n--) {
        this.molten.throw(head, back.clone().multiplyScalar(1.5 + 3.5 * Math.random()).addScaledVector(out, (seen ? 0.7 : 2) * Math.random()), seen ? 1.1 : 2.4, seen ? 0.55 : 0.8, seen ? 0.006 : 0.03);
      }
    });
    this.molten.update(live);
  }

  protected override footMarks(w: number, h: number): void {
    const { session } = this.opt;
    const { foot } = session.now;
    const dt = Math.min(0.1, this.time - this.inked);
    this.inked = this.time;
    const { ride } = foot;
    const ship = ride && ride.burnt === undefined && ride.distanceM > 40 ? session.around.ships.find((s) => s.id === ride.on) : undefined;
    const goal = ship && { mark: this.mark(vec(ship.position).sub(vec(session.view.position))), name: session.nameOf(ship.id) };
    this.aim.draw(this.ink, w, h, dt, { foot, shots: session.shots, goal, fov: THREE.MathUtils.degToRad(this.camera.fov), yaw: this.stroll.yaw + foot.turnedRad });
  }

  /** Where there is fighting, ships of any class may come. One at a time: each takes a moment to build. */
  private prepareClass(): void {
    if (this.soon.done) this.classes.shift()?.();
  }

  protected override other(id: number): Body | undefined {
    return this.opt.session.around.ships.find((s) => s.id === id);
  }

  private stationTurn(): THREE.Quaternion {
    const a = this.opt.session.now.stationAttitude;
    return new THREE.Quaternion(a.x, a.y, a.z, a.w);
  }

  /** The port the ship is to dock at, from the ship, and the way it looks. */
  private goal(): { at: THREE.Vector3; out: THREE.Vector3 } {
    const { now, around, place } = this.opt.session;
    const port = place.ports.filter((p) => p.station === now.goal)[now.berth];
    const turn = this.stationTurn();
    return { at: vec(port.at).applyQuaternion(turn).add(vec(around.stations[now.goal])), out: vec(port.out).applyQuaternion(turn) };
  }

  /** The claws of the ports near by, the lights that lead in, and the camera at the bow. */
  private workPorts(q: THREE.Quaternion, turn: THREE.Quaternion): void {
    const { session } = this.opt;
    const { now, around } = session;
    const back = turn.clone().invert();
    const here = vec(session.view.position);
    // Noses of everything that lies docked, from the ship.
    const lying = [
      ...now.parked.map((s, i) => ({ at: vec(around.parked[i]), s })),
      ...this.opt.session.around.ships.filter((s) => s.phase === SortiePhase.Docked).map((s) => ({ at: vec(s.position).sub(here), s })),
    ].map(({ at, s }) => at.add(X.clone().applyQuaternion(new THREE.Quaternion(s.attitude.x, s.attitude.y, s.attitude.z, s.attitude.w)).multiplyScalar(lookOf(s.model).port)));
    if (session.docked) lying.push(X.clone().applyQuaternion(q).multiplyScalar(this.look.port));
    for (const h of this.harbours) {
      const middle = vec(around.stations[h.station]);
      // The claws are 2 m long: gone before the ship can see them.
      h.group.visible = middle.length() < 1.6 * CLOSE[h.station];
      if (!this.stations.includes(h.station) || middle.length() > CLOSE[h.station]) continue;
      const noses = lying.map((p) => p.clone().sub(middle).applyQuaternion(back));
      h.update((at, i) => (noses.some((p) => p.distanceTo(at) < 2) ? 1 : h.station === now.goal && i === now.berth && session.running ? now.clamps : 0));
    }
    const { clearance } = now;
    if (session.running && (clearance === SortieClearance.Granted || clearance === SortieClearance.Asked)) {
      const { at, out } = this.goal();
      if (at.length() < 1500) {
        guide(this.glows, this.camera, at, out, Y.clone().applyQuaternion(turn), now.approach.distanceM, this.time,
          clearance === SortieClearance.Granted ? "granted" : "asked");
      }
    }
    if (!this.bow) return;
    this.closeUp = now.clamps > 0 || this.goal().at.length() < CLOSE_UP;
    if (now.clamps > 0) {
      // Once the clamps close in, a camera of the station beside the port shows more.
      const { at, out } = this.goal();
      const up = Y.clone().applyQuaternion(turn);
      this.second.position.copy(at).addScaledVector(out, 6.5).addScaledVector(up, 5).addScaledVector(up.clone().cross(out), 9.5);
      this.second.up.copy(up);
      this.second.lookAt(at.clone().addScaledVector(out, 1.4));
      this.second.updateMatrixWorld();
      return;
    }
    this.second.position.set(this.look.port + 0.05, 0, 0).applyQuaternion(q);
    this.second.up.copy(Y).applyQuaternion(q);
    this.second.lookAt(X.clone().applyQuaternion(q).multiplyScalar(100).add(this.second.position));
    this.second.updateMatrixWorld();
  }

  /** Where the picture of the camera at the bow lies on the screen. */
  setBow(at: Inset | undefined): void {
    this.bow = at;
    this.setInset(at);
  }

  /** The floodlight beside the port, and the headlight. */
  private shineLamps(q: THREE.Quaternion): void {
    const { port } = this.look;
    const goal = this.goal();
    const ahead = X.clone().applyQuaternion(q);
    const { at, out } = this.opt.session.docked ? { at: ahead.clone().multiplyScalar(port), out: ahead.clone().negate() } : goal;
    const up = Y.clone().applyQuaternion(this.stationTurn());
    const beside = up.clone().cross(out).normalize();
    const [flood, head] = this.lamps;
    flood.position.copy(at).addScaledVector(up, 9).addScaledVector(beside, 11).addScaledVector(out, 1);
    flood.target.position.copy(at).addScaledVector(out, 60 * this.look.back);
    head.position.set(port - 4, 3.6, 0).applyQuaternion(q);
    head.target.position.set(port + 62, 0, 0).applyQuaternion(q);
    // Dimmed close to a wall, or it would only dazzle. At the pier it is off, and whoever stands on
    // the bridge has the wall right before the windows.
    const { docked } = this.opt.session;
    head.intensity *= docked ? 0 : THREE.MathUtils.clamp((goal.at.distanceTo(head.position) / 45) ** 1.3, 0.035, 1);
    if (docked && this.aboard) flood.intensity *= 0.02;
  }

  /** The Earth below, and the light that belongs to this place on the orbit. */
  private settle(position: THREE.Vector3, seconds: number): void {
    const far = position.length();
    const { place, now } = this.opt.session;
    const moon = now.body === SortieBody.Moon;
    const height = moon ? (far / place.moonRadiusM - 1) * EARTH_R : (far - place.earthRadiusM) / 1000;
    this.sky.air = !moon;
    this.sky.up.copy(position).divideScalar(far);
    this.sky.height = height;
    const real = this.realSky();
    const sun = real ? this.backdrop.sun.value.copy(real.sun) : this.backdrop.sun.value;
    this.backdrop.place = { moon, up: this.sky.up, height, seconds, sky: real };
    const way = vec(this.opt.session.now.velocity);
    const right = way.cross(this.sky.up).normalize();
    this.orbitAxes.setFromRotationMatrix(new THREE.Matrix4()
      .makeBasis(this.sky.up.clone().cross(right), this.sky.up, right));
    const l = (moon ? moonLight : mixLight)(sunHeight(sun, this.sky.up, height));
    this.shades(l);
    // What metal reflects is costly to build: only when it would look different.
    const moved = this.litUp.angleTo(this.sky.up) > 0.2 || this.litSun.angleTo(sun) > 0.2 || Math.abs(Math.log((height + 50) / (this.litHeight + 50))) > 0.25
      || Math.abs(l.earthPower - this.litPower) > (moon ? 0.06 : 0.12);
    if (moved && this.time - this.litAt > (this.opt.session.warp > 1 ? 4 : 0.5)) {
      this.litUp.copy(this.sky.up);
      this.litSun.copy(sun);
      this.litHeight = height;
      this.litPower = l.earthPower;
      this.litAt = this.time;
      this.buildEnvironment(l, sun.clone().normalize());
    }
  }

  /** Sun, stars and ground at the date of the flight, if it has one. */
  private realSky(): Sky | undefined {
    const now = this.opt.session.sky;
    if (!now) return undefined;
    const turn = (q: Quaternion) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
    return {
      sun: vec(now.sun), stars: turn(now.stars), ground: turn(now.ground), other: vec(now.other).sub(vec(this.opt.session.now.position)).multiplyScalar(0.001), otherGround: turn(now.otherGround),
    };
  }

  /** Air as hot as a flame: a cap before the ship and streaks along its flanks. */
  private burn(heat: number, way: THREE.Vector3, live: number): void {
    const power = Math.min(1, heat * 1.6);
    const beat = () => 0.85 + 0.3 * Math.random();
    const side = way.clone().cross(Math.abs(way.y) < 0.9 ? Y : X).normalize();
    const other = way.clone().cross(side);
    this.glows.dot(way.clone().multiplyScalar(30), 95 * beat(), PLASMA, 1.6 * power, this.camera);
    this.glows.dot(way.clone().multiplyScalar(34), 40 * beat(), WHITE_HOT, 2.4 * power * power, this.camera);
    for (let i = 0; i < 44; i++) {
      const a = i * 2.39996 + this.time * 3;
      const r = 5 + 13 * Math.sqrt((i * 0.618) % 1);
      const from = side.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(other, Math.sin(a) * r)
        .addScaledVector(way, 26 - r * 1.2);
      const long = (70 + 120 * Math.random()) * (0.4 + power);
      const color = i % 4 ? PLASMA : WHITE_HOT;
      // Soft dots one after another: gas has no edges.
      for (let k = 0; k < 9; k++) {
        const t = k / 9;
        this.glows.dot(from.clone().addScaledVector(way, -long * t * t).addScaledVector(from, 0.25 * t), 6 + 16 * t, color,
          0.24 * power * (1 - t) * beat(), this.camera);
      }
    }
    if (live) this.shake = Math.max(this.shake, 0.25 + 0.5 * power);
  }

  protected override moveCamera(view: CombatView, nose: THREE.Vector3, thrust: THREE.Vector3, dt: number): void {
    const { jumps } = this.opt.session;
    if (jumps !== this.jumps) {
      this.jumps = jumps;
      this.placed = false;
      this.rig = undefined;
      this.clearSparks();
    }
    super.moveCamera(view, nose, thrust, dt);
    this.walkOn(dt);
    this.riding = this.opt.session.now.foot.ride?.id;
    this.cabin.visible = this.opt.session.now.foot.ride?.pod === true;
    if (this.onBridge !== this.aboard) {
      this.aboard = !this.aboard;
      if (!this.aboard) {
        this.setInner(undefined);
        this.scene.visible = true;
      }
      // From the seat the jets beside the windows covered most of the view (Jojo, 24.12.2026).
      if (this.puffs) this.puffs.plumes.veil.value = this.aboard ? JETS_FROM_INSIDE : 1;
      this.rim = this.aboard ? BRIDGE_RIM : undefined;
      // No swing past the ship on the way in
      this.shifted = this.aside = 0;
      this.camera.clearViewOffset();
    }
    if (!this.aboard) {
      this.unseen(false);
      this.showShip(dt);
      // Once the picture runs the bridge is made ready, so that going there does not take a second.
      if (!this.prepared && this.time > REHEARSE_S && this.manned) {
        this.prepared = true;
        this.roomAround(view, thrust, dt);
        this.rehearse(this.bridge!);
      }
    } else {
      this.sit(view, thrust, dt);
      this.unseen(this.bridge!.atBridge);
      this.setInner(this.bridge);
      return;
    }
    this.foresee();
    if (this.rides) {
      this.lookOut();
      return;
    }
    const { yaw, pitch, zoom } = this.gaze;
    const turned = this.hold(dt);
    const { rig } = this;
    if (yaw || pitch) {
      turned.multiply(new THREE.Quaternion().setFromAxisAngle(this.up, yaw))
        .multiply(new THREE.Quaternion().setFromAxisAngle(this.dir.clone().cross(this.up), pitch));
    }
    if (this.cam === "nose") {
      const a = view.attitude;
      const q = new THREE.Quaternion(a.x, a.y, a.z, a.w);
      this.camera.position.set(this.look.port - 1.1, 0, 0).applyQuaternion(q);
      this.camera.up.copy(Y).applyQuaternion(q);
      this.camera.lookAt(X.clone().applyQuaternion(q).multiplyScalar(200).add(this.camera.position));
      this.camera.quaternion.premultiply(turned);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    } else if (rig || yaw || pitch || zoom !== 1) {
      this.camera.position.multiplyScalar(zoom).applyQuaternion(turned);
      this.camera.quaternion.premultiply(turned);
    }
    if (!LOST.includes(this.opt.session.now.phase)) this.lostAt = this.time;
    else if (!yaw && !pitch && zoom === 1) this.lastRide();
    if (this.cam === "chase") this.keepOut();
    this.camera.updateMatrixWorld();
  }

  /** From the bridge the hull around it only showed as beams across the windows, for a dozen draws: there it only throws
   *  its shadows. */
  private unseen(on: boolean): void {
    const hull = on ? this.body : undefined;
    if (hull === this.unseenHull) return;
    this.unseenHull?.traverse((o) => o.layers.set(0));
    hull?.traverse((o) => o.layers.set(HULL));
    this.unseenHull = hull;
  }

  /** Whether the player looks out of the bridge: not at the wreck, nor while choosing a ship. */
  private get onBridge(): boolean {
    return ((this.cam === "bridge" && this.manned) || this.strolling) && !this.rides;
  }

  /** The player is in a pod or suit between two ships (E-064). */
  private get rides(): boolean {
    return this.opt.session.now.foot.ride !== undefined;
  }

  /** What is behind the hull they are flying to, or could fly to, is made ready before they are there. */
  private foresee(): void {
    if (!this.prepared || !this.bridge || this.time < this.expectAt) return;
    this.expectAt = this.time + EXPECT_S;
    const { foot, boats, ships } = this.opt.session.now;
    const to = foot.ride?.on ?? this.opt.session.prey;
    const ship = ships.find((s) => s.id === to);
    if (ship) this.bridge.expect(ship.id, ship.model, boats.find((b) => b.id === foot.ride?.id));
  }

  /** From the pod or suit: into the way it flies, and wherever a finger turns the head. */
  private lookOut(): void {
    const { camera, stroll, cabin } = this;
    const { origin, attitude } = this.opt.session.around.feet;
    const q = new THREE.Quaternion(attitude.x, attitude.y, attitude.z, attitude.w);
    const { ride } = this.opt.session.now.foot;
    const burnt = ride?.burnt;
    if (burnt === undefined) this.latched = undefined;
    else this.latched ??= this.time;
    const held = this.latched === undefined ? 0 : this.time - this.latched;
    // It hits the hull, swings back on its shock absorbers, and shakes while the cutter runs, most of all at the end.
    const blow = this.latched === undefined ? 0 : Math.exp(-5 * held);
    const rough = (this.latched === undefined ? 0.0025 : 0.0022 + 0.012 * THREE.MathUtils.smoothstep(burnt ?? 0, 0.86, 1)) + 0.03 * blow;
    const rattle = new THREE.Vector3(0, Math.sin(83 * this.time + 1) * Math.sin(37 * this.time), Math.sin(71 * this.time) * Math.sin(43 * this.time)).multiplyScalar(rough);
    // Nearer to the window, to see how the cut runs round behind it.
    const nearer = ride?.pod ? (camera.aspect < 1 ? 0.2 : 0.5) : 0;
    rattle.x = nearer * THREE.MathUtils.smoothstep(held, 0.2, 1.4) + 0.13 * blow * Math.sin(17 * held);
    camera.position.copy(vec(origin)).add(rattle.applyQuaternion(q));
    camera.quaternion.copy(q).multiply(ROOM_TURN).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(stroll.pitch, stroll.yaw, 0, "YXZ")));
    camera.fov = camera.aspect < 1 ? 84 : 66;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cabin.position.copy(vec(origin));
    cabin.quaternion.copy(q);
  }

  protected override get sunless(): boolean {
    return this.strolling && this.bridge?.sunny === false;
  }

  protected override get atHelm(): boolean {
    return !this.strolling;
  }

  /** In which room of what the player is, for the screen. */
  get whereabouts(): string {
    return this.bridge?.whereabouts ?? "";
  }

  /** Left of the turn of the head towards a ladder, 1..0, and which way they climb. */
  private takes = 0;
  private climbs?: boolean;

  /** On foot the finger on the picture turns the head, and the way ahead is where one looks. */
  private walkOn(dt: number): void {
    const { session } = this.opt;
    if (session.onFoot !== this.strolling) {
      this.strolling = session.onFoot;
      // The seat lies on what is the floor now: whoever gets up has it before them.
      if (this.strolling) this.stroll = { yaw: 0, pitch: 0, zoom: 1 };
      else this.resetLook();
    }
    if (!this.strolling) return;
    // Into the pod with the eyes ahead; through the hole one climbs level.
    const { ride, atHome } = session.now.foot;
    if (ride) this.hole = { boat: ride.id, ship: ride.on, at: this.time };
    else if (atHome || (this.hole && this.time - this.hole.at > ENTER_S)) this.hole = undefined;
    if (this.rides && !this.rode) this.stroll.yaw = 0;
    if (this.rides !== this.rode) this.stroll.pitch = 0;
    this.rode = this.rides;
    // Whoever takes hold of a ladder looks at it, and where it leads. Then the eyes are free again.
    const { climbsUp, turnedRad, tippedRad } = session.now.foot;
    if (climbsUp !== undefined && climbsUp !== this.climbs) this.takes = 1;
    this.climbs = climbsUp;
    if (this.takes > 0) {
      const rest = Math.max(0, this.takes - dt / 0.8);
      const k = 1 - THREE.MathUtils.smootherstep(rest, 0, 1) / THREE.MathUtils.smootherstep(this.takes, 0, 1);
      const off = TO_LADDER - turnedRad - this.stroll.yaw;
      this.stroll.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * k;
      this.stroll.pitch += ((climbsUp ? 0.3 : -0.45) - tippedRad - this.stroll.pitch) * k;
      this.takes = climbsUp === undefined ? 0 : rest;
    }
    this.levelHead();
    Object.assign(session.walk, { facingRad: this.stroll.yaw, pitchRad: this.stroll.pitch });
  }

  /** The camera behind the windows of the bridge, and the room around it. */
  private sit(view: CombatView, thrust: THREE.Vector3, dt: number): void {
    this.roomAround(view, thrust, dt);
    const { camera, look } = this;
    const bridge = this.bridge!;
    const attitude = this.placeAttitude(view);
    if (this.strolling) {
      // The decks of the own ship lie across its axes, in which the scene of the bridge is.
      const p = bridge.eyeInPlace;
      const { attitude: a, origin } = this.afoot.feet;
      camera.position.set(-p.z, p.y, p.x).applyQuaternion(new THREE.Quaternion(a.x, a.y, a.z, a.w)).add(vec(origin));
    } else camera.position.copy(look.seat).applyQuaternion(attitude);
    // Behind closed walls there is no need to draw the world outside.
    this.scene.visible = bridge.windows;
    camera.quaternion.copy(attitude).multiply(ROOM_TURN).multiply(bridge.camera.quaternion);
    camera.fov = bridge.camera.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private readonly roll = new Roll();
  private was?: { around: Surroundings; as: Rolled };

  /** The player on foot and what is around them, the country in Tidewater rolled up as it is. */
  private get afoot(): Rolled {
    const { now, around, shots } = this.opt.session;
    if (this.was?.around !== around) this.was = { around, as: this.roll.of(now.foot, around.feet, shots) };
    return this.was.as;
  }

  /** How the ship or station lies in which the player is. */
  private placeAttitude(view: CombatView): THREE.Quaternion {
    const { foot } = this.opt.session.now;
    const a = this.strolling && !foot.atHome ? this.afoot.feet.attitude : view.attitude;
    return new THREE.Quaternion(a.x, a.y, a.z, a.w);
  }

  /** The room as it is now, whether anybody looks at it or not. */
  private roomAround(view: CombatView, thrust: THREE.Vector3, dt: number): void {
    if (!this.bridge) this.bridge = new Bridge(this.opt.quality);
    const { bridge, camera, gaze, look } = this;
    bridge.board(look);
    const { session } = this.opt;
    if (!this.route || this.time - this.route.at > 2) {
      const path = session.orbit(72);
      const { now, place } = session;
      const moon = now.body === SortieBody.Moon;
      this.route = { at: this.time, path, picture: orbitPicture(path, now.position, now.velocity, moon ? place.moonRadiusM : place.earthRadiusM, moon ? "dem Mond" : "der Erde") };
    }
    bridge.setData(bridgeData(session, look.enginePush, this.route.picture, this.route.path));
    const attitude = this.placeAttitude(view);
    const { now } = session;
    const { foot, feet, shots } = this.afoot;
    const bodies = session.move(dt);
    bridge.update(dt, {
      attitude, sun: this.sun, sunAt: this.backdrop.sun.value, up: this.sky.up, earth: this.earthshine.groundColor,
      earthPower: this.earthshine.intensity, thrust, shake: this.shake, hurried: this.hurried,
    }, gaze.yaw, gaze.pitch, gaze.zoom, camera.aspect, {
      foot, at: feet.at, ship: session.view.id, model: now.model, figure: session.figure, figures: (id) => session.figureAt(id),
      yaw: this.stroll.yaw + now.foot.turnedRad + session.around.lag, trip: session.around.trip, pitch: this.stroll.pitch + now.foot.tippedRad,
      enters: this.hole && !this.rides ? { ...this.hole, t: (this.time - this.hole.at) / ENTER_S } : undefined,
      bodies, shots, boats: session.around.boats, worn: session.view.worn, scars: (id) => session.scars(id), hostile: (id) => now.ships.some((s) => s.id === id && (!s.friend || s.prize)),
    });
  }

  /** Names make room for the picture of the bow camera, too. */
  protected override disc(): HudData["disc"] {
    const { bow } = this;
    return bow ? { x: bow.x + bow.width / 2, y: bow.y + bow.height / 2 + BOW_NOTES / 2, r: bow.width / 2 + 4 } : super.disc();
  }

  protected override scopeSpot(): ScopeSpot | undefined {
    const spot = this.strolling ? undefined : super.scopeSpot();
    if (!spot || !this.aboard) return spot;
    const at = this.bridge!.hologram();
    const { clientWidth: w, clientHeight: h } = this.host;
    return at && { ...spot, x: at.x * w, y: at.y * h, size: at.size * h };
  }

  /** After the loss: back from the wreck, then a look at whoever did it. */
  private lastRide(): void {
    const { session } = this.opt;
    const t = this.time - this.lostAt;
    const { camera } = this;
    const by = session.fate && this.other(session.fate.by);
    const to = by && vec(by.position).sub(vec(session.view.position));
    camera.position.copy(this.dir).multiplyScalar(-90).addScaledVector(this.up, 34)
      .multiplyScalar(this.look.back * (1.15 + 1.5 * (1 - Math.exp(-t / 2.5))));
    camera.up.copy(this.up);
    camera.lookAt(0, 0, 0);
    let fov = 58;
    if (to && to.length() > 1) {
      const turn = THREE.MathUtils.smootherstep(t, 1.8, 3.4);
      const away = to.length();
      const past = to.clone().multiplyScalar(-170 / away).addScaledVector(this.up, 40);
      const now = camera.quaternion.clone();
      camera.position.lerp(past, turn);
      camera.lookAt(to);
      camera.quaternion.slerpQuaternions(now, camera.quaternion.clone(), turn);
      // Near enough to see who it is
      const near = THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(190 / away)), 6, 58);
      fov += (near - fov) * THREE.MathUtils.smootherstep(t, 2.4, 4.6);
    }
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /** Whether a point in the station's own axes (axis along y) is inside. Longshore is too small to matter. */
  private inside(s: SortieStation, p: THREE.Vector3): boolean {
    const flat = Math.hypot(p.x, p.z);
    if (s === WATCH) {
      const along = -p.x;
      const off = Math.hypot(p.y, p.z);
      return (Math.abs(along) < 19 && Math.abs(off - RING_M) < 12) || HIGHWATCH_DRUMS.some(([from, to, r]) => along > from && along < to && off < r);
    }
    if (s === SHORE) return false;
    if (s === TIDE) {
      if ((p.y > 540 && p.y < 1560 && flat < 404) || (Math.abs(p.y) < 2420 && flat < 16)) return true;
      return Math.abs(p.x) < 348 && [150, -350, -850, -1350].some((y) => Math.hypot(p.y - y, p.z) < 11);
    }
    if (CARILLON_DRUMS.some(([from, to, r]) => p.y > from && p.y < to && flat < r)) return true;
    return CARILLON_LEVELS.some(({ y, r }, i) => {
      const high = 26 + 0.075 * r;
      if (p.y < y - high * 0.7 || p.y > y + high * 1.3 || flat > r) return false;
      if (Math.abs(flat - 0.52 * r) < 14) return true;
      const third = (2 * Math.PI) / 3;
      const a = THREE.MathUtils.euclideanModulo(Math.atan2(-p.z, p.x) - this.opt.session.now.levelsRad[i] + third / 2, third) - third / 2;
      return flat > 0.45 * r && Math.abs(a) < 0.66 * Math.min(1, (r - flat) / (0.38 * r) + 0.05);
    });
  }

  /** Brings the camera closer to the ship when it would be inside a station. */
  private keepOut(): void {
    const back = this.stationTurn().invert();
    const eye = this.camera.position;
    for (const s of this.stations) {
      const centre = vec(this.opt.session.around.stations[s]);
      if (centre.length() > CLOSE[s]) continue;
      for (let i = 6; i <= 20; i++) {
        if (!this.inside(s, eye.clone().multiplyScalar(i / 20).sub(centre).applyQuaternion(back))) continue;
        eye.multiplyScalar((i - 1) / 20);
        return;
      }
    }
  }

  protected override marked(id: number): boolean {
    return this.opt.session.marked.has(id);
  }

  protected override chosen(key: string, p: Passing): { picked?: boolean; more?: string[] } {
    return { picked: this.opt.session.picked === key, more: this.about(key, p) };
  }

  /** Whether this place, from the ship, can be seen from where the player is: names must not stand on walls. */
  private clear(p: THREE.Vector3): boolean {
    const a = this.opt.session.view.attitude;
    return !this.aboard || this.bridge!.open(p, new THREE.Quaternion(a.x, a.y, a.z, a.w));
  }

  /** What there is to say about something: always how fast, of the picked one also how close it comes. */
  private about(key: string, p: Passing, always = false): string[] | undefined {
    const picked = this.opt.session.picked === key;
    if (!picked && !always) return undefined;
    if (picked && !always && isStill(p)) return ["Abstand bleibt"];
    const speed = pace(Math.abs(p.closingMPerS));
    return picked && p.timeS !== undefined && !isStill(p) ? [speed, nearing(p)] : [speed];
  }

  protected override moreMarks(data: HudData): void {
    const { session } = this.opt;
    const { now } = session;
    const here = vec(session.view.position);
    this.contacts = [];
    // The ship's own pilot brakes and gives way by itself; in a fight only what cannot be stopped any more counts.
    const calm = session.orders.autopilot || now.berthing;
    const fear = (p: Passing): Passing =>
      (calm || (now.threatened && p.danger === Danger.Brake) ? { ...p, danger: Danger.Clear } : p);
    // After the loss only the ship that did it
    const known = (id: number) => session.manned || id === session.fate?.by;
    data.ships = this.opt.session.around.ships.filter((s) => s.phase === SortiePhase.Free && known(s.id)).map((s) => {
      const p = vec(s.position).sub(here);
      const mark = this.mark(p);
      const key = `craft:ship-${s.id}`;
      this.contacts.push({ key, mark });
      const hunter = session.hunt?.doneS === undefined ? session.hunt?.hunters.find((h) => h.id === s.id) : undefined;
      return {
        mark, name: hunter ? MOOD_NAME[hunter.mood] : callSign(session, s), watch: hunter && { notice: hunter.notice, color: MOOD_COLOR[hunter.mood] }, distance: p.length(), hull: s.hull, friend: s.friend,
        marked: this.marked(s.id), sheltered: s.sheltered, passing: fear(s.passing), ...this.chosen(key, s.passing),
      };
    });
    data.boats = session.around.boats.filter((b) => b.burnt < 1).map((b) => {
      const p = vec(b.position);
      return {
        mark: this.mark(p), name: boatName(b), distance: p.length(), onUs: b.on === session.view.id, friend: b.friend, picked: session.picked === `craft:pod-${b.id}`,
        timeS: session.view.missiles.find((m) => m.id === b.id)?.timeToGoS, burnt: b.flying ? undefined : b.burnt,
      };
    });
    const names = (taken: HudMark[]) => {
      if (session.manned && !session.lesson) data.tags = this.tags(fear, taken);
    };
    const others = data.ships.map((s) => s.mark);
    if (!session.running) return names(others);
    const aim = session.lesson?.aim;
    if (aim) {
      data.goal = { mark: this.mark(vec(aim).multiplyScalar(2500)), lines: ["Hierhin"], below: 28 };
      return;
    }
    const { hunt } = session;
    if (hunt && hunt.doneS === undefined) {
      const far = vec(this.opt.session.around.stations[MAIN]);
      data.goal = { mark: this.mark(far.length() > 9000 ? far.setLength(9000) : far), lines: ["Hafen", metres(Math.max(0, hunt.wayM))], below: 28 };
      if (!hunted(hunt)) data.aim = undefined;
      // Close by it is where the ship is.
      data.guesses = hunt.hunters.flatMap((h) => (h.guess && !h.sees && vec(h.guess).length() > 400 ? [this.mark(vec(h.guess))] : []));
      return;
    }
    const { at } = this.goal();
    const d = now.approach.distanceM;
    // In a fight only what shoots matters.
    if (!now.threatened && d > 12 && session.seeks) {
      const far = at.length() > 9000 ? at.setLength(9000) : at;
      const mark = this.mark(far);
      const key = stationKey(now.goal);
      this.contacts.push({ key, mark });
      data.goal = {
        mark, lines: [STATION_NAME[now.goal], metres(d)], passing: fear(now.passingGoal), more: this.about(key, now.passingGoal, true), below: 28,
      };
      return names([...others, mark]);
    }
    names(others);
  }

  /** Civil vessels near by and the other stations: in a fight only what the ship is about to hit.
   *  `taken`: marks that have words of their own. */
  private tags(fear: (p: Passing) => Passing, taken: HudMark[]): Tag[] {
    const { session } = this.opt;
    const { now, around } = session;
    const [from, to, most] = NAMED;
    const px = this.host.clientHeight / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const found: (Tag & { key: string; far: number; first: boolean })[] = [];
    const add = (key: string, p: THREE.Vector3, radius: number, passing: Passing, sign: SignShape, words: string, named: boolean) => {
      const told = fear(passing);
      const picked = session.picked === key;
      const first = told.danger !== Danger.Clear || (picked && (session.armed || !now.threatened));
      if (!first && (!named || now.threatened)) return;
      const mark = this.mark(p);
      if (mark.inside ? !this.clear(p) && told.danger === Danger.Clear : !first) return;
      // On the last metres a name from behind the station would lie across the port.
      if (!first && now.guided && now.approach.distanceM < 200 && now.clearance === SortieClearance.Granted) return;
      const wide = (radius / p.length()) * px;
      found.push({
        key, mark, lines: [words, metres(p.length())], passing: told, more: this.about(key, passing), picked, first, far: p.length(),
        sign: wide < 9 ? sign : undefined, below: 20 + Math.min(34, wide),
      });
    };
    now.traffic.forEach((v, i) => {
      if (v.docked) return;
      const p = vec(around.traffic[i]);
      // Whoever wants to fight can aim at all of them, with a name or without.
      if (session.armed && p.length() < AIMED) this.contacts.push({ key: `craft:vessel-${v.name}`, mark: this.mark(p) });
      add(`craft:vessel-${v.name}`, p, 25, v.passing, "vessel", `${v.name} · ${VESSEL_KIND[v.kind]}${v.hull < 1 ? ` · ${Math.ceil(v.hull * 100)} %` : ""}`, p.length() > from && p.length() < to);
    });
    const vessels = found.sort((a, b) => Number(b.first) - Number(a.first) || a.far - b.far).splice(0).slice(0, most);
    for (const s of this.stations) {
      // The port to dock at has a mark of its own.
      if (s === now.goal && session.running && session.seeks) continue;
      const p = vec(around.stations[s]);
      add(stationKey(s), p, STATION_M[s], passingStation(session, s), "station", STATION_NAME[s], p.length() > 3 * STATION_M[s] && p.length() < SEEN[s]);
    }
    // Never one name over another
    const over = (a: HudMark, b: HudMark) => a.inside && b.inside && Math.abs(a.x - b.x) < 150 && Math.abs(a.y - b.y) < 50;
    const all = [...vessels, ...found].sort((a, b) => Number(b.first) - Number(a.first))
      .filter(({ mark, first }, i, list) => first || ![...taken, ...list.slice(0, i).map((o) => o.mark)].some((o) => over(o, mark)));
    // Two arrows at the same place of the rim: one below the other
    const rim = taken.filter((m) => !m.inside);
    for (const t of all) {
      if (t.mark.inside) continue;
      while (rim.some((m) => Math.abs(m.x - t.mark.x) < 110 && Math.abs(m.y - t.mark.y) < 40)) t.mark = { ...t.mark, y: t.mark.y + 42 };
      rim.push(t.mark);
    }
    this.contacts.push(...all);
    return all;
  }

  protected override moreScope(s: Scope, map: (p: THREE.Vector3) => THREE.Vector3, turn: (v: THREE.Vector3) => THREE.Vector3,
    range: number): void {
    const { session } = this.opt;
    const { now, around } = session;
    const back = this.stationTurn();
    /** A circle about an axis of the station frame, seen on the map. */
    const circle = (centre: THREE.Vector3, r: number, across: THREE.Vector3, other: THREE.Vector3, angle: number, color: THREE.Color, corners = 12) => {
      let before: THREE.Vector3 | undefined;
      for (let k = 0; k <= corners; k++) {
        const a = (k / corners) * 2 * Math.PI + angle;
        const p = map(centre.clone().addScaledVector(across, Math.cos(a) * r).addScaledVector(other, Math.sin(a) * r));
        if (before) s.rod(before, p, 0.008, color, 1.4);
        before = p;
      }
    };
    const [ex, ey, ez] = [X, Y, new THREE.Vector3(0, 0, 1)].map((v) => v.clone().applyQuaternion(back));
    for (const station of this.stations) {
      const c = vec(around.stations[station]);
      if (c.length() > range * 1.02) continue;
      const color = session.picked === stationKey(station) ? GOAL : LINE;
      const at = map(c);
      s.stalk(at, color);
      if (station === MAIN) {
        s.rod(map(c.clone().addScaledVector(ey, -660)), map(c.clone().addScaledVector(ey, 660)), 0.02, color, 1.6);
        // Three corners each, like the houses of a level
        CARILLON_LEVELS.forEach(({ y, r }, i) => circle(c.clone().addScaledVector(ey, y), r, ex, ez.clone().negate(), now.levelsRad[i], color, 3));
        circle(c.clone().addScaledVector(ey, -606), 172, ex, ez, 0, color, 8);
      } else if (station === TIDE) {
        const spot = (x: number, y: number, z = 0) => map(c.clone().addScaledVector(ex, x).addScaledVector(ey, y).addScaledVector(ez, z));
        s.rod(spot(0, -2420), spot(0, 2420), 0.014, color, 1.6);
        for (const y of [550, 1050, 1550]) circle(c.clone().addScaledVector(ey, y), 400, ex, ez, 0, color, 16);
        for (let k = 0; k < 6; k++) s.rod(spot(400 * Math.cos((k * Math.PI) / 3), 550, 400 * Math.sin((k * Math.PI) / 3)), spot(400 * Math.cos((k * Math.PI) / 3), 1550, 400 * Math.sin((k * Math.PI) / 3)), 0.006, color, 1.2);
        for (const y of [150, -350, -850, -1350]) s.rod(spot(-345, y), spot(345, y), 0.012, color, 1.4);
        const [sx, sz] = [Math.cos(now.fieldsRad), -Math.sin(now.fieldsRad)];
        for (const y of [1730, 2000, 2270]) s.rod(spot(-570 * sx, y, -570 * sz), spot(570 * sx, y, 570 * sz), 0.03, color, 0.8);
        for (const { at: m } of this.opt.session.place.yard) s.rod(spot(m.x * 0.3, m.y), spot(m.x * 1.7, m.y), 0.02, color, 0.8);
      } else if (station === WATCH) {
        s.rod(at, map(c.clone().addScaledVector(ex, -114)), 0.03, color, 1.6);
        circle(c, Math.max(RING_M, range * 0.03), ey, ez, now.ringRad, color);
      } else s.dot(at, 0.05, color, 1.2);
    }
    now.traffic.forEach((_, i) => {
      const p = vec(around.traffic[i]);
      if (p.length() < range) s.dot(map(p), 0.022, CIVIL, 1.1);
    });
    if (session.seeks && now.approach.distanceM > 12 && now.approach.distanceM < range) s.dot(map(this.goal().at), 0.03, GOAL, 1.8);
    const here = vec(this.opt.session.view.position);
    // Boarders blink in a colour of their own.
    for (const b of around.boats) {
      if (!b.flying || vec(b.position).length() > range) continue;
      const at = map(vec(b.position));
      const color = b.friend ? FRIEND : BOARD;
      s.stalk(at, color);
      s.arrow(at, turn(X.clone().applyQuaternion(turnOf(b.attitude))), 0.13, color, b.friend ? 1.2 : 1.6 + 1.2 * Math.sin(this.time * 9));
    }
    const hunters = this.opt.session.hunt?.hunters ?? [];
    for (const x of this.opt.session.around.ships) {
      if (x.phase !== SortiePhase.Free) continue;
      const nose = turn(X.clone().applyQuaternion(new THREE.Quaternion(x.attitude.x, x.attitude.y, x.attitude.z, x.attitude.w)));
      const at = map(vec(x.position).sub(here));
      const mood = hunters.find((h) => h.id === x.id)?.mood;
      const color = x.friend ? FRIEND : mood === undefined ? FOE : MOOD_LIGHT[mood];
      s.stalk(at, color);
      s.arrow(at, nose, 0.17, color, 1.8);
    }
    // Towards the Earth, so that nobody loses the ground.
    const down = turn(this.sky.up.clone().negate());
    s.arrow(down.setLength(0.97), down.clone(), 0.08, LINE, 1.2);
  }

  protected override tearDown(): void {
    this.bridge?.dispose();
    super.tearDown();
  }

  /** Of the next station as soon as one can see its shadows. */
  protected override wideArea() {
    const { stations } = this.opt.session.around;
    if (this.opt.session.now.body === SortieBody.Moon) {
      // Too long for one map: the part of its axis beside the ship, in steps.
      const turn = this.stationTurn();
      const middle = vec(stations[TIDE]);
      const along = middle.clone().negate().applyQuaternion(turn.clone().invert()).y;
      const y = THREE.MathUtils.clamp(Math.round(along / TIDE_PART) * TIDE_PART, -2240, 2240);
      const at = new THREE.Vector3(0, y, 0).applyQuaternion(turn).add(middle);
      return at.length() < 3500 ? { at, half: 1.35 * TIDE_PART } : super.wideArea();
    }
    const [next] = this.stations.map((s) => ({ at: vec(stations[s]), half: 1.05 * STATION_M[s] })).sort((a, b) => a.at.length() - a.half - (b.at.length() - b.half));
    return next.at.length() < next.half + 2500 ? next : super.wideArea();
  }

  protected override shadowArea() {
    const { back } = this.look;
    return { at: this.ship.position, half: this.opt.session.now.fine || this.opt.session.docked ? Math.max(110, 78 * back) : 60 * back };
  }
}
