// What hits have left on a hull (E-078): holes where it was hit, through which one sees the frames and what lies beneath,
// bent plates around them, soot, bare metal and dents, glowing until they have cooled. Where they are and how large comes
// from the core (sim::wear) and is the same for everybody.
//
// The model is not cut. A ship that has scars gets its surfaces in a second version whose shader looks up the scars in a
// small table and leaves out what is gone. Whole ships keep the plain surfaces and pay nothing.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  abs, attribute, dot, exp, float, Fn, fract, If, int, ivec2, length, Loop, materialColor, materialEmissive, materialMetalness, materialNormal,
  materialRoughness, max, mix, mx_noise_float, positionGeometry, positionLocal, property, renderGroup, sin, smoothstep, step, textureLoad,
  transformNormalToView, uniform, varying, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { type DamageView, ScarMark, type ScarView } from "@/core/combat";
import type { Vector } from "@/core/pilot";

import type { Glows } from "./effects";
import { coarse, forget } from "./kit";
import { buildPetals, type Materials } from "./models";
import { type Nozzle, Plumes } from "./plumes";
import type { ShipLook } from "./ships";
import { pitOf } from "./pit";
import { type P3, Skin } from "./skin";

/** As many as the core ever tells of one ship, and so many ships at once. */
const MOST = 24;
const SHIPS = 32;
/** Numbers of four for each scar. */
const WIDE = 3;
/** Smaller holes are only painted black: nothing is built behind them, and one would see the Earth through the whole ship. */
const TORN = 0.5;
/** Plates stand around so many of the biggest holes, and gas comes out of so many. */
const PETALS = 6;
const VENTS = 8;
/** The balls of the core lie so far off the plates at most, m. */
const REACH = 14;
/** The same for a station, whose outline in the core is rougher. */
const FAR_REACH = 60;
const EMBER = new THREE.Color(1, 0.36, 0.1);

const NOTHING = new THREE.Vector4();
const SAME = new THREE.Matrix4();

/** How hard gas still blows out of a hole after `age` seconds, 0 to 1: the tank behind it empties. */
export const leak = (age: number): number => (age > 45 ? 0 : Math.exp(-age / 14));

/** How hot a hole of radius `r` still is. Big ones cool slowly. */
const heatOf = (age: number, r: number): number => Math.exp(-age / (2 + 9 * r));

type Float = THREE.Node<"float">;
type Vec3 = THREE.Node<"vec3">;

/** Glowing metal: black, dark red, orange, nearly white. */
const ember = Fn(([heat]: [Float]) => {
  const red = vec3(1.1, 0.07, 0.012).mul(smoothstep(0.02, 0.4, heat));
  return mix(mix(red, vec3(3.2, 0.72, 0.08), smoothstep(0.35, 0.75, heat)), vec3(8, 5, 2.4), smoothstep(0.75, 1, heat));
});

/** What all scarred ships of a picture share. */
export class ScarKit {
  private readonly table = new Float32Array(4 * WIDE * MOST * SHIPS);
  private readonly picture = new THREE.DataTexture(this.table, WIDE * MOST, SHIPS, THREE.RGBAFormat, THREE.FloatType);
  private readonly free = Array.from({ length: SHIPS }, (_, i) => SHIPS - 1 - i);
  private readonly torn = new Map<THREE.Material, THREE.MeshStandardNodeMaterial>();
  private readonly time = uniform(0).setGroup(renderGroup);
  private readonly skins = new Map<unknown, Skin>();
  private readonly below: THREE.MeshStandardNodeMaterial;
  private petals?: THREE.Group;
  private pattern?: THREE.Group;

  constructor(private readonly materials: Materials) {
    this.picture.needsUpdate = true;
    this.below = this.inside();
  }

  get now(): number {
    return this.time.value;
  }

  /** Before the things of a picture are shown. Lamps blink and windows go on also where they are scarred. */
  begin(time: number): void {
    this.time.value = time;
    for (const [from, to] of this.torn) to.emissiveIntensity = (from as THREE.MeshStandardMaterial).emissiveIntensity;
  }

