// The picture of the one flight near the Earth (AP-20, AP-21): the fight's picture plus the two
// stations, the Earth at its true place below, hot air when the ship is too low, and the orbit
// map. Everything is drawn relative to the ship. Positions come from the core.
import * as THREE from "three/webgpu";

import type { HudData } from "@/combat/hud";
import type { CombatView } from "@/core/combat";
import type { Vector } from "@/core/pilot";
import { type SortieOrbit, SortiePhase, SortiePort } from "@/core/sortie";
import type { Flight } from "@/flight/flight";
import { metres, PORT_NAME } from "@/flight/words";

import { type Body, CombatRenderer, type CombatOptions } from "./combat";
import { Fleet, FOE, FRIEND } from "./fleet";
import { type Look, STRAIGHT, watchFingers } from "./look";
import { buildDepot, buildStation, HOCHWACHT_DRUMS, RING_M, type Station } from "./models";
import { drawOrbit } from "./orbit-map";
import type { Scope } from "./scope";
import { type Light, type LightKey, LIGHTS, sunHeight } from "./stage";

export type CameraKey = "chase" | "nose";

export interface SortieOptions extends CombatOptions {
  session: Flight;
  /** The player has moved the camera, or it is back. */
  onLook: (moved: boolean) => void;
}

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
/** Beyond this a station is a dot of light. */
const SEEN = 60_000;
const PORT_AT: Record<SortiePort, THREE.Vector3> = {
  [SortiePort.Hochwacht]: new THREE.Vector3(-114.6, 0, 0),
  [SortiePort.Depot]: new THREE.Vector3(36.6, 0, 0),
};
/** The map opens close enough to see where the ship is over the ground. */
const MAP_START: Look = { yaw: 0, pitch: 0, zoom: 0.8 };
/** Nearest and farthest view of the map, as shares of the distance that shows the whole orbit. */
const MAP_ZOOM: [number, number] = [0.06, 8];
const PLASMA = new THREE.Color(1, 0.42, 0.2);
const WHITE_HOT = new THREE.Color(1, 0.8, 0.62);
const BEACON = new THREE.Color(1, 0.92, 0.75);
const GOAL = new THREE.Color("#ffd76a");
const LINE = new THREE.Color("#7fc8ff");
const LOST = [SortiePhase.BurntUp, SortiePhase.Ground, SortiePhase.Crash, SortiePhase.Shot];
/** Points of the path on the map. */
const POINTS = 240;
/** Heat begins to show below this, m; for the colour of the path only. */
const HOT_AIR = 98_000;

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

export class SortieRenderer extends CombatRenderer {
  private fleet!: Fleet;
  private station!: Station;
  /** Holds Hochwacht in the station frame's axes; the other one the depot. */
  private readonly near = { [SortiePort.Hochwacht]: new THREE.Group(), [SortiePort.Depot]: new THREE.Group() };
  private cam: CameraKey = "chase";
  private look: Look = { ...STRAIGHT };
  private mapLook: Look = { ...MAP_START };
  /** Axes of the map: towards the ship when it was opened, and the orbit's pole. */
  private map?: { out: THREE.Vector3; pole: THREE.Vector3 };
  private orbit?: SortieOrbit;
  private readonly litUp = new THREE.Vector3();
  private litHeight = 0;
  private litPower = 0;
  private litAt = -99;
  /** When the ship was lost, s of the picture's clock. */
  private lostAt = 0;

  constructor(host: HTMLElement, protected override readonly opt: SortieOptions) {
    super(host, opt);
    this.sighted = false;
    watchFingers(this.gl.domElement, () => (this.map ? this.mapLook : this.look), () => (this.map ? MAP_ZOOM : [0.5, 6]),
      () => this.opt.onLook(true), (x, y) => this.tap(x, y));
  }

