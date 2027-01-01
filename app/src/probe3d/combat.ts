// The picture of the trial fight (AP-15). The ship stays at the origin and everything else is
// drawn relative to it. Positions, hits and guidance come from the core; what is made up here
// is only for the eye: trails, sparks, blasts, single tracers, camera shake.
import * as THREE from "three/webgpu";

import { type CombatBody, type CombatEvent, CombatHappening, type CombatView, type Passing } from "@/core/combat";
import type { Vector } from "@/core/pilot";
import { ShipModel } from "@/core/sortie";
import { drawHud, type HudData, type HudMark, markFor, type Rim } from "@/combat/hud";
import type { FightSource } from "@/combat/session";

import { Batteries, type Gunner } from "./batteries";
import { Blasts } from "./blasts";
import { Glows, Streaks } from "./effects";
import { HOLO } from "./holo";
import { buildPod, buildSuit } from "./boarders";
import { type Flying, MissileLight } from "./missiles";
import { buildDrone, buildMissile } from "./models";
import { Puffs } from "./puffs";
import { Scope, type ScopeSpot } from "./scope";
import { axesFor, rangeText, squeeze, stepFor, toMap } from "./scope-scale";
import { lookOf, type ShipLook } from "./ships";
import { type LightKey, LIGHTS, MODEL_TURN, Stage, type StageOptions } from "./stage";
import { random } from "./textures";
import { leakPlumes, NO_LEAKS, ScarKit, Scars, shipOf } from "./scars";
import { Wrecks } from "./wreck";

export interface CombatOptions extends StageOptions {
  session: FightSource;
  light: LightKey;
  /** Canvas over the picture for marks and warnings. */
  overlay: HTMLCanvasElement;
  /** After every picture. */
  onFrame: (view: CombatView, events: readonly CombatEvent[]) => void;
}

/** A ship in the frame of the fight. */
export interface Body {
  position: Vector;
  velocity: Vector;
  attitude: { x: number; y: number; z: number; w: number };
  rate: Vector;
  model?: ShipModel;
}

/** Ships that can lie in pieces at once. */
const WRECKS = 3;

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
const X = new THREE.Vector3(1, 0, 0);
const FLAME = new THREE.Color(1, 0.62, 0.3);
const HOT = new THREE.Color(1, 0.85, 0.6);
const ICE = new THREE.Color(0.62, 0.8, 1);
const RED = new THREE.Color(1, 0.25, 0.12);
const OWN = new THREE.Color(0.45, 1, 0.75);
const GAS = new THREE.Color(0.82, 0.9, 1);
const SCOPE_RED = new THREE.Color(HOLO.warn);
const SCOPE_BLUE = new THREE.Color(HOLO.line);
/** The turn from (ahead, up, right) to the map's (right, up, towards the viewer). */
const MAP_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
/** Things further away than this are drawn closer and smaller: they keep their place in the picture. */
const FAR = 9000;

interface Spark {
  at: THREE.Vector3; // in the fight's frame
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  grow: number;
  color: THREE.Color;
  power: number;
}