  take(): number | undefined {
    return this.free.pop();
  }

  give(row: number): void {
    this.free.push(row);
  }

  /** `cut`: those that really leave something out. */
  write(row: number, scars: readonly Placed[], cut: ReadonlySet<Placed>): void {
    const at = 4 * WIDE * MOST * row;
    scars.slice(0, MOST).forEach((s, i) => {
      this.table.set([...s.at, s.view.size, ...s.out, s.view.mark, s.born, s.seed, cut.has(s) ? 1 : 0, 0], at + 4 * WIDE * i);
    });
    this.picture.needsUpdate = true;
  }

  /** The row and the number of scars of the thing that is being drawn, and where its corners are on the hull. */
  private own() {
    const which = uniform(new THREE.Vector4()).onObjectUpdate(({ object }) => (object?.userData.torn as THREE.Vector4 | undefined) ?? NOTHING);
    const place = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }) => (object?.userData.onHull as THREE.Matrix4 | undefined) ?? SAME);
    return { which, place };
  }

  /** Goes through all scars near `p`; `each` gets the place against the middle, how far that is along the plate, and the rest. */
  private each(which: THREE.Node<"vec4">, p: Vec3, reach: (r: Float) => Float,
    each: (s: { d: Vec3; far: Float; r: Float; out: Vec3; mark: Float; age: Float; rag: Float; cut: Float }) => void): void {
    const row = int(which.x);
    Loop({ start: int(0), end: int(which.y), type: "int" }, ({ i }: { i: THREE.Node<"int"> }) => {
      const cell = (k: number) => textureLoad(this.picture, ivec2(i.mul(WIDE).add(k), row));
      const at = cell(0).toVar();
      const d = p.sub(at.xyz).toVar();
      const r = at.w;
      If(length(d).lessThan(reach(r)), () => {
        const how = cell(1).toVar();
        const more = cell(2).toVar();
        const up = dot(d, how.xyz);
        // A plate is thin: what lies above or below counts less than what lies beside.
        const flat = d.sub(how.xyz.mul(up.mul(0.55))).toVar();
        const seed = more.y;
        const rag = mx_noise_float(d.mul(float(2.1).div(r.add(0.15))).add(seed)).add(mx_noise_float(d.mul(float(6.3).div(r.add(0.15))).add(seed)).mul(0.45));
        each({ d: flat, far: length(flat).toVar(), r, out: how.xyz, mark: how.w, age: this.time.sub(more.x).max(0), rag: rag.toVar(), cut: more.z });
      });
    });
  }

  /** The same surface, but with scars. */
  scarred(from: THREE.Material): THREE.MeshStandardNodeMaterial {
    const known = this.torn.get(from);
    if (known) return known;
    const m = new THREE.MeshStandardNodeMaterial();
    const { id: _id, uuid: _uuid, type: _type, ...rest } = from as unknown as Record<string, unknown>;
    for (const [key, x] of Object.entries(rest)) if (key in m && !key.startsWith("_") && !key.startsWith("is")) (m as unknown as Record<string, unknown>)[key] = x;
    m.userData = {};
    const { which, place } = this.own();
    const p = varying(place.mul(vec4(positionLocal, 1)).xyz);
    const tilt = property("vec3", "scarTilt");
    /** How far inside a hole, m; soot, bare metal and heat, 0 to 1. */
    const all = Fn(() => {
      const gone = float(-1).toVar();
      const [soot, bare, heat] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
      const [lean, black] = [vec3(0).toVar(), float(0).toVar()];
      this.each(which, p, (r) => r.mul(4.5).add(0.5), ({ d, far, r, mark, age, rag, cut }) => {
        const side = d.div(far.max(0.001));
        const open = step(0.5, mark).mul(step(mark, 2.5));
        const pock = step(mark, 0.5);
        const dent = step(2.5, mark).mul(step(mark, 3.5));
        const burn = step(3.5, mark);
        // Inside of the ragged edge, m
        const within = r.mul(rag.mul(0.3).add(1)).sub(far).toVar();
        const beyond = within.negate().max(0).div(r).toVar();
        gone.assign(max(gone, mix(float(-1), within, open.mul(cut))));
        black.assign(max(black, smoothstep(0, 0.02, within).mul(open).mul(cut.oneMinus())));
        const rays = rag.mul(0.9).add(0.62).clamp(0, 1);
        soot.assign(max(soot, exp(beyond.mul(-1.6)).mul(rays).mul(open.mul(0.96).add(pock.mul(0.55))).add(
          smoothstep(1.7, 0.2, far.div(r)).mul(rag.mul(0.6).add(0.7)).mul(burn))));
        const chipped = smoothstep(0.34, 0.12, beyond.add(rag.mul(0.16)));
        // Scraped along one way, in long strokes
        const strokes = smoothstep(0.05, 0.35, mx_noise_float(vec3(d.x.mul(7), d.y.mul(0.8), d.z.mul(7))).add(float(1).sub(far.div(r)).mul(0.5)));
        bare.assign(max(bare, chipped.mul(open.add(pock)).add(strokes.mul(smoothstep(1.15, 0.5, far.div(r))).mul(dent))));
        const hot = exp(age.negate().div(r.mul(9).add(2)));
        heat.assign(max(heat, exp(beyond.mul(-6)).mul(hot).mul(open).add(smoothstep(0.75, 0.1, far.div(r)).mul(rag.mul(1.1).add(0.35).clamp(0, 1)).mul(hot).mul(0.3).mul(burn))));
        // The plate leans into the hole, and a dent is a bowl.
        const slope = exp(beyond.mul(-2.4)).mul(0.8).mul(open.add(pock)).add(sin(far.div(r).clamp(0, 1).mul(Math.PI)).mul(rag.mul(0.3).add(1)).mul(0.75).mul(dent));
        lean.subAssign(side.mul(slope));
      });
      tilt.assign(lean);
      return vec4(gone, max(soot.clamp(0, 1), black.mul(2)), bare.clamp(0, 1).mul(black.oneMinus()), heat.clamp(0, 1).mul(black.mul(0.7).oneMinus()));
    })();
    const [soot, bare, heat] = [all.y.min(1), all.z, all.w];
    /** Deep in a small hole. */
    const black = step(1.5, all.y);
    m.maskNode = all.x.lessThan(0);
    // No shadow is so sharp that one would see it, and it would have to look up all scars, too.
    m.maskShadowNode = float(1).greaterThan(0);
    const metal = mix(materialColor, vec3(0.34, 0.33, 0.32), bare.mul(0.85));
    m.colorNode = mix(metal, vec3(0.012, 0.011, 0.011), soot.mul(0.93)).mul(black.oneMinus());
    m.roughnessNode = mix(mix(materialRoughness, float(0.42), bare), float(0.95), soot);
    m.metalnessNode = mix(mix(materialMetalness, float(0.9), bare), float(0.1), soot).mul(black.oneMinus());
    m.emissiveNode = materialEmissive.mul(soot.oneMinus()).add(ember(heat));
    // The turn into the view also makes it 1 long, and of nothing it makes no number at all: a black hull.
    m.normalNode = materialNormal.add(transformNormalToView(tilt.add(1e-5)).mul(length(tilt))).normalize();
    this.torn.set(from, m);
    return m;
  }

  /** What lies under the holes (pit.ts): `pit` is how hot it was when, radius and seed. */
  private inside(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    const pit = uniform(new THREE.Vector4(-1e6, 1, 0, 0)).onObjectUpdate(({ object }) => (object?.userData.pit as THREE.Vector4 | undefined) ?? NOTHING);
    const p = positionGeometry;
    const frame = attribute<"float">("what", "float");
    const bar = (x: Float, every: number, wide: number) => smoothstep(wide, wide * 0.8, abs(fract(x.div(every)).sub(0.5)).mul(every));
    const dirt = mx_noise_float(p.mul(3.1).add(pit.z)).mul(0.35).add(0.75);
    const pipes = max(bar(p.x.add(p.z).add(sin(p.y.mul(0.9)).mul(0.2)), 0.55, 0.06), bar(p.y.add(sin(p.x.mul(1.3)).mul(0.15)), 0.8, 0.07));
    const kind = mix(vec3(0.3, 0.2, 0.09), vec3(0.2, 0.23, 0.26), step(0, sin(p.y.mul(2.3).add(pit.z))));
    m.colorNode = mix(mix(vec3(0.06, 0.06, 0.066), kind, pipes), vec3(0.34, 0.33, 0.31), frame).mul(dirt);
    m.roughnessNode = mix(float(0.85), float(0.5), frame);
    m.metalnessNode = mix(float(0.25), float(0.75), frame);
    const near = length(p).div(pit.y);
    const hot = exp(this.time.sub(pit.x).max(0).negate().div(pit.y.mul(16).add(3))).mul(exp(near.mul(-1.2)));
    const flicker = sin(this.time.mul(7).add(p.y.mul(3))).mul(sin(this.time.mul(17).add(p.x.mul(5)))).mul(0.15).add(0.85);
    m.emissiveNode = ember(hot.mul(flicker).mul(mx_noise_float(p.mul(4)).mul(0.5).add(0.9)).clamp(0, 1)).mul(0.7);
    return m;
  }

  /** The outside of a class of ships, once: to find places on it. */
  skin({ key, body, without }: Plated): Skin {
    const known = this.skins.get(key);
    if (known) return known;
    body.updateMatrixWorld(true);
    const back = body.matrixWorld.clone().invert();
    const forms: THREE.BufferGeometry[] = [];
    surfaces(body, without, (o) => {
      if (o.userData.fine || !this.numbers.has(whole(o))) return;
      const from = coarse(o.geometry as THREE.BufferGeometry);
      const g = new THREE.BufferGeometry();
      const turn = back.clone().multiply(o.matrixWorld);
      g.setAttribute("position", from.getAttribute("position").clone().applyMatrix4(turn));
      g.setIndex(from.index);
      forms.push(g);
    });
    const form = mergeGeometries(forms);
    const made = new Skin(form.getAttribute("position").array, form.index!.array);
    this.skins.set(key, made);
    return made;
  }

  private readonly numbers = { has: (m: THREE.Material) => (Object.values(this.materials) as THREE.Material[]).includes(m) };

  /** Plates bent by what came through, for a hole of radius 1 that looks along y. */
  plates(): THREE.Group {
    return (this.petals ??= buildPetals(this.materials)).clone();
  }

  /** What lies under a hole; nothing where one looks through. */
  pit(skin: Skin, { at, out, view, born, seed }: Placed): THREE.Mesh | undefined {
    const made = pitOf(skin, at, out, view.size, seed);
    if (!made) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(made.at, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(made.out, 3));
    g.setAttribute("what", new THREE.Float32BufferAttribute(made.what, 1));
    g.setIndex(made.index);
    const mesh = new THREE.Mesh(g, this.below);
    mesh.userData.pit = new THREE.Vector4(born, view.size, seed, 0);
    mesh.position.set(...at);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Everything that may be needed once somebody is hit, on tiny triangles: drawn once it is ready, and nothing stops. */
  prepare(plated: Plated): THREE.Object3D[] {
    this.skin(plated);
    const fresh: THREE.Object3D[] = [];
    const tiny = (m: THREE.Material, shade: boolean) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      g.setAttribute("what", new THREE.BufferAttribute(new Float32Array(3), 1));
      if (shade) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
      g.setIndex([0, 1, 2]);
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.castShadow = shade;
      mesh.frustumCulled = false;
      fresh.push(mesh);
    };
    surfaces(plated.body, plated.without, (o) => {
      const from = whole(o);
      if (from instanceof THREE.MeshStandardMaterial && !this.torn.has(from)) tiny(this.scarred(from), true);
    });
    if (!this.pattern) {
      tiny(this.below, false);
      this.pattern = this.plates();
      fresh.push(this.pattern);
    }
    return fresh;
  }

  dispose(): void {
    this.picture.dispose();
    for (const m of [...this.torn.values(), this.below]) m.dispose();
  }
}