  protected override build(): void {
    this.station = buildStation(this.materials);
    this.station.group.rotation.z = Math.PI / 2; // port along -x
    const depot = buildDepot(this.materials);
    depot.rotation.z = -Math.PI / 2; // port along +x
    const { [SortiePort.Hochwacht]: a, [SortiePort.Depot]: b } = this.near;
    a.add(this.station.group);
    b.add(depot);
    this.scene.add(a, b);
    // One floodlight at each station shines on whoever comes to dock, the third is the headlight.
    this.addLamp(new THREE.Vector3(-109, 7, 9), new THREE.Vector3(-162, 0, 0));
    this.addLamp(new THREE.Vector3(31, 6, 7), new THREE.Vector3(80, 0, 0));
    this.addLamp(new THREE.Vector3(), new THREE.Vector3());
    a.add(this.lamps[0], this.lamps[0].target);
    b.add(this.lamps[1], this.lamps[1].target);
    super.build();
    this.fleet = new Fleet(this.scene, this.materials, this.holes);
    this.gases.push(...this.fleet.gases);
    this.litAt = this.time;
    this.litUp.copy(this.sky.up);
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
    this.litUp.copy(this.sky.up);
    this.litHeight = 400;
    this.litPower = LIGHTS[light].earthPower;
    this.litAt = this.time;
  }

  setCamera(key: CameraKey): void {
    this.cam = key;
    this.resetLook();
  }

  resetLook(): void {
    this.look = { ...STRAIGHT };
    this.mapLook = { ...MAP_START };
    this.opt.onLook(false);
  }

  /** The whole Earth with the orbit instead of the ship. */
  setMap(on: boolean): void {
    if (on === (this.map !== undefined)) return;
    this.mapLook = { ...MAP_START };
    this.opt.onLook(false);
    if (on) {
      const { position, velocity } = this.opt.session.now;
      const out = vec(position).normalize();
      this.map = { out, pole: out.clone().cross(vec(velocity)).normalize() };
    } else {
      this.map = undefined;
    }
  }

  /** Brings the map nearer (below 1) or takes it farther away. */
  zoomMap(factor: number): void {
    this.mapLook.zoom = THREE.MathUtils.clamp(this.mapLook.zoom * factor, ...MAP_ZOOM);
    this.opt.onLook(true);
  }

  /** Marks the drone or enemy ship nearest to a tap; CSS pixels in the picture. Whether there was one. */
  tap(x: number, y: number): boolean {
    const { session } = this.opt;
    if (this.map || !session.armed) return false;
    let best: { id: number; far: number } | undefined;
    const ships = session.now.ships.filter((s) => !s.friend && s.phase === SortiePhase.Free);
    for (const d of [...session.view.drones, ...ships]) {
      const m = this.mark(vec(d.position).sub(vec(session.view.position)));
      const far = Math.hypot(m.x - x, m.y - y);
      if (m.inside && far < 48 && (!best || far < best.far)) best = { id: d.id, far };
    }
    if (best) session.mark(best.id);
    return best !== undefined;
  }

  protected override frame(dt: number): void {
    if (this.map) this.mapFrame(dt, this.map);
    else super.frame(dt);
    for (const g of [this.glows.mesh, this.streaks.mesh]) g.visible = !this.map;
    this.scenery(!this.map);
  }

  /** After the camera has moved, while glows and streaks are being filled. */
  protected override more(live: number, q: THREE.Quaternion): void {
    const { session } = this.opt;
    const { now, around } = session;
    this.settle(vec(now.position), around.seconds);
    const turn = this.stationTurn();
    const places = [[SortiePort.Hochwacht, around.hochwacht], [SortiePort.Depot, around.depot]] as const;
    for (const [port, at] of places) {
      const g = this.near[port];
      const p = vec(at);
      const d = p.length();
      g.visible = d < SEEN;
      g.quaternion.copy(turn);
      this.place(g, p);
      if (d > 4000 && d < 2_000_000) this.glows.dot(p, Math.min(d * 0.004, 9000), BEACON, 3, this.camera);
    }
    this.station.spin.rotation.y = now.ringRad;
    this.station.traffic(around.seconds);
    const lamp = this.lamps[2];
    lamp.position.set(24, 3.6, 0).applyQuaternion(q);
    lamp.target.position.set(90, 0, 0).applyQuaternion(q);
    // Dimmed close to a wall, or it would only dazzle.
    const wall = Math.min(...places.map(([port, at]) => this.port(port, vec(at)).distanceTo(lamp.position)));
    lamp.intensity *= THREE.MathUtils.clamp((wall / 45) ** 1.3, 0.035, 1);
    const here = vec(session.view.position);
    const rel = (p: Vector) => vec(p).sub(here);
    this.fleet.draw(now.ships, rel, (g, p) => this.place(g, p), this.glows, this.camera, this.time, live);
    for (const s of now.ships) {
      if (s.phase !== SortiePhase.Free || !s.defending) continue;
      this.defend(rel(s.position), new THREE.Quaternion(s.attitude.x, s.attitude.y, s.attitude.z, s.attitude.w), rel(s.defending), live);
    }
    if (now.heat > 0.004 && session.running) this.burn(now.heat, vec(now.velocity).normalize(), live);
  }