export class CombatRenderer extends Stage {
  protected puffs?: Puffs;
  protected readonly glows = new Glows(1500);
  protected readonly streaks = new Streaks(2200);
  private readonly blasts = new Blasts();
  private wrecks!: Wrecks;
  /** What hits have left on the ships, and on the own one. */
  protected scarring!: ScarKit;
  private scars?: Scars;
  private leaks?: ReturnType<typeof leakPlumes>;
  /** Hull of the ship in the last picture. */
  private hull?: number;
  private readonly sparks: Spark[] = [];
  private batteries!: Batteries;
  private readonly missiles = new MissileLight();
  /** Missiles that were there in the last picture. */
  private known = new Set<number>();
  /** Missiles and drones by their number, and the copies nobody needs right now, by what they are copies of. */
  private readonly models = new Map<number, { g: THREE.Group; of: THREE.Group }>();
  private readonly spare = new Map<THREE.Group, THREE.Group[]>();
  private missileModel!: THREE.Group;
  private droneModel!: THREE.Group;
  protected podModel!: THREE.Group;
  protected suitModel!: THREE.Group;
  /** The pod in which the player is: seen from inside. */
  protected riding?: number;
  private readonly rnd = random(4711);
  protected shake = 0;
  private pain = 0;
  private blast = 0;
  private readonly flash = new THREE.PointLight("#ffb070", 0, 900, 1.4);
  protected readonly dir = new THREE.Vector3(1, 0, 0);
  protected readonly up = new THREE.Vector3(0, 1, 0);
  private lag = new THREE.Vector3();
  private fov = 60;
  /** The camera is where it belongs; unset it goes there at once instead of gliding. */
  protected placed = false;
  /** Ahead along the orbit, up away from the Earth. */
  protected readonly orbitAxes = new THREE.Quaternion();
  /** Draw the circle where the nose points. */
  protected sighted = true;
  protected readonly scope = new Scope();
  private spot?: ScopeSpot;
  protected readonly ink: CanvasRenderingContext2D;

  constructor(host: HTMLElement, protected override readonly opt: CombatOptions) {
    super(host, opt);
    this.ink = opt.overlay.getContext("2d")!;
  }

  protected build(): void {
    this.missileModel = buildMissile(this.materials);
    this.droneModel = buildDrone(this.materials);
    this.podModel = buildPod(this.materials);
    this.suitModel = buildSuit(this.materials);
    this.puffs = new Puffs(this.look);
    this.ship.add(this.puffs.plumes.mesh);
    this.wrecks = new Wrecks(this.materials, this.yard, WRECKS);
    this.scarring = new ScarKit(this.materials);
    this.scars = new Scars(this.scarring, shipOf(this.look, this.body!));
    this.leaks = leakPlumes(this.look);
    this.ship.add(this.scars.group, this.leaks.mesh);
    const { gunSpeedMPerS, gunSpreadRad } = this.opt.session.scene;
    this.batteries = new Batteries(this.materials, this.rnd, gunSpeedMPerS, gunSpreadRad);
    this.gases.push(this.puffs.plumes, this.leaks, this.blasts, this.missiles.plumes);
    this.scene.add(this.blasts.mesh, this.wrecks.group, this.missiles.plumes.mesh, ...this.batteries.groups);
    this.scene.add(this.glows.mesh, this.streaks.mesh, this.flash);
    this.light(LIGHTS[this.opt.light]);
    this.soon.add(this.blasts.mesh, this.wrecks.metal, this.missiles.plumes.mesh, ...this.batteries.groups);
    this.expect(this.look);
    this.readyGas();
  }

  /** Pieces of such a ship may be needed at any time. */
  protected expect(look: ShipLook): void {
    this.soon.add(...this.wrecks.prepare(look));
  }

  /** What may come out of the own ship. */
  private readyGas(): void {
    const marks = this.scarring.prepare(shipOf(this.look, this.body!));
    for (const o of marks) o.visible = false;
    this.scene.add(...marks);
    this.soon.add(...marks, this.leaks!.mesh, this.puffs!.plumes.mesh);
  }

  protected override dress(look: ShipLook): void {
    super.dress(look);
    this.puffs?.dress(look);
    if (!this.scars) return;
    this.scars.dress(shipOf(look, this.body!));
    this.expect(look);
    this.readyGas();
    this.leaks?.place(NO_LEAKS, look.hole);
    this.hull = undefined;
  }

  /** Where the hologram map stands; undefined switches it off. */
  setScope(spot: ScopeSpot | undefined): void {
    this.spot = spot;
  }

  protected scopeSpot(): ScopeSpot | undefined {
    return this.spot;
  }