/** The plain surface of a mesh, whatever it shows now. */
const whole = (o: THREE.Mesh): THREE.Material => (o.userData.whole as THREE.Material | undefined) ?? (o.material as THREE.Material);

/** Every mesh of a ship itself, without what was added to it and what stands for it from afar. */
function surfaces(o: THREE.Object3D, without: readonly THREE.Object3D[] | undefined, each: (o: THREE.Mesh) => void): void {
  if (o.userData.apart || o.userData.afar || without?.includes(o)) return;
  if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) each(o);
  for (const x of o.children) surfaces(x, without, each);
}

/** Something that can have scars. */
export interface Plated {
  /** The same for everything that looks the same. */
  key: unknown;
  body: THREE.Object3D;
  /** Parts that turn and have scars of their own. */
  without?: readonly THREE.Object3D[];
  /** From the axes of the core to those of the model. Without, as for ships: there the nose is x, in the model y. */
  axes?: THREE.Quaternion;
  /** Where the model stands in those axes. */
  stands?: THREE.Vector3;
}

/** A ship, with its look. */
export const shipOf = (look: ShipLook, body: THREE.Object3D): Plated => ({ key: look.model, body });

interface Placed {
  view: ScarView;
  /** On the plates of the model, and away from them. */
  at: P3;
  out: P3;
  /** When it was hit, by the clock of the picture. */
  born: number;
  seed: number;
}

