// The flight mode's picture (AP-11): ship, Hochwacht and Kontor in the core's station frame
// (x along the flight, y away from the Earth). Nothing here decides anything: positions come
// from the core through the flight session, this file only draws them.
import * as THREE from "three/webgpu";
import { exp, Fn, uv, vec3 } from "three/tsl";

import { type FlightState, FlightStation, FlightStatus, type Vector } from "@/core/pilot";
import type { FlightSession } from "@/flight/session";

import { buildDepot, buildStation, shipNozzles, type Station } from "./models";
import { type LightKey, LIGHTS, Stage, type StageOptions } from "./stage";

export type CameraKey = "chase" | "nose";

/** A mark on the screen in CSS pixels from its top left corner. */
export interface Mark {
  x: number;
  y: number;
  /** False when it lies outside the picture; x and y are then at the rim. */
  inside: boolean;
}

export interface FlightOptions extends StageOptions {
  session: FlightSession;
  light: LightKey;
  /** Whether the player has moved the camera away from its usual place. */
  onLook: (moved: boolean) => void;
  /** After every picture: where target port and direction of motion are on the screen; nothing
   *  while docked. */
  onMarks: (target: Mark | undefined, motion: Mark | undefined) => void;
}

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
/** The model has its nose along y, the core along x. */
const MODEL_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
const SPECKS = 170;
const SPECK_BOX = 130;

/** Closest and furthest view, as a share of the usual distance. */
const ZOOM: [number, number] = [0.55, 5];