  private drawScope(view: CombatView, rel: (b: CombatBody) => THREE.Vector3, q: THREE.Quaternion, dt: number): void {
    const s = this.scope;
    s.setSpot(this.scopeSpot());
    if (!s.open(this.manned, dt)) return;
    const range = stepFor(this.spot?.zoom ?? 0);
    const reach = (m: number) => squeeze(m, range, Math.min(350, range * 0.07));
    const axes = axesFor(this.spot?.axes ?? "ship", q, vec(view.eclipticNorth), this.orbitAxes);
    const back = axes.clone().invert();
    const own = back.clone().multiply(q);
    s.setShip(toMap(X.clone().applyQuaternion(own)), toMap(new THREE.Vector3(0, 1, 0).applyQuaternion(own)));
    // The guns' reach turns with the ship. Too big for the map: only the blind cone would be left of it.
    const { defenceRangeM: guns, blindAngleRad } = this.opt.session.scene;
    s.setGuns(guns < range ? reach(guns) : undefined, blindAngleRad, MAP_TURN.clone().multiply(own).multiply(MAP_TURN.clone().invert()));
    const map = (p: THREE.Vector3) => {
      const m = toMap(p.clone().applyQuaternion(back));
      return m.setLength(reach(m.length()));
    };
    s.begin(rangeText(range));
    const way = map(vec(view.velocity).multiplyScalar(5));
    if (view.speedMPerS > 2) s.rod(new THREE.Vector3(), way, 0.012, SCOPE_BLUE, 1.6);
    for (const m of view.missiles) {
      if (m.pod || m.suit) continue;
      const p = rel(m);
      const at = map(p);
      // Those that have us beat faster the closer they are.
      const beat = m.flag ? 0.75 + 0.5 * Math.sin(this.time * (m.timeToGoS !== undefined && m.timeToGoS < 2.5 ? 26 : 10)) : 0.35;
      const v = toMap(vec(m.velocity).sub(vec(view.velocity)).applyQuaternion(back));
      s.stalk(at, SCOPE_RED);
      s.arrow(at, v.lengthSq() > 1 ? v : new THREE.Vector3(0, 0, -1), 0.1, SCOPE_RED, 1 + beat);
      if (m.flag) s.rod(at, map(p.addScaledVector(vec(m.velocity).sub(vec(view.velocity)), 1.2)), 0.006, SCOPE_RED, 0.8);
    }
    for (const d of view.drones) {
      const at = map(rel(d));
      s.stalk(at, SCOPE_BLUE);
      s.arrow(at, toMap(vec(d.nose).applyQuaternion(back)), 0.15, ICE, 1.6);
    }
    for (const d of view.decoys) s.dot(map(rel(d)), 0.03 + 0.012 * Math.sin(this.time * 40 + d.id), HOT, 1.6);
    for (const m of view.own) {
      if (m.pod || m.suit) continue;
      const at = map(rel(m));
      s.arrow(at, toMap(vec(m.velocity).sub(vec(view.velocity)).applyQuaternion(back)), 0.08, OWN, 1.6);
    }
    this.moreScope(s, map, (v) => toMap(v.clone().applyQuaternion(back)), range);
    s.end(this.ink);
  }

  /** Further things on the hologram map. `map` places a point given from the ship, `turn` only turns. */
  protected moreScope(_s: Scope, _map: (p: THREE.Vector3) => THREE.Vector3, _turn: (v: THREE.Vector3) => THREE.Vector3,
    _range: number): void {}

  setLight(key: LightKey): void {
    if (this.started) this.light(LIGHTS[key]);
  }

  /** Whether somebody needs the hologram. */
  protected get manned(): boolean {
    return this.opt.session.running;
  }

  /** Whether time passes for everybody else. */
  protected get flowing(): boolean {
    return this.opt.session.running;
  }