const Y = new THREE.Vector3(0, 1, 0);

/** The scars of one thing. */
export class Scars {
  /** Belongs into its model. */
  readonly group = new THREE.Group();
  private on!: Plated;
  private version = 0;
  private row?: number;
  private readonly torn = new THREE.Vector4();
  private all: Placed[] = [];
  private bent: THREE.Group[] = [];
  /** What lies under the biggest holes. */
  private pits: { of: Placed; mesh?: THREE.Mesh }[] = [];
  /** Where gas may come out: by size the biggest holes. */
  private vents: Placed[] = [];

  constructor(private readonly kit: ScarKit, on: Plated) {
    this.group.userData.apart = true;
    this.dress(on);
  }

  /** Something else, still whole. */
  dress(on: Plated): void {
    if (this.on) this.heal();
    [this.on, this.version] = [on, 0];
  }

  /** The ship is as new. */
  private heal(): void {
    this.all = [];
    this.vents = [];
    for (const g of this.bent) forget(g);
    this.bent = [];
    this.dig([], undefined);
    if (this.row === undefined) return;
    this.kit.give(this.row);
    this.row = undefined;
    surfaces(this.on.body, this.on.without, (o) => {
      if (!o.userData.whole) return;
      o.material = o.userData.whole as THREE.Material;
      delete o.userData.whole;
    });
  }