  protected override other(id: number): Body | undefined {
    return this.opt.session.now.ships.find((s) => s.id === id);
  }

  protected override wound(id: number, at: THREE.Vector3): void {
    this.fleet.hit(id, at);
  }

  private stationTurn(): THREE.Quaternion {
    const a = this.opt.session.now.stationAttitude;
    return new THREE.Quaternion(a.x, a.y, a.z, a.w);
  }

  /** Docking port of a station whose centre is at `at`. */
  private port(port: SortiePort, at: THREE.Vector3): THREE.Vector3 {
    return PORT_AT[port].clone().applyQuaternion(this.stationTurn()).add(at);
  }

  /** The Earth below, and the light that belongs to this place on the orbit. */
  private settle(position: THREE.Vector3, seconds: number): void {
    const far = position.length();
    const height = (far - this.opt.session.place.earthRadiusM) / 1000;
    this.sky.up.copy(position).divideScalar(far);
    this.sky.height = height;
    this.backdrop.place = { up: this.sky.up, height, seconds };
    const way = vec(this.opt.session.now.velocity);
    const right = way.cross(this.sky.up).normalize();
    this.orbitAxes.setFromRotationMatrix(new THREE.Matrix4()
      .makeBasis(this.sky.up.clone().cross(right), this.sky.up, right));
    const l = mixLight(sunHeight(this.backdrop.sun.value, this.sky.up, height));
    this.shades(l);
    // What metal reflects is costly to build: only when it would look different.
    const moved = this.litUp.angleTo(this.sky.up) > 0.2 || Math.abs(Math.log((height + 50) / (this.litHeight + 50))) > 0.25
      || Math.abs(l.earthPower - this.litPower) > 0.12;
    if (moved && this.time - this.litAt > (this.opt.session.warp > 1 ? 4 : 0.5)) {
      this.litUp.copy(this.sky.up);
      this.litHeight = height;
      this.litPower = l.earthPower;
      this.litAt = this.time;
      this.buildEnvironment(l, this.backdrop.sun.value.clone().normalize());
    }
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
    super.moveCamera(view, nose, thrust, dt);
    const { yaw, pitch, zoom } = this.look;
    const turned = new THREE.Quaternion();
    if (yaw || pitch) {
      turned.setFromAxisAngle(this.up, yaw)
        .multiply(new THREE.Quaternion().setFromAxisAngle(this.dir.clone().cross(this.up), pitch));
    }
    if (this.cam === "nose") {
      const a = view.attitude;
      const q = new THREE.Quaternion(a.x, a.y, a.z, a.w);
      this.camera.position.set(27.1, 0, 0).applyQuaternion(q);
      this.camera.up.copy(Y).applyQuaternion(q);
      this.camera.lookAt(X.clone().applyQuaternion(q).multiplyScalar(200).add(this.camera.position));
      this.camera.quaternion.premultiply(turned);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    } else if (yaw || pitch || zoom !== 1) {
      this.camera.position.multiplyScalar(zoom).applyQuaternion(turned);
      this.camera.quaternion.premultiply(turned);
    }
    if (!LOST.includes(this.opt.session.now.phase)) this.lostAt = this.time;
    else if (!yaw && !pitch && zoom === 1) this.lastRide();
    if (this.cam === "chase") this.keepOut();
    this.camera.updateMatrixWorld();
  }