  protected frame(dt: number): void {
    const now = this.opt.session.advance(dt);
    const { view } = now;
    const here = vec(now.position);
    const q = new THREE.Quaternion(now.attitude.x, now.attitude.y, now.attitude.z, now.attitude.w);
    const nose = X.clone().applyQuaternion(q);
    const v = vec(view.velocity);
    const lost = view.hull <= 0;
    const live = this.flowing ? dt : 0;
    this.ship.visible = !lost;
    this.ship.quaternion.copy(q).multiply(MODEL_TURN);
    const thrust = vec(view.thrust);
    this.thrustGoal = view.engineMPerS2 / this.look.enginePush;
    this.dead = view.damage.engines;
    this.puffs?.update(new THREE.Vector3(thrust.x - view.engineMPerS2, thrust.y, thrust.z), vec(view.rate),
      this.opt.session.running, dt, view.damage.jets);

    for (const e of now.events) this.happen(e, view);
    if (lost && this.hull !== undefined && this.hull > 0) this.fallApart(view, this.look);
    // Another ship, somewhere else
    if (!lost && this.hull === 0) this.clearSparks();
    this.scarring.begin(this.time);
    const scars = this.scars!;
    scars.fit(view.worn.find((w) => w.id === view.id)?.version ?? 0, () => this.opt.session.scars(view.id));
    scars.blow(this.leaks!, this.look, view.damage, lost, dt);
    this.hull = Math.max(0, view.hull);
    this.moveCamera(view, nose, thrust, dt);

    this.glows.begin();
    this.streaks.begin();
    /** Relative to the ship, at the moment of the picture. */
    const rel = (b: CombatBody) => vec(b.position).addScaledVector(vec(b.velocity), -now.ahead).sub(here);
    this.batteries.begin();
    this.drawMissiles(view, rel, here, live);
    this.drawDrones(view, rel);
    for (const r of view.rounds) {
      // The rounds of a ship's point defence are drawn as streams, splinters not at all. Drones have only one light turret.
      if (!r.shell) {
        if (r.by === 0) this.streaks.line(rel(r), vec(r.velocity).sub(v).multiplyScalar(1 / 60), 0.2, RED, 5);
        continue;
      }
      // As seen from the moving ship: a streak along its way of the last 1/40 s.
      const p = rel(r);
      const way = vec(r.velocity).sub(v).multiplyScalar(1 / 40);
      this.streaks.line(p, way, r.flag ? 0.28 : 0.42, r.flag ? ICE : RED, r.flag ? 5 : 9);
    }
    for (const d of view.decoys) {
      const p = rel(d);
      const beat = 0.8 + 0.2 * Math.sin(this.time * 47 + d.id);
      this.glows.dot(p, 26 * beat, HOT, 7, this.camera);
      if (live && this.rnd() < 0.7) this.spark(p.add(here), vec(d.velocity), 14, 0.7, 3, FLAME, 2);
    }
    if (!lost) scars.glow(new THREE.Vector3(), this.ship.quaternion, this.glows, this.camera, this.time);
    // What burns goes on burning when the clock stands after the end.
    const after = live || Math.min(dt, 0.05);
    this.wrecks.update(here, after, this.time, this.glows, this.camera, (g, p) => this.place(g, p),
      (at, w) => this.explode(at, w, 1.3));
    this.blasts.update(here, this.camera, after);
    this.more(live, q);
    if (!lost) this.arm({ id: view.id, look: this.look, at: new THREE.Vector3(), place: here, velocity: v, q, guns: view.guns, own: true }, live);
    this.batteries.end(here, v, live, this.streaks, this.camera);
    this.drawSparks(here, v, live);
    this.glows.end();
    this.streaks.end();

    this.blast = Math.max(0, this.blast - dt * 3);
    this.flash.intensity = this.blast * 30000;
    this.pain = Math.max(0, this.pain - dt * 1.2);
    this.drawMarks(view, rel, nose);
    this.drawScope(view, rel, q, dt);
    this.opt.onFrame(view, now.events);
  }

  // --- things ----------------------------------------------------------------------------

  /** The model for a thing with this number. */
  protected model(id: number, of: THREE.Group): THREE.Group {
    let m = this.models.get(id);
    if (!m) {
      let g = this.spare.get(of)?.pop();
      if (!g) this.scene.add(g = of.clone());
      g.visible = true;
      this.models.set(id, m = { g, of });
    }
    return m.g;
  }

  /** Puts far things inside the camera's range without changing how they look. */
  protected place(g: THREE.Object3D, p: THREE.Vector3): void {
    const d = p.length();
    const k = d > FAR ? FAR / d : 1;
    g.position.copy(p).multiplyScalar(k);
    g.scale.setScalar(k);
  }