  /** As the core tells it; `read` is only asked if something has changed. */
  fit(version: number, read: () => readonly ScarView[]): void {
    if (version === this.version) return;
    this.version = version;
    const now = read();
    if (now.length === 0) {
      this.heal();
      return;
    }
    this.row ??= this.kit.take();
    if (this.row === undefined) return;
    const skin = this.kit.skin(this.on);
    const known = this.all;
    this.all = now.flatMap((view) => this.place(view, known, skin) ?? []);
    this.torn.set(this.row, this.all.length, 0, 0);
    this.wear();
    const open = this.all.filter(({ view }) => view.mark === ScarMark.Hole || view.mark === ScarMark.Crater).sort((a, b) => b.view.size - a.view.size);
    this.vents = open.slice(0, VENTS - 2);
    const torn = open.filter(({ view }) => view.size >= TORN);
    this.kit.write(this.row, this.all, new Set(torn));
    this.bend(torn.slice(0, PETALS));
    this.dig(torn, skin);
  }

  /** Where it is on the plates that one sees. What has hardly moved stays where it was. */
  private place(view: ScarView, known: readonly Placed[], skin: Skin): Placed | undefined {
    const born = this.kit.now - view.ageS;
    const old = known.find((o) => o.view.mark === view.mark && Math.hypot(o.view.at.x - view.at.x, o.view.at.y - view.at.y, o.view.at.z - view.at.z) < 0.03);
    if (old) return { ...old, view, born };
    // The ship's axes are x nose, y up, z right; the model's nose y and top -x.
    const { axes, stands } = this.on;
    const turned = ({ x, y, z }: Vector): P3 => (axes ? [x, y, z] : [-y, x, z]);
    const [at, way] = [turned(view.at), turned(view.way)];
    // From the axis of the ship outwards: what comes out of it is looked for from outside, too.
    const away = !axes && (at[0] * way[0] + at[2] * way[2] > 0 || Math.abs(way[1]) > 0.9 && at[1] * way[1] > 0);
    const into: P3 = away ? [-way[0], -way[1], -way[2]] : way;
    const far = Math.hypot(at[0], at[2]);
    const middle: P3 = far > 0.5 ? [-at[0] / far, 0, -at[2] / far] : [0, -Math.sign(at[1]) || 1, 0];
    const put = (p: P3): P3 => (axes ? new THREE.Vector3(...p).applyQuaternion(axes).toArray() : p);
    const here = stands ? new THREE.Vector3(...put(at)).sub(stands).toArray() : put(at);
    const met = skin.meet(here, put(into), axes ? FAR_REACH : REACH) ?? skin.meet(here, put(middle), REACH);
    // Between the girders of a station a shot flies on; a hole in nothing would hang in space.
    if (!met && axes) return undefined;
    const seed = Math.abs(Math.sin(view.at.x * 12.9898 + view.at.y * 78.233 + view.at.z * 37.719) * 437.5) % 50;
    return { view, ...(met ?? { at, out: [-into[0], -into[1], -into[2]] }), born, seed };
  }