  /** After the loss: back from the wreck, then a look at whoever did it. */
  private lastRide(): void {
    const { session } = this.opt;
    const t = this.time - this.lostAt;
    const { camera } = this;
    const by = session.fate && this.other(session.fate.by);
    const to = by && vec(by.position).sub(vec(session.view.position));
    camera.position.copy(this.dir).multiplyScalar(-90).addScaledVector(this.up, 34)
      .multiplyScalar(1.15 + 1.5 * (1 - Math.exp(-t / 2.5)));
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

  /** Brings the camera closer to the ship when it would be inside Hochwacht. */
  private keepOut(): void {
    const centre = vec(this.opt.session.around.hochwacht);
    if (centre.length() > 700) return;
    const back = this.stationTurn().invert();
    const eye = this.camera.position;
    const inside = (part: number) => {
      const p = eye.clone().multiplyScalar(part).sub(centre).applyQuaternion(back);
      const along = -p.x;
      const flat = Math.hypot(p.y, p.z);
      return (Math.abs(along) < 19 && Math.abs(flat - RING_M) < 12)
        || HOCHWACHT_DRUMS.some(([from, to, r]) => along > from && along < to && flat < r);
    };
    for (let i = 6; i <= 20; i++) {
      if (inside(i / 20)) {
        eye.multiplyScalar((i - 1) / 20);
        return;
      }
    }
  }

  protected override marked(id: number): boolean {
    return this.opt.session.marked.has(id);
  }

  protected override moreMarks(data: HudData): void {
    const { session } = this.opt;
    const { now, around } = session;
    const here = vec(session.view.position);
    // After the loss only the ship that did it
    const known = (id: number) => session.running || id === session.fate?.by;
    data.ships = now.ships.filter((s) => s.phase === SortiePhase.Free && known(s.id)).map((s) => {
      const p = vec(s.position).sub(here);
      return {
        mark: this.mark(p), name: session.nameOf(s.id), distance: p.length(), hull: s.hull, friend: s.friend,
        marked: this.marked(s.id), sheltered: s.sheltered,
      };
    });
    if (!session.running) return;
    const aim = session.lesson?.aim;
    if (aim) {
      data.places = [{ mark: this.mark(vec(aim).multiplyScalar(2500)), text: "Hierhin" }];
      return;
    }
    const at = this.port(now.goal, vec(now.goal === SortiePort.Depot ? around.depot : around.hochwacht));
    const d = now.approach.distanceM;
    // In a fight only what shoots matters.
    if (!now.threatened && d > 12) {
      const far = at.length() > 9000 ? at.setLength(9000) : at;
      data.places = [{ mark: this.mark(far), text: `${PORT_NAME[now.goal]} ${metres(d)}` }];
    }
  }

  protected override moreScope(s: Scope, map: (p: THREE.Vector3) => THREE.Vector3, turn: (v: THREE.Vector3) => THREE.Vector3,
    range: number): void {
    const { now, around } = this.opt.session;
    const axis = turn(X.clone().applyQuaternion(this.stationTurn()));
    for (const [port, centre] of [[SortiePort.Hochwacht, around.hochwacht], [SortiePort.Depot, around.depot]] as const) {
      const c = vec(centre);
      if (c.length() > range * 1.02) continue;
      const color = port === now.goal ? GOAL : LINE;
      const at = map(c);
      const gate = map(this.port(port, c));
      s.stalk(at, color);
      s.rod(at, gate, 0.03, color, 1.6);
      if (port === SortiePort.Hochwacht) {
        const side = Y.clone().cross(axis).normalize();
        const other = axis.clone().cross(side);
        const big = Math.max(0.09, map(c.clone().add(new THREE.Vector3(0, RING_M, 0))).distanceTo(at));
        let before: THREE.Vector3 | undefined;
        for (let k = 0; k <= 12; k++) {
          const a = (k / 12) * 2 * Math.PI + now.ringRad;
          const p = at.clone().addScaledVector(side, Math.cos(a) * big).addScaledVector(other, Math.sin(a) * big);
          if (before) s.rod(before, p, 0.008, color, 1.4);
          before = p;
        }
      } else s.dot(at, 0.05, color, 1.2);
    }
    const here = vec(this.opt.session.view.position);
    for (const x of now.ships) {
      if (x.phase !== SortiePhase.Free) continue;
      const nose = turn(X.clone().applyQuaternion(new THREE.Quaternion(x.attitude.x, x.attitude.y, x.attitude.z, x.attitude.w)));
      const at = map(vec(x.position).sub(here));
      const color = x.friend ? FRIEND : FOE;
      s.stalk(at, color);
      s.arrow(at, nose, 0.17, color, 1.8);
    }
    // Towards the Earth, so that nobody loses the ground.
    const down = turn(this.sky.up.clone().negate());
    s.arrow(down.setLength(0.97), down.clone(), 0.08, LINE, 1.2);
  }

  // --- the map ---------------------------------------------------------------------------

  private mapFrame(dt: number, map: { out: THREE.Vector3; pole: THREE.Vector3 }): void {
    const { session } = this.opt;
    const now = session.advance(dt);
    const { earthRadiusM } = session.place;
    this.orbit = session.orbit(POINTS);
    this.ship.visible = false;
    this.thrustGoal = 0;
    const wide = Math.min(1, this.camera.aspect);
    const reach = Math.max(earthRadiusM * 1.12, this.reachOf(this.orbit));
    const far = Math.min((reach * 2.75 * this.mapLook.zoom) / wide, earthRadiusM * 200);
    const pitch = THREE.MathUtils.clamp(0.75 - this.mapLook.pitch, -1.5, 1.5);
    const yaw = this.mapLook.yaw;
    const east = map.pole.clone().cross(map.out);
    const dir = map.out.clone().multiplyScalar(Math.cos(yaw) * Math.cos(pitch))
      .addScaledVector(east, Math.sin(yaw) * Math.cos(pitch)).addScaledVector(map.pole, Math.sin(pitch));
    // Far out the Earth is in the middle, close by the ship.
    const ship = vec(session.now.position);
    const close = 1 - THREE.MathUtils.smoothstep(this.mapLook.zoom, 0.15, 0.8);
    const eye = ship.clone().multiplyScalar(close).addScaledVector(dir, far);
    // Never under the ground
    if (eye.length() < earthRadiusM * 1.06) eye.setLength(earthRadiusM * 1.06);
    const above = eye.clone().normalize();
    this.camera.position.set(0, 0, 0);
    this.camera.up.copy(map.pole);
    // Room for the instruments below: the Earth a little higher.
    this.camera.fov = 45;
    this.camera.lookAt(dir.clone().negate());
    if (this.camera.aspect < 1) this.camera.rotateX(-0.1);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.backdrop.place = { up: above, height: (eye.length() - earthRadiusM) / 1000, seconds: session.around.seconds };
    this.shades({ ...LIGHTS.day, stars: 0.35 });
    const [w, h] = this.readyInk();
    drawOrbit(this.ink, w, h, { camera: this.camera, at: eye, scale: 1e-3, radius: earthRadiusM }, {
      orbit: this.orbit, ship: session.now.position, station: ship.clone().add(vec(session.now.hochwacht)),
      nose: X.clone().applyQuaternion(new THREE.Quaternion(now.attitude.x, now.attitude.y, now.attitude.z, now.attitude.w)),
      burnHeight: HOT_AIR,
    });
    this.scope.open(false, dt);
    this.opt.onFrame(now.view, now.events);
  }

  /** How far from the Earth's centre the map must show. */
  private reachOf(o: SortieOrbit): number {
    const { earthRadiusM } = this.opt.session.place;
    const here = vec(this.opt.session.now.position).length();
    return o.highM === undefined ? Math.max(here * 1.3, earthRadiusM * 2.5) : Math.min(o.highM + earthRadiusM, earthRadiusM * 60);
  }

  /** Shows or hides everything near the ship. */
  private scenery(on: boolean): void {
    if (!on) for (const g of Object.values(this.near)) g.visible = false;
    else this.ship.visible = this.opt.session.now.phase === SortiePhase.Free || this.opt.session.docked;
    this.dustOn = on;
  }

  protected override shadowArea() {
    const near = Math.min(vec(this.opt.session.around.hochwacht).length(), vec(this.opt.session.around.depot).length());
    return { at: this.ship.position, half: near < 260 ? 110 : 60 };
  }
}