  /** All guided missiles, whoever sent them. */
  private drawMissiles(view: CombatView, rel: (b: CombatBody) => THREE.Vector3, here: THREE.Vector3, live: number): void {
    const all: Flying[] = [...view.missiles, ...view.own].filter((m) => !m.pod && !m.suit).map((body) => ({ body, at: rel(body), nose: vec(body.nose) }));
    for (const { body, at, nose } of all) {
      const g = this.model(body.id, this.missileModel);
      this.place(g, at);
      g.quaternion.setFromUnitVectors(X, nose);
      if (!this.known.has(body.id) && body.ageS < 1) this.launched(body, view);
    }
    this.known = new Set(all.map((m) => m.body.id));
    this.missiles.draw([...all, ...this.afloat(view)], here, live, this.glows, this.streaks, this.camera);
    this.sweep(view);
  }

  /** A missile has left a ship: the lid of its tube flies open and the gas that threw it out follows. */
  private launched(m: CombatBody, view: CombatView): void {
    const ship = m.by === view.id ? view : this.other(m.by);
    if (!ship) return;
    const look = m.by === view.id ? this.look : lookOf("model" in ship && ship.model !== undefined ? ship.model : ShipModel.Kestrel);
    const a = ship.attitude;
    const q = new THREE.Quaternion(a.x, a.y, a.z, a.w);
    const v = vec(ship.velocity);
    const middle = vec(ship.position);
    const from = vec(m.position).addScaledVector(vec(m.velocity).sub(v), -m.ageS).sub(middle).applyQuaternion(q.clone().invert());
    const tube = this.batteries.fire({ id: m.by, look }, from);
    if (!tube) return;
    const out = tube.out.clone().applyQuaternion(q);
    const at = tube.at.clone().applyQuaternion(q).add(middle);
    for (let i = 0; i < 16; i++) {
      this.spark(at, v.clone().addScaledVector(out, 10 + 22 * this.rnd()), 9, 0.9, 1.1, GAS, 0.32, 7);
    }
  }

  /** The turrets and tubes of a ship. */
  protected arm(ship: Gunner, live: number): void {
    this.batteries.draw(ship, live, this.glows, this.camera);
  }

  /** Further light for this picture: `glows` and `streaks` are being filled. */
  protected more(_live: number, _q: THREE.Quaternion): void {}

  private drawDrones(view: CombatView, rel: (b: CombatBody) => THREE.Vector3): void {
    for (const d of view.drones) {
      const p = rel(d);
      const g = this.model(d.id, this.droneModel);
      this.place(g, p);
      const n = vec(d.nose);
      g.quaternion.setFromUnitVectors(X, n);
      this.glows.dot(p.clone().addScaledVector(n, -14), Math.max(12, p.length() * 0.012), ICE, 4, this.camera);
    }
    this.sweep(view);
  }

  /** Pods and suits that hold on to a hull: they stay although they fly no more. */
  protected get held(): readonly number[] {
    return [];
  }

  /** Pods and suits on their way whose engines are to be seen. */
  protected afloat(_view: CombatView): Flying[] {
    return [];
  }

  /** Takes away what is gone. */
  private sweep(view: CombatView): void {
    const there = new Set([...[...view.missiles, ...view.drones, ...view.own].map((b) => b.id), ...this.held]);
    for (const [id, { g, of }] of this.models) {
      if (there.has(id)) continue;
      g.visible = false;
      this.models.delete(id);
      const spare = this.spare.get(of);
      if (spare) spare.push(g);
      else this.spare.set(of, [g]);
    }
  }

  // --- blasts ----------------------------------------------------------------------------

  private spark(at: THREE.Vector3, v: THREE.Vector3, spread: number, life: number, size: number, color: THREE.Color,
    power: number, grow = 0): void {
    if (this.sparks.length > 900) this.sparks.shift();
    const dir = new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize();
    this.sparks.push({
      at: at.clone(), v: dir.multiplyScalar(spread * (0.3 + 0.7 * this.rnd())).add(v), age: 0,
      life: life * (0.6 + 0.6 * this.rnd()), size, grow, color, power,
    });
  }