export class FlightRenderer extends Stage {
  private station!: Station;
  private lightKey: LightKey = "day";
  /** Docking ports of Hochwacht and Kontor. */
  private readonly ports: THREE.Vector3[] = [];
  private camKey: CameraKey = "chase";
  /** Set by the player's fingers; stays until reset or until the camera changes. */
  private look = { yaw: 0, pitch: 0, zoom: 1 };
  private readonly camQ = new THREE.Quaternion();
  private camSet = false;
  private readonly specks = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.035), new THREE.MeshBasicMaterial({ color: "#9aa3b2" }), SPECKS);
  private readonly speckAt: THREE.Vector3[] = [];
  private readonly nozzles = shipNozzles();
  private puffs!: THREE.InstancedMesh;
  private readonly puffSize: number[] = this.nozzles.map(() => 0);
  private lastRate = new THREE.Vector3();

  constructor(host: HTMLElement, protected override readonly opt: FlightOptions) {
    super(host, opt);
    this.listen();
  }

  protected build(): void {
    const { session } = this.opt;
    this.station = buildStation(this.materials);
    this.station.group.rotation.z = Math.PI / 2; // port along -x
    const depot = buildDepot(this.materials);
    depot.position.copy(vec(session.scene.depot));
    depot.rotation.z = -Math.PI / 2; // port along +x
    this.scene.add(this.station.group, depot);
    // One floodlight at each station shines on whoever comes to dock.
    this.addLamp(new THREE.Vector3(-38, 7, 9), new THREE.Vector3(-90, 0, 0));
    this.addLamp(depot.position.clone().add(new THREE.Vector3(31, 6, 7)), depot.position.clone().add(new THREE.Vector3(80, 0, 0)));
    // The third is the ship's headlight; `frame` moves it.
    this.addLamp(new THREE.Vector3(), new THREE.Vector3());

    for (let i = 0; i < SPECKS; i++) {
      // Any even spread will do; irrational steps never line up.
      const f = (k: number) => ((i * k) % 1) * SPECK_BOX;
      this.speckAt.push(new THREE.Vector3(f(0.7548776662), f(0.5698402910), f(0.3819660113)));
    }
    this.specks.frustumCulled = false;
    this.scene.add(this.specks);
    this.buildPuffs();
    this.ports.push(new THREE.Vector3(-42.6, 0, 0), depot.position.clone().add(new THREE.Vector3(36.6, 0, 0)));
    this.lightKey = this.opt.light;
    this.light(LIGHTS[this.lightKey]);
  }

  /** Cold gas from the thrusters. */
  private buildPuffs(): void {
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    mat.colorNode = Fn(() => vec3(0.75, 0.87, 1).mul(exp(uv().y.oneMinus().mul(-3.2))).mul(0.55))();
    // Tip at the nozzle, opening along +y
    const cone = new THREE.CylinderGeometry(0.85, 0.1, 4.6, 14, 1, true);
    cone.translate(0, 2.3, 0);
    // v = 1 at the wide end; turn it round so that the gas is bright at the nozzle.
    const t = cone.getAttribute("uv");
    for (let i = 0; i < t.count; i++) t.setY(i, 1 - t.getY(i));
    this.puffs = new THREE.InstancedMesh(cone, mat, this.nozzles.length);
    this.puffs.frustumCulled = false;
    this.ship.add(this.puffs);
  }

  setLight(key: LightKey): void {
    if (!this.started) return;
    this.lightKey = key;
    this.time = 0; // Sun and ground start again where the light wants them
    this.light(LIGHTS[key]);
  }

  setCamera(key: CameraKey): void {
    if (key === this.camKey) return;
    this.camKey = key;
    this.camSet = false;
    this.resetLook();
    this.camera.fov = key === "nose" ? 62 : 45;
    this.fit();
  }

  /** Puts the camera back where it was at the start. */
  resetLook(): void {
    this.look = { yaw: 0, pitch: 0, zoom: 1 };
    this.opt.onLook(false);
  }

  private zoom(factor: number): void {
    this.look.zoom = THREE.MathUtils.clamp(this.look.zoom * factor, ...ZOOM);
    this.opt.onLook(true);
  }

  /** One finger looks around, two fingers or the wheel zoom. The view stays as it was left. */
  private listen(): void {
    const canvas = this.gl.domElement;
    const at = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...at.values()];
      return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (at.size === 2) return;
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      const before = at.size === 2 ? spread() : 0;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (before) this.zoom(before / spread());
      else if (dx || dy) {
        this.look.yaw -= dx * 0.006;
        this.look.pitch = THREE.MathUtils.clamp(this.look.pitch - dy * 0.006, -1.2, 1.2);
        this.opt.onLook(true);
      }
    });
    const up = (e: PointerEvent) => void at.delete(e.pointerId);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY, -100, 100) * 0.002));
    }, { passive: false });
  }

  protected frame(dt: number): void {
    const { session } = this.opt;
    const { state, position, attitude } = session.advance(dt);
    this.ship.position.copy(vec(position));
    const q = new THREE.Quaternion(attitude.x, attitude.y, attitude.z, attitude.w);
    this.ship.quaternion.copy(q).multiply(MODEL_TURN);
    const headlight = this.lamps[2];
    headlight.position.set(24, 3.6, 0).applyQuaternion(q).add(this.ship.position);
    headlight.target.position.set(90, 0, 0).applyQuaternion(q).add(this.ship.position);
    // Dimmed close to a wall, or it would only dazzle.
    const wall = Math.min(...this.ports.map((p) => p.distanceTo(headlight.position)));
    headlight.intensity = LIGHTS[this.lightKey].lamps * THREE.MathUtils.clamp((wall / 45) ** 1.3, 0.035, 1);
    this.station.spin.rotation.y = session.scene.ringRate * state.steps * session.scene.stepS;
    this.thrustGoal = state.burning ? 1 : 0;
    this.blow(state, dt);
    this.moveCamera(q, dt);
    this.moveSpecks();
    this.marks(state);
  }

  private moveCamera(q: THREE.Quaternion, dt: number): void {
    const nose = this.camKey === "nose";
    // The chase camera follows turns with a little delay, the nose camera is bolted on.
    if (!this.camSet || nose) this.camQ.copy(q);
    else this.camQ.slerp(q, 1 - Math.exp(-dt * 3.5));
    this.camSet = true;
    const turned = this.camQ.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.look.yaw))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.look.pitch));
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(turned);
    let from: THREE.Vector3;
    let ahead: THREE.Vector3;
    if (nose) {
      from = new THREE.Vector3(this.opt.session.scene.shipPortM + 0.05, 0, 0).applyQuaternion(q).add(this.ship.position);
      ahead = new THREE.Vector3(100, 0, 0).applyQuaternion(turned).add(from);
    } else {
      // A narrow screen needs more distance to show the same width.
      const wide = Math.min(1.3, this.camera.aspect);
      const far = (1 + 0.55 * Math.max(0, 1 - wide)) * this.look.zoom;
      from = new THREE.Vector3(-88 * far, 50 * far, 21 * far).applyQuaternion(turned).add(this.ship.position);
      // Upright, thumbs cover the lower third: aim lower, so that the ship moves up.
      ahead = new THREE.Vector3(26, wide < 1 ? -17 : -4, 0).applyQuaternion(turned).add(this.ship.position);
    }
    this.camera.up.copy(up);
    this.camera.position.copy(from);
    this.camera.lookAt(ahead);
    this.camera.updateMatrixWorld();
  }

  /** Motes that stay where they are, so that speed shows. The nearest copy of an endless
   *  pattern is drawn. */
  private moveSpecks(): void {
    const c = this.camera.position;
    const wrap = (v: number, at: number) => v + SPECK_BOX * Math.round((at - v) / SPECK_BOX);
    const m = new THREE.Matrix4();
    this.speckAt.forEach((p, i) =>
      this.specks.setMatrixAt(i, m.makeTranslation(wrap(p.x, c.x), wrap(p.y, c.y), wrap(p.z, c.z))));
    this.specks.instanceMatrix.needsUpdate = true;
  }

  /** Lights the nozzles that would give the thrust and turn of this moment. */
  private blow(state: FlightState, dt: number): void {
    const toModel = MODEL_TURN.clone().invert();
    const push = vec(state.push).applyQuaternion(toModel);
    const rate = vec(state.rate);
    const twist = rate.clone().sub(this.lastRate).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(5).applyQuaternion(toModel);
    this.lastRate = rate;
    const m = new THREE.Matrix4();
    const UP = new THREE.Vector3(0, 1, 0);
    this.nozzles.forEach(({ at, blow }, i) => {
      const force = blow.clone().negate();
      const arm = at.clone().cross(force).divideScalar(13);
      const want = force.dot(push) + arm.dot(twist);
      const goal = state.status === FlightStatus.Free && want > 0.12 ? Math.min(1, 0.45 + 0.55 * want) : 0;
      this.puffSize[i] += (goal - this.puffSize[i]) * Math.min(1, dt * 14);
      const s = this.puffSize[i] < 0.02 ? 0 : this.puffSize[i];
      this.puffs.setMatrixAt(i, m.compose(at, new THREE.Quaternion().setFromUnitVectors(UP, blow), new THREE.Vector3(s, s, s)));
    });
    this.puffs.instanceMatrix.needsUpdate = true;
  }

  private marks(state: FlightState): void {
    const port = this.ports[state.target === FlightStation.Depot ? 1 : 0];
    const v = vec(state.velocity);
    const motion = state.status === FlightStatus.Free && v.length() > 0.15
      ? this.mark(v.normalize().multiplyScalar(5000).add(this.camera.position)) : undefined;
    this.opt.onMarks(state.status === FlightStatus.Free ? this.mark(port) : undefined, motion);
  }

  private mark(p: THREE.Vector3): Mark {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const view = p.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const behind = view.z >= 0;
    const s = p.clone().project(this.camera);
    let x = behind ? -s.x : s.x;
    let y = behind ? -s.y : s.y;
    const inside = !behind && Math.abs(x) <= 1 && Math.abs(y) <= 0.95;
    if (!inside) {
      // Room for the label at the sides, for instruments above and thumbs below.
      const side = Math.max(0.3, 1 - 130 / w);
      // Right behind us, a mark in the middle would look like something ahead: to the side.
      const most = behind ? 0 : Math.max(Math.abs(x) / side, y > 0 ? y / 0.6 : -y / 0.2);
      x = most > 0 ? x / most : Math.sign(x || 1) * side;
      y = most > 0 ? y / most : THREE.MathUtils.clamp(y, -0.2, 0.6);
    }
    return { x: ((x + 1) * w) / 2, y: ((1 - y) * h) / 2, inside };
  }

  protected shadowArea() {
    return { at: this.ship.position, half: this.camKey === "nose" ? 45 : 75 };
  }

  override dispose(): void {
    this.specks.dispose();
    this.puffs?.dispose();
    super.dispose();
  }
}