  /** Surfaces with scars instead of plain ones, where there are any near, also on meshes that have come since. */
  private wear(): void {
    const back = new THREE.Matrix4();
    this.on.body.updateMatrixWorld(true);
    back.copy(this.on.body.matrixWorld).invert();
    surfaces(this.on.body, this.on.without, (o) => {
      if (o.userData.whole) return;
      const from = o.material as THREE.Material;
      if (!(from instanceof THREE.MeshStandardMaterial)) return;
      const on = back.clone().multiply(o.matrixWorld);
      const form = o.geometry as THREE.BufferGeometry;
      if (!form.boundingBox) form.computeBoundingBox();
      const box = form.boundingBox!.clone().applyMatrix4(on);
      if (!this.all.some((s) => box.distanceToPoint(new THREE.Vector3(...s.at)) < 4.5 * s.view.size + 0.5)) return;
      o.userData.whole = from;
      o.userData.torn = this.torn;
      if (on.elements.some((x, i) => Math.abs(x - SAME.elements[i]) > 1e-4)) o.userData.onHull = on;
      o.material = this.kit.scarred(from);
    });
  }

  /** Only what has changed is built anew. */
  private dig(holes: readonly Placed[], skin: Skin | undefined): void {
    const same = (a: Placed, b: Placed) => a.at === b.at && Math.abs(a.view.size - b.view.size) < 0.02;
    const old = this.pits;
    this.pits = holes.map((of) => {
      const known = old.find((p) => same(p.of, of));
      if (known) {
        (known.mesh?.userData.pit as THREE.Vector4 | undefined)?.setX(of.born);
        return known;
      }
      const mesh = skin && this.kit.pit(skin, of);
      if (mesh) this.group.add(mesh);
      return { of, mesh };
    });
    for (const { mesh } of old.filter((p) => !this.pits.includes(p))) {
      if (!mesh) continue;
      forget(mesh);
      mesh.geometry.dispose();
    }
  }