  /** In a vacuum a blast is a flash and a shell of gas and splinters flying straight on. */
  protected explode(at: THREE.Vector3, v: THREE.Vector3, size: number): void {
    this.spark(at, v, 0, 0.3, 30 * size, HOT, 9, 50 * size);
    for (let i = 0; i < 46 * size; i++) this.spark(at, v, 85 * size, 1.5, 1.6 + this.rnd() * 1.8, i % 3 ? FLAME : HOT, 6);
    this.blasts.add(at, v, 46 + 26 * size, 1.1 + 0.7 * size, 1.1 + 0.5 * size, this.rnd());
    this.wrecks.shed(at, v, Math.round(7 * size), 24 * size, 0.7);
    // Bright near by; in the ship it is felt when splinters patter against the hull.
    const near = 1 - at.distanceTo(vec(this.opt.session.view.position)) / 500;
    if (near <= 0) return;
    this.shake = Math.max(this.shake, 0.22 * size * near);
    if (this.blast > 0.5 * size) return;
    this.blast = Math.min(1.5, 0.5 * size);
    this.flash.position.copy(at).sub(vec(this.opt.session.view.position));
  }

  /** A ship is lost: the reactor goes, a fast thin shell and a slow thick one, and its parts drift off. */
  protected fallApart(ship: Body, look: ShipLook): void {
    const at = vec(ship.position);
    const v = vec(ship.velocity);
    const q = new THREE.Quaternion(ship.attitude.x, ship.attitude.y, ship.attitude.z, ship.attitude.w);
    const big = look.blast;
    this.explode(at, v, 3 * Math.sqrt(big));
    this.blasts.add(at, v, 240 * big, 2.2 * Math.sqrt(big), 1.1, this.rnd());
    this.blasts.add(at, v, 34 * big, 6, 2.2, this.rnd());
    this.wrecks.begin(look, at, v, q, vec(ship.rate));
  }

  /** Another ship by its number. */
  protected other(_id: number): Body | undefined {
    return undefined;
  }

  private happen(e: CombatEvent, view: CombatView): void {
    const at = vec(e.at);
    const ours = e.to === view.id;
    const ship = ours ? view : this.other(e.to);
    const v = vec((ship ?? view).velocity);
    switch (e.what) {
      case CombatHappening.MissileHit:
        this.explode(at, v, 1.5);
        if (ours) this.shake = this.pain = 1;
        break;
      case CombatHappening.RoundHit:
        for (let i = 0; i < 9; i++) this.spark(at, v, 45, 0.5, 1.4, HOT, 6);
        if (this.rnd() < 0.5) this.wrecks.shed(at, v, 1, 18, 0.5);
        if (ours) {
          this.shake = Math.max(this.shake, 0.25);
          this.pain = Math.max(this.pain, 0.3);
        }
        break;
      case CombatHappening.Rammed:
        for (let i = 0; i < 40; i++) this.spark(at, v, 35, 0.9, 1.8, i % 3 ? FLAME : HOT, 6);
        this.wrecks.shed(at, v, 14, 14, 1);
        if (ours) {
          this.shake = 0.8;
          this.pain = Math.max(this.pain, 0.6);
        }
        break;
      case CombatHappening.MissileDown:
        this.explode(at, v.multiplyScalar(0.5), 1);
        break;
      case CombatHappening.Decoyed:
        this.explode(at, v.multiplyScalar(0.8), 1);
        break;
      case CombatHappening.ShipDown:
        // The own one falls apart once its hull is gone in the picture.
        if (!ours && ship) this.fallApart(ship, lookOf("model" in ship && ship.model !== undefined ? ship.model : ShipModel.Kestrel));
        else if (!ours) {
          // A civil vessel: its own wreck nobody has built, but there is enough to fly about.
          this.explode(at, v, 3.5);
          this.blasts.add(at, v, 180, 3, 1.4, this.rnd());
          this.wrecks.shed(at, v, 40, 30, 1.3);
        }
        break;
      case CombatHappening.DroneDown:
        this.explode(at, v, 1.8);
        break;
      case CombatHappening.ReactorHit:
        // It ends with this; the ship falls apart in the next picture.
        if (ours) this.shake = this.pain = 1;
        break;
      case CombatHappening.JetOut:
      case CombatHappening.EngineOut:
      case CombatHappening.GunOut:
      case CombatHappening.TubeOut:
      case CombatHappening.TankHit:
      case CombatHappening.Breach:
        for (let i = 0; i < 16; i++) this.spark(at, v, 26, 0.8, 1.5, i % 3 ? FLAME : HOT, 6);
        this.wrecks.shed(at, v, 3, 9, 0.35);
        if (ours) {
          this.shake = Math.max(this.shake, 0.45);
          this.pain = Math.max(this.pain, 0.35);
        }
        break;
      case CombatHappening.Struck:
        for (let i = 0; i < 7; i++) this.spark(at, v, 40, 0.5, 2.2, HOT, 6);
        break;
      default:
    }
  }

  protected clearSparks(): void {
    this.sparks.length = 0;
    this.missiles.clear();
    this.batteries?.clear();
    this.blasts.clear();
    this.wrecks?.clear();
  }

  private drawSparks(here: THREE.Vector3, v: THREE.Vector3, live: number): void {
    // The last blast burns out even though the clock stands.
    const dt = live || 1 / 60;
    let keep = 0;
    for (const s of this.sparks) {
      s.age += dt;
      if (s.age > s.life) continue;
      s.at.addScaledVector(s.v, dt);
      const left = 1 - s.age / s.life;
      const p = s.at.clone().sub(here);
      if (s.grow === 0) {
        // Splinters glow as short lines along their way; right before the camera they would be beams.
        const near = THREE.MathUtils.smoothstep(p.distanceTo(this.camera.position), 12, 90);
        if (near > 0.02) this.streaks.line(p, s.v.clone().sub(v).multiplyScalar(0.05), Math.max(0.22 * s.size, p.length() * 0.0012), s.color, s.power * left * near);
      } else this.glows.dot(p, Math.max(s.size + s.grow * s.age, p.length() * 0.0022), s.color, s.power * left * left, this.camera);
      this.sparks[keep++] = s;
    }
    this.sparks.length = keep;
  }

  // --- camera and marks ------------------------------------------------------------------