  private bend(holes: readonly Placed[]): void {
    while (this.bent.length < holes.length) {
      const g = this.kit.plates();
      this.bent.push(g);
      this.group.add(g);
    }
    this.bent.forEach((g, i) => {
      g.visible = i < holes.length;
      if (!g.visible) return;
      const { at, out, view, seed } = holes[i];
      g.position.set(...at);
      g.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...out)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, seed));
      g.scale.setScalar(view.size);
    });
  }

  /** Lets gas out of the holes, and out of cabin and tanks if the core says so. */
  blow(gas: Plumes, { hole, vents }: ShipLook, damage: DamageView, lost: boolean, dt: number): void {
    const near = (spot: THREE.Vector3) => {
      const far = (p: Placed) => spot.distanceTo(new THREE.Vector3(...p.at));
      const best = [...this.vents].sort((a, b) => far(a) - far(b))[0];
      return best && far(best) < 20 ? best : undefined;
    };
    const strength: number[] = new Array<number>(VENTS).fill(0);
    const put = (i: number, at: THREE.Vector3, blow: THREE.Vector3, power: number) => {
      if (lost || power <= 0) return;
      strength[i] = power;
      gas.move(i, at.divideScalar(hole), blow);
    };
    this.vents.forEach((p, i) => {
      const power = leak(this.kit.now - p.born) * Math.min(1, p.view.size);
      put(i, new THREE.Vector3(...p.at), new THREE.Vector3(...p.out), power > 0.03 ? power : 0);
    });
    const [tank, cabin] = vents;
    for (const [i, spot, power] of [[VENTS - 2, tank, damage.leaking ? 0.5 : 0], [VENTS - 1, cabin, damage.breached ? 0.75 * damage.air : 0]] as const) {
      const hit = near(spot.at);
      put(i, hit ? new THREE.Vector3(...hit.at) : spot.at.clone(), hit ? new THREE.Vector3(...hit.out) : spot.blow.clone(), power);
    }
    gas.update((i) => strength[i], dt);
  }

  /** Light of what still glows. `p`, `q`: where the ship is, with the model's turn in `q`. */
  glow(p: THREE.Vector3, q: THREE.Quaternion, glows: Glows, camera: THREE.Camera, time: number): void {
    for (const { at, out, view, born, seed } of this.vents) {
      const heat = heatOf(this.kit.now - born, view.size);
      if (heat < 0.03) continue;
      const spot = new THREE.Vector3(...at).addScaledVector(new THREE.Vector3(...out), 0.5 * view.size).applyQuaternion(q).add(p);
      const beat = 0.75 + 0.25 * Math.sin(time * 9 + seed) * Math.sin(time * 23 + seed);
      glows.dot(spot, 3.4 * view.size, EMBER, 1.6 * heat * beat, camera);
    }
  }

  /** The same for a model that is in the picture as it is. */
  glowOn(body: THREE.Object3D, glows: Glows, camera: THREE.Camera, time: number): void {
    if (!this.vents.some((v) => heatOf(this.kit.now - v.born, v.view.size) >= 0.03)) return;
    body.updateWorldMatrix(true, false);
    const [p, q] = [new THREE.Vector3(), new THREE.Quaternion()];
    body.matrixWorld.decompose(p, q, new THREE.Vector3());
    this.glow(p, q, glows, camera, time);
  }

  /** It is gone. */
  dispose(): void {
    this.heal();
  }
}

/** Before anything is torn. */
export const NO_LEAKS: readonly Nozzle[] = Array.from({ length: VENTS }, () => ({ at: new THREE.Vector3(), blow: new THREE.Vector3(0, 1, 0) }));

/** The gas out of all holes of one ship; in the model's frame. */
export function leakPlumes(look: ShipLook): Plumes {
  const p = new Plumes(NO_LEAKS, {
    length: 38, spread: 0.55, focus: 15, throat: 0.5, power: 3, speed: 60, glow: "#ff8a4a", glowPower: 1.6, glowReach: 1.4,
  });
  p.place(NO_LEAKS, look.hole);
  return p;
}