  protected moveCamera(view: CombatView, nose: THREE.Vector3, thrust: THREE.Vector3, dt: number): void {
    const level = vec(view.up);
    // Turns the camera a little late, so that the ship swings in the picture.
    const k = this.placed ? 1 - Math.exp(-dt * 6.5) : 1;
    this.placed = true;
    this.dir.lerp(nose, k).normalize();
    this.up.lerp(level, k);
    this.up.addScaledVector(this.dir, -this.up.dot(this.dir)).normalize();
    const right = this.dir.clone().cross(this.up);
    // Pushed back by thrust, sideways by dodging.
    const wide = Math.min(1.3, this.camera.aspect);
    const far = 1 + 0.4 * Math.max(0, 1 - wide);
    const lag = new THREE.Vector3(Math.max(0, thrust.x) * 0.5, thrust.y * 0.34, thrust.z * 0.34);
    this.lag.lerp(lag, 1 - Math.exp(-dt * 3));
    const { back } = this.look;
    this.camera.position.copy(this.dir).multiplyScalar(-(74 * far + this.lag.x))
      .addScaledVector(this.up, 25 * far - this.lag.y).addScaledVector(right, -this.lag.z).multiplyScalar(back);
    const jolt = back * (this.shake * this.shake * 5 + (thrust.length() / 50) ** 2 * 0.22);
    const t = this.time;
    this.camera.position.addScaledVector(this.up, jolt * Math.sin(t * 61 + 1) * Math.sin(t * 37))
      .addScaledVector(right, jolt * Math.sin(t * 53) * Math.sin(t * 41 + 2));
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.camera.up.copy(this.up);
    this.camera.lookAt(this.dir.clone().multiplyScalar(400).addScaledVector(this.up, wide < 1 ? -135 : -35).multiplyScalar(back));
    const fov = (wide < 1 ? 66 : 56) + 12 * Math.max(0, thrust.x - 25) / 25;
    this.fov += (fov - this.fov) * (1 - Math.exp(-dt * 3.5));
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Where arrows to things outside the picture move, if not in the usual place. */
  protected rim?: Rim;

  protected mark(p: THREE.Vector3): HudMark {
    const behind = p.clone().applyMatrix4(this.camera.matrixWorldInverse).z >= 0;
    const s = p.clone().project(this.camera);
    return markFor(s.x, s.y, behind, this.host.clientWidth, this.host.clientHeight, this.rim);
  }

  /** What to draw about a drone if the player has chosen it. */
  protected chosen(_key: string, _p: Passing): { picked?: boolean; more?: string[] } {
    return {};
  }

  /** Whether the player has marked this drone. */
  protected marked(_id: number): boolean {
    return false;
  }

  protected moreMarks(_data: HudData): void {}

  /** Where the ship is going, and where it comes from, against the orbit. */
  private course(way: THREE.Vector3): HudData["course"] {
    return { ahead: this.mark(way.clone().multiplyScalar(2500)), back: this.mark(way.multiplyScalar(-2500)) };
  }

  /** Fits the canvas for marks to the picture; answers its size in CSS pixels. */
  protected readyInk(): [number, number] {
    const { overlay } = this.opt;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio)) {
      overlay.width = Math.round(w * ratio);
      overlay.height = Math.round(h * ratio);
    }
    this.ink.setTransform(ratio, 0, 0, ratio, 0, 0);
    return [w, h];
  }

  protected disc(): HudData["disc"] {
    const spot = this.scopeSpot();
    return spot && { x: spot.x, y: spot.y, r: spot.size / 2 };
  }

  private drawMarks(view: CombatView, rel: (b: CombatBody) => THREE.Vector3, nose: THREE.Vector3): void {
    const [w, h] = this.readyInk();
    if (!this.atHelm) {
      this.footMarks(w, h);
      return;
    }
    const on = this.opt.session.running;
    const data: HudData = {
      missiles: on ? view.missiles.filter((m) => !m.pod && !m.suit).map((m) => {
        const p = rel(m);
        return { mark: this.mark(p), timeS: m.timeToGoS, onUs: m.flag, distance: p.length() };
      }) : [],
      drones: on ? view.drones.map((d) => {
        const p = rel(d);
        return { mark: this.mark(p), distance: p.length(), armour: d.armour, marked: this.marked(d.id), passing: d.passing, ...this.chosen(`craft:drone-${d.id}`, d.passing!) };
      }) : [],
      course: on && view.speedMPerS > 5 ? this.course(vec(view.velocity).normalize()) : undefined,
      sight: on && this.sighted ? this.mark(nose.clone().multiplyScalar(2500)) : undefined,
      aim: on && view.aim ? { mark: this.mark(vec(view.aim.way).multiplyScalar(2500)), ready: view.aim.ready, chance: view.aim.chance } : undefined,
      own: on ? view.own.filter((m) => !m.pod && !m.suit).map((m) => ({ mark: this.mark(rel(m)), distance: rel(m).length() })) : undefined,
      disc: this.disc(),
      pain: this.pain,
    };
    this.moreMarks(data);
    drawHud(this.ink, w, h, data);
  }

  /** Instead of the marks for whoever flies. */
  protected footMarks(w: number, h: number): void {
    this.ink.clearRect(0, 0, w, h);
  }

  /** Marks are for whoever flies. */
  protected get atHelm(): boolean {
    return true;
  }

  protected shadowArea() {
    return { at: this.ship.position, half: 60 * this.look.back };
  }

  override dispose(): void {
    for (const p of [this.glows, this.streaks, this.wrecks, this.batteries, this.scarring]) p?.dispose();
    super.dispose();
  }
}
