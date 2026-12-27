// The country on the inside of Tidewater's cylinder as one walks through it (E-068): all of the ground once around the axis,
// with ways, water, houses, trees and lamps, from the plan of the core (sim::country). One mesh for the ground, one stroke
// for all things of a kind; only what is close by is drawn finely. Ways and shores are worked out in every pixel, so they
// stay sharp before one's feet.
//
// Axes: those of the rooms (layout.ts), x along the ground around the axis, z along the axis. The ground is round: an
// unrolled place lies at the angle x / radius. The light is the tube in the axis: it comes from above everywhere.
import {
  attribute, cos, float, Fn, fract, fwidth, If, int, length, Loop, mix, normalGeometry, positionGeometry, positionLocal, positionView, positionWorld, renderGroup, select, sin, smoothstep,
  step, texture, transformNormalToView, uniform, uniformArray, uv, varying, vec2, vec3, vec4,
} from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

import { type CountryScene, countryOffWayM, FurnitureKind, quarterScene } from "@/core/sortie";

import { countryPicture, plan, plotAt, REACH, SHORE } from "../countryside";
import { Kit, type V3 } from "../kit";
import { qualityOf, type QualityKey } from "../quality";
import { noiseTexture, random } from "../textures";
import { MOONLIT } from "../tidewater";
import type { Board } from "./board";
import { FURNITURE, PILLAR, RAIL_AT, type RoomMat } from "./furniture";
import { PARK, rolled } from "./layout";

type F = THREE.Node<"float">;
type V2 = THREE.Node<"vec2">;
type Vec3 = THREE.Node<"vec3">;
type Vec4 = THREE.Node<"vec4">;

/** Light of the tube on the ground by day; between everything comes some of it back from the ground. */
const LIGHT = vec3(1.0, 0.95, 0.87).mul(1.32);
const AROUND = 0.36;
/** Air that lies between, and how far one sees through it, m. */
const AIR = vec3(0.6, 0.72, 0.8);
const CLEAR = 2300;
/** From here on trees are only a few surfaces, m. */
const MIDDLE = 110;
/** Before the player looks anew for what is near, they walk this far, m. */
const STEP = 3;
/** So wide is the piece of ground with single blades of grass around the player, m. */
const LAWN = 30;

/** Something of the plan at its unrolled place, x around the axis, z along it. */
interface Spot {
  kind: FurnitureKind;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  /** Always the same for the same thing, 0..1. */
  luck: number;
}

/** Copies of a thing drawn finely, moved to where the player is. */
interface Pool {
  kind: FurnitureKind;
  copies: THREE.Object3D[];
}

const hash = (p: Vec3 | V2) => fract(sin((p as V2).dot(vec2(12.9898, 78.233))).mul(43758.5453)) as unknown as F;

export class Country {
  readonly group = new THREE.Group();
  private readonly s: CountryScene = plan();
  private readonly g = quarterScene().groundM;
  private readonly day = uniform(1).setGroup(renderGroup);
  private readonly time = uniform(0).setGroup(renderGroup);
  /** The eyes in the axes of the country, and the unrolled place below them. */
  private readonly eye = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly under = uniform(new THREE.Vector2()).setGroup(renderGroup);
  private readonly picture = countryPicture();
  private readonly grain = noiseTexture(256);
  private readonly around: THREE.Node;
  private readonly along: THREE.Node;
  private readonly made: (THREE.Material | THREE.BufferGeometry | THREE.Texture)[] = [this.picture, this.grain];
  private readonly spots: Spot[];
  private readonly trees: Spot[];
  private readonly mid: THREE.InstancedBufferGeometry;
  private readonly far: THREE.InstancedBufferGeometry;
  private readonly pools: Pool[] = [];
  private readonly close = new THREE.Group();
  private readonly at = new THREE.Vector2(1e6, 0);

  constructor(quality: QualityKey, mats: Record<RoomMat, THREE.Material>, board: Board, glass: THREE.Material, private readonly feet: THREE.Node) {
    const { s } = this;
    const ways = (around: boolean) => uniformArray(s.ways.filter((w) => w.around === around).map((w) => new THREE.Vector4(w.atM, w.swayM, w.waveM, w.halfM)), "vec4");
    [this.around, this.along] = [ways(true), ways(false)];
    const rnd = random(691);
    // The core counts x along the axis; here that is -z.
    // What stands in the park at the middle spoke belongs to that room (rooms.ts).
    this.spots = s.things.filter((t) => Math.hypot(t.at.x, t.at.z) > PARK).map((t) => ({ kind: t.kind, x: t.at.z, z: -t.at.x, halfX: t.halfZM === 0 ? t.halfXM : t.halfZM, halfZ: t.halfZM === 0 ? 0 : t.halfXM, luck: rnd() }));
    this.trees = this.spots.filter((t) => t.kind === FurnitureKind.Tree);
    // The ground is seen flat: without it everything but the next few metres would be a blur.
    [this.picture.anisotropy, this.grain.anisotropy] = quality === "low" ? [4, 2] : [8, 4];
    this.ground();
    this.houses();
    this.lamps();
    [this.mid, this.far] = [this.crowns(1), this.crowns(0)];
    this.frame(glass);
    const { detail } = qualityOf(quality);
    this.lawn(Math.round(900 + 2200 * Math.min(1, detail)));
    this.near(mats, board, detail);
    this.group.traverse((o) => {
      o.frustumCulled = o.userData.culled === true;
    });
  }

  // --- What all materials share

  /** Colour of a surface that looks up as far as `up` says, in the light of the tube, with the air before it. */
  private lit(color: Vec3, up: F, glow?: Vec3): Vec4 {
    const light = LIGHT.mul(up.max(0).mul(1 - AROUND).add(AROUND)).mul(this.day);
    const far = length(positionView);
    const air = far.div(-CLEAR).exp().oneMinus();
    const seen = mix(color.mul(light), AIR.mul(this.day).mul(0.85), air) as Vec3;
    return vec4(glow ? seen.add(glow.mul(air.oneMinus())) : seen, 1) as unknown as Vec4;
  }

  private basic(color: Vec4, options: THREE.MaterialParameters = {}): THREE.MeshBasicNodeMaterial {
    const mat = new THREE.MeshBasicNodeMaterial(options);
    mat.colorNode = color;
    this.made.push(mat);
    return mat;
  }

  /** A point of a thing at an unrolled place, `p` from its foot: along the ground, up, along the axis. */
  private onto(x: F, z: F, p: Vec3): Vec3 {
    const a = x.div(this.g);
    const [c, s, r] = [cos(a), sin(a), float(this.g).sub(p.y)];
    return vec3(s.mul(r).add(c.mul(p.x)), float(this.g).sub(c.mul(r)).add(s.mul(p.x)), z.add(p.z)) as unknown as Vec3;
  }

  private turned(p: Vec3, angle: F): Vec3 {
    const [c, s] = [cos(angle), sin(angle)];
    return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))) as unknown as Vec3;
  }

  /** The direction of a surface, for the contact shadows. */
  private facing(mat: THREE.MeshBasicNodeMaterial, x: F, angle: F): void {
    const n = this.turned(normalGeometry as unknown as Vec3, angle);
    const a = x.div(this.g);
    mat.normalNode = varying(transformNormalToView(vec3(cos(a).mul(n.x).sub(sin(a).mul(n.y)), sin(a).mul(n.x).add(cos(a).mul(n.y)), n.z)));
  }

  /** To the edge of the nearest paved ground, m, as `sim::country::off_way` has it; `at` along the axis and around it, as
   *  the core counts. */
  private offWay(at: V2): F {
    return this.ways(at, false).x as unknown as F;
  }

  /** That, and how much the lamps beside it light the ground by night, as `lamps` puts them. */
  private ways(at: V2, lamps: boolean): V2 {
    const { plotXM, plotZM, roundM, plazaM } = this.s;
    const bow = (u: F): F => {
      const f = fract(u);
      return select(f.lessThan(0.5), f.mul(float(0.5).sub(f)), f.sub(0.5).mul(f.sub(1))).mul(16) as unknown as F;
    };
    const el = (all: THREE.Node, i: F) => (all as unknown as { element: (n: unknown) => Vec4 }).element(i.toInt());
    const [x, z] = [at.x, at.y];
    const k = x.div(plotXM).round().clamp(-3, 3);
    const w = el(this.around, k.add(3) as unknown as F).toVar();
    const one = x.sub(w.x).sub(w.y.mul(bow(z.div(w.z) as unknown as F))).abs().sub(w.w);
    const n = z.div(plotZM).round();
    const v = el(this.along, n.mod(12) as unknown as F).toVar();
    const two = z.sub(n.mul(plotZM)).sub(v.y.mul(bow(x.div(v.z) as unknown as F))).abs().sub(v.w);
    const quarter = roundM / 4;
    const spoke = length(vec2(x.sub(x.div(2 * plotXM).round().clamp(-1, 1).mul(2 * plotXM)), z.sub(z.div(quarter).round().mul(quarter))));
    // Around the middle spoke a round way, and one to the tables
    const middle = length(at);
    const t = at.sub(vec2(5, 5)).dot(vec2(0.683, 0.73)).clamp(0, 21);
    const inPark = middle.sub(23.7).abs().sub(1.1).min(length(at.sub(vec2(5, 5)).sub(vec2(0.683, 0.73).mul(t))).sub(0.8));
    const off = one.min(two).min(spoke.sub(plazaM)).min(inPark);
    if (!lamps) return vec2(off, 0) as unknown as V2;
    const pool = (along: F, across: F, way: Vec4, from: number, step: number): F => {
      const i = along.sub(from).div(step).floor();
      const t = i.add(0.5).mul(step).add(from) as unknown as F;
      const side = i.mod(2).mul(2).sub(1);
      const to = vec2(along.sub(t), across.sub(way.y.mul(bow(t.div(way.z) as unknown as F))).sub(side.mul(way.w.add(0.3))));
      return to.dot(to).div(-9).exp() as unknown as F;
    };
    const [a, b] = [this.row(true), this.row(false)];
    const shines = pool(z as unknown as F, x.sub(w.x) as unknown as F, w as unknown as Vec4, a.from, a.step).add(pool(x as unknown as F, z.sub(n.mul(plotZM)) as unknown as F, v as unknown as Vec4, b.from, b.step));
    return vec2(off, shines) as unknown as V2;
  }

  /** Where the lamps along a way begin, how many there are, and how far apart, m. */
  private row(around: boolean): { from: number; n: number; step: number } {
    const [from, long] = around ? [0, this.s.roundM] : [14 - this.s.endM, 2 * this.s.endM - 28];
    // Even: they change sides, also where the way closes.
    const n = 2 * Math.round(long / 42);
    return { from, n, step: long / n };
  }

  // --- The ground

  private ground(): void {
    const { s, g } = this;
    const [n, m] = [960, 8];
    const [at, flat, index]: number[][] = [[], [], []];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const x = ((2 * j) / m - 1) * REACH;
      at.push(g * Math.sin(a), g - g * Math.cos(a), -x);
      flat.push(x, (i / n) * s.roundM);
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * (n + 1) + i;
      index.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
    }
    const form = new THREE.BufferGeometry();
    form.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    form.setAttribute("uv", new THREE.Float32BufferAttribute(flat, 2));
    form.setIndex(index);
    form.computeVertexNormals();
    this.made.push(form);
    const { rows } = { rows: s.plots.length / 6 };
    const kinds = new THREE.DataTexture(new Uint8Array(s.plots.flatMap((p) => [p === 5 ? 255 : 0, 0, 0, 255])), 6, rows, THREE.RGBAFormat);
    kinds.needsUpdate = true;
    this.made.push(kinds);

    /** About so many metres, but a whole number of times around: no seam where the picture closes. */
    const tile = (m: number) => s.roundM / Math.round(s.roundM / m);
    const color = Fn(() => {
      const where = uv() as unknown as V2;
      const [x, z] = [where.x, where.y];
      const flatAt = vec2(z.div(s.roundM), x.add(REACH).div(2 * REACH));
      const seen = texture(this.picture, flatAt).toVar();
      const fine = texture(this.grain, where.div(tile(2.7))).toVar();
      const wide = texture(this.grain, where.div(tile(31))).toVar();
      const pixel = fwidth(x).max(fwidth(z)).toVar();
      const close = smoothstep(0.02, 0.3, pixel).oneMinus();
      // Blades and gravel, right before one's feet
      const dense = texture(this.grain, where.div(tile(0.26))).toVar();
      const nearest = smoothstep(0.003, 0.05, pixel).oneMinus();
      const mottled = dense.r.sub(0.5).mul(1.9).add(dense.g.sub(0.5).mul(1.1)).mul(nearest).add(fine.r.sub(0.5).mul(0.55).add(fine.g.sub(0.5).mul(0.4)).mul(close)).add(wide.g.sub(0.5).mul(0.6));
      const soil = seen.rgb.mul(mottled.add(1).max(0.2)).toVar();
      soil.assign(mix(soil, soil.mul(vec3(1.25, 1.12, 0.72)), wide.b.sub(0.5).mul(1.6).clamp(0, 0.7)));
      // Rows on the fields
      const plot = vec2(x.div(s.plotXM).floor().add(3.5).div(6), z.div(s.plotZM).floor().add(0.5).div(rows));
      const crop = texture(kinds, plot).level(int(0)).r.mul(smoothstep(0.1, 0.5, pixel).oneMinus());
      soil.mulAssign(sin(z.mul((2 * Math.PI) / tile(0.8))).mul(0.24).mul(crop).add(1));

      const both = this.ways(where, true).toVar();
      const off = both.x.toVar();
      const rim = fine.b.sub(0.5).mul(0.16);
      // By the change of the distance itself: seen flat, a way stays sharp at its sides.
      const soft = fwidth(off).clamp(0.015, 2);
      const paved = smoothstep(soft.negate(), soft, off.add(rim)).oneMinus();
      const stone = vec3(0.4, 0.355, 0.28).mul(dense.a.sub(0.5).mul(0.9).add(dense.b.sub(0.5).mul(0.6)).mul(nearest).add(fine.a.sub(0.5).mul(0.45).mul(close)).add(wide.r.sub(0.5).mul(0.35)).add(1));
      // Beaten earth beside the way, and a row of stones
      soil.mulAssign(smoothstep(0.02, 0.9, off).mul(0.3).add(0.7));
      const curb = smoothstep(0.05, 0.05 + 0.02, off.abs().sub(0.02)).oneMinus().mul(close);
      soil.assign(mix(mix(soil, stone, paved), vec3(0.62, 0.6, 0.55), curb.mul(0.8)));

      // Where people stand less light gets in
      Loop({ start: int(0), end: int(12), type: "int", condition: "<" }, ({ i }) => {
        const away = (this.feet as unknown as { element: (n: unknown) => Vec4 }).element(i).xyz.sub(positionWorld).toVar();
        soil.mulAssign(away.dot(away).mul(-9).exp().mul(0.5).oneMinus());
      });
      const lamps = vec3(1, 0.7, 0.4).mul(both.y).mul(this.day.oneMinus()).mul(0.75);
      const lit = this.lit(soil as unknown as Vec3, float(1) as unknown as F, soil.mul(lamps) as unknown as Vec3).toVar();

      // Water mirrors the country overhead and the tube.
      const depth = seen.a.mul(255).sub(128).div(-SHORE).add(rim).toVar();
      If(depth.greaterThan(-0.4), () => {
        const flow = this.time.mul(0.012);
        const a = texture(this.grain, where.div(tile(9)).add(vec2(flow, flow.mul(0.6)))).ra;
        const b = texture(this.grain, where.div(tile(3.1)).sub(vec2(flow.mul(1.7), flow))).gb;
        const wave = a.add(b).sub(1).mul(0.16).mul(smoothstep(0.05, 0.8, pixel).oneMinus().add(0.15)).toVar();
        const angle = z.div(g);
        const [c, sn] = [cos(angle), sin(angle)];
        const up = vec3(sn.negate(), c, 0);
        const aside = vec3(c, sn, 0);
        const n = up.add(aside.mul(wave.x)).add(vec3(0, 0, wave.y)).normalize().toVar();
        const way = positionLocal.sub(this.eye).normalize().toVar();
        const back = way.reflect(n).toVar();
        // On to the other side of the drum
        const q = positionLocal.xy.sub(vec2(0, g));
        const run = q.dot(back.xy).mul(-2).div(back.xy.dot(back.xy).max(1e-4)).max(0).toVar();
        const hit = positionLocal.add(back.mul(run)).toVar();
        const turn = hit.x.atan(float(g).sub(hit.y)).div(2 * Math.PI);
        const over = texture(this.picture, vec2(turn, hit.z.negate().add(REACH).div(2 * REACH))).level(int(3)).rgb;
        const sight = smoothstep(480, 500, hit.z.abs()).oneMinus();
        const tube = q.x.mul(back.y).sub(q.y.mul(back.x)).abs().div(length(back.xy).max(1e-3));
        const mirrored = mix(over, AIR, 0.35).mul(LIGHT).mul(this.day).mul(sight.mul(0.95).add(0.05)).add(vec3(1, 0.96, 0.88).mul(smoothstep(4, 14, tube).oneMinus()).mul(this.day).mul(5));
        const clear = float(1).sub(way.dot(n).negate().max(0)).pow(5).mul(0.94).add(0.05);
        const body = mix(vec3(0.16, 0.16, 0.09), vec3(0.025, 0.07, 0.065), smoothstep(0, 3, depth)).mul(LIGHT).mul(this.day);
        lit.rgb.assign(mix(lit.rgb, mix(body, mirrored, clear), smoothstep(-0.04, 0.12, depth)));
      });
      return lit;
    })();
    this.group.add(new THREE.Mesh(form, this.basic(color as unknown as Vec4, { side: THREE.DoubleSide })));
  }

  /** One stroke for many things: `spot` holds four numbers of each. */
  private many(form: THREE.BufferGeometry, spots: Float32Array): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(form.index);
    for (const [name, a] of Object.entries(form.attributes)) g.setAttribute(name, a as THREE.BufferAttribute);
    g.setAttribute("spot", new THREE.InstancedBufferAttribute(spots, 4));
    g.instanceCount = spots.length / 4;
    this.made.push(g);
    return g;
  }

  // --- Houses

  private houses(): void {
    // A unit box for the walls and a roof over it; y counts from the ground to the eaves (0..1) and on to the ridge (2).
    const walls = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0);
    const [e, r] = [1.0, 2];
    const roof = new THREE.BufferGeometry();
    const p = [[-1, e, -1], [1, e, -1], [1, r, 0], [-1, r, 0], [1, e, 1], [-1, e, 1], [-1, r, 0], [1, r, 0], [-1, e, -1], [-1, r, 0], [-1, e, 1], [1, e, 1], [1, r, 0], [1, e, -1]];
    roof.setAttribute("position", new THREE.Float32BufferAttribute(p.flat(), 3));
    roof.setAttribute("normal", new THREE.Float32BufferAttribute([[0, 0.75, -0.66], [0, 0.75, -0.66], [0, 0.75, -0.66], [0, 0.75, -0.66], [0, 0.75, 0.66], [0, 0.75, 0.66], [0, 0.75, 0.66], [0, 0.75, 0.66], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]].flat(), 3));
    roof.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(28), 2));
    roof.setIndex([0, 3, 1, 1, 3, 2, 4, 7, 5, 5, 7, 6, 8, 10, 9, 11, 13, 12]);
    const form = mergeGeometries([walls, roof]);
    [walls, roof].forEach((x) => x.dispose());
    const part = new Float32Array(form.getAttribute("position").count).fill(1, 24);
    form.setAttribute("part", new THREE.BufferAttribute(part, 1));
    this.made.push(form);
    const all = this.spots.filter((t) => t.kind === FurnitureKind.House);
    // The ridge runs along the longer side: x of the form.
    const spots = Float32Array.from(all.flatMap((t) => [t.x, t.z, Math.max(t.halfX, t.halfZ) * (t.halfX >= t.halfZ ? 1 : -1), Math.min(t.halfX, t.halfZ) + 0.99 * Math.floor(t.luck * 100) * 100]));
    const spot = attribute<"vec4">("spot", "vec4");
    const isRoof = attribute<"float">("part", "float") as unknown as F;
    const luck = spot.w.div(99).floor().div(100) as unknown as F;
    const narrow = spot.w.sub(spot.w.div(99).floor().mul(99)) as unknown as F;
    const wide = spot.z.abs() as unknown as F;
    const angle = select(spot.z.greaterThan(0), 0, Math.PI / 2) as unknown as F;
    const floors = step(0.45, luck).add(step(0.88, fract(luck.mul(7.7)))).add(1) as unknown as F;
    const eaves = floors.mul(2.9).add(0.3) as unknown as F;
    const over = isRoof.mul(0.45);
    const size = positionGeometry as unknown as Vec3;
    const own = vec3(size.x.mul(wide.add(over)), size.y.min(1).mul(eaves).add(size.y.sub(1).max(0).mul(narrow.mul(0.62))).sub(isRoof.mul(size.y.oneMinus().add(1).clamp(0, 1)).mul(0.26)), size.z.mul(narrow.add(over)));
    const [body, tall, chance, roofed, half] = [varying(own), varying(eaves), varying(luck), varying(isRoof), varying(vec2(wide, narrow))];
    const n = varying(normalGeometry) as unknown as Vec3;
    const color = Fn(() => {
      const h = hash(vec2(chance, 0.37) as unknown as V2);
      const plaster = mix(mix(vec3(0.72, 0.68, 0.6), vec3(0.62, 0.46, 0.32), step(0.62, h)), vec3(0.42, 0.5, 0.55), step(0.86, h));
      const tiles = mix(mix(vec3(0.36, 0.17, 0.11), vec3(0.2, 0.21, 0.24), step(0.5, fract(chance.mul(13.1)))), vec3(0.26, 0.34, 0.16), step(0.8, fract(chance.mul(5.3))));
      const pixel = fwidth(body.y).max(fwidth(body.x)).max(fwidth(body.z)).max(0.004).toVar();
      const close = smoothstep(0.12, 0.6, pixel).oneMinus();
      const rows = sin(body.z.abs().mul(18)).mul(0.12).mul(close).add(1);
      const glow = vec3(0).toVar();
      const wall = plaster.toVar();
      // Windows between the corners, a door in the middle of the long sides
      const side = n.x.abs().greaterThan(0.5);
      const u = select(side, body.z, body.x) as unknown as F;
      const long = select(side, half.y, half.x) as unknown as F;
      const count = long.mul(2).div(2.7).floor().max(1);
      const cell = u.div(long.mul(2)).add(0.5).mul(count);
      const storey = body.y.sub(0.2).div(2.9);
      const inCell = vec2(fract(cell).sub(0.5).mul(long.mul(2).div(count)), fract(storey).mul(2.9).sub(1.55));
      const box = (w: number, high: number, at: V2): F => {
        const q = at.abs().sub(vec2(w, high));
        return q.x.max(q.y) as unknown as F;
      };
      const inside = step(0, storey).mul(step(body.y, tall.sub(0.3))).mul(roofed.oneMinus());
      const pane = box(0.55, 0.65, inCell as unknown as V2).toVar();
      const door = box(0.55, 1.08, vec2(u.sub(0.0), body.y.sub(1.08)) as unknown as V2).toVar();
      const front = select(side, 0, 1) as unknown as F;
      const edge = pixel.mul(0.7);
      const clearDoor = smoothstep(0.1, 0.1 + 0.01, door).max(front.oneMinus());
      const open = smoothstep(edge.negate(), edge, pane).oneMinus().mul(inside).mul(clearDoor).mul(smoothstep(0.4, 1.4, pixel).oneMinus().mul(0.75).add(0.25));
      const framed = smoothstep(edge.negate(), edge, pane.sub(0.09)).oneMinus().mul(inside).mul(clearDoor).mul(close);
      const lamp = step(0.45, hash(vec2(cell.floor().add(chance.mul(91)), storey.floor().add(n.x.mul(3)).add(n.z.mul(7))) as unknown as V2));
      wall.assign(mix(wall, vec3(0.78, 0.77, 0.73), framed));
      wall.assign(mix(wall, vec3(0.05, 0.07, 0.085), open));
      wall.assign(mix(wall, vec3(0.26, 0.15, 0.08), smoothstep(edge.negate(), edge, door).oneMinus().mul(front).mul(roofed.oneMinus())));
      glow.assign(vec3(1, 0.68, 0.34).mul(open).mul(lamp).mul(this.day.oneMinus()).mul(1.1));
      // Darker at the foot and below the eaves
      const shade = smoothstep(0, 1.1, body.y).mul(0.3).add(0.7).mul(smoothstep(0, 0.9, tall.sub(body.y).add(0.1)).mul(0.3).add(0.7));
      const face = mix(wall.mul(shade), tiles.mul(rows), roofed);
      return this.lit(face as unknown as Vec3, n.y.max(n.x.abs().mul(0.12).add(0.3).mul(roofed.oneMinus())) as unknown as F, glow as unknown as Vec3);
    })();
    const mat = this.basic(color, { side: THREE.DoubleSide });
    mat.positionNode = this.onto(spot.x as unknown as F, spot.y as unknown as F, this.turned(own as unknown as Vec3, angle));
    this.facing(mat, spot.x as unknown as F, angle);
    this.group.add(new THREE.Mesh(this.many(form, spots), mat));
  }

  // --- Trees that are not close by

  /** Crowns as clumps with a trunk; `much` more or fewer surfaces. */
  private crowns(much: 0 | 1): THREE.InstancedBufferGeometry {
    const rnd = random(31 + much);
    const parts: THREE.BufferGeometry[] = [];
    const clump = (r: number, at: V3) => {
      const g = new THREE.IcosahedronGeometry(1, much);
      const p = g.getAttribute("position");
      const seen = new Map<string, number>();
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i);
        const key = v.toArray().map((q) => q.toFixed(2)).join();
        if (!seen.has(key)) seen.set(key, 0.82 + 0.32 * rnd());
        v.multiplyScalar(seen.get(key)!);
        p.setXYZ(i, at[0] + r * v.x, at[1] + 0.86 * r * v.y, at[2] + r * v.z);
      }
      // Round, though it has corners
      const n = g.getAttribute("normal");
      for (let i = 0; i < n.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).sub(new THREE.Vector3(0, 5.4, 0));
        v.normalize();
        n.setXYZ(i, v.x, v.y, v.z);
      }
      parts.push(g);
    };
    if (much) for (const [r, x, y, z] of [[2.1, 0.2, 6.9, 0], [1.9, 1.5, 5.5, 0.7], [1.8, -1.3, 5.7, 0.9], [1.7, -0.2, 5.3, -1.5]]) clump(r, [x, y, z]);
    else clump(3, [0, 5.8, 0]);
    const trunk = new THREE.CylinderGeometry(0.13, 0.26, 4.6, much ? 6 : 3, 1, true).translate(0, 2.2, 0).toNonIndexed();
    const form = mergeGeometries([...parts, trunk]);
    [...parts, trunk].forEach((x) => x.dispose());
    const count = form.getAttribute("position").count;
    form.setAttribute("part", new THREE.BufferAttribute(new Float32Array(count).fill(1, count - trunk.getAttribute("position").count), 1));
    this.made.push(form);
    const g = this.many(form, new Float32Array(4 * this.trees.length));
    (g.getAttribute("spot") as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
    const spot = attribute<"vec4">("spot", "vec4");
    const [angle, size] = [spot.z as unknown as F, spot.w as unknown as F];
    const own = positionGeometry as unknown as Vec3;
    const [body, luck, bark, n] = [varying(own), varying(fract(angle.mul(7.13))), varying(attribute<"float">("part", "float")), varying(normalGeometry)] as unknown as [Vec3, F, F, Vec3];
    const color = Fn(() => {
      const pixel = fwidth(body.y).add(fwidth(body.x));
      const close = smoothstep(0.05, 0.5, pixel).oneMinus();
      const grain = texture(this.grain, vec2(body.x.add(body.z.mul(0.7)).mul(0.23), body.y.mul(0.21).add(luck))).toVar();
      const leaves = mix(mix(vec3(0.075, 0.13, 0.035), vec3(0.14, 0.19, 0.055), luck), vec3(0.2, 0.18, 0.06), step(0.9, luck));
      const deep = smoothstep(3, 8, body.y).mul(0.75).add(0.35);
      const speckled = leaves.mul(deep).mul(grain.r.sub(0.5).mul(3).add(grain.g.sub(0.5).mul(1.6)).mul(close).add(1).max(0.25));
      return this.lit(mix(speckled, vec3(0.16, 0.12, 0.085), bark) as unknown as Vec3, n.y.mul(0.5).add(0.5).mul(bark.oneMinus()).add(bark.mul(0.2)) as unknown as F);
    })();
    const mat = this.basic(color);
    mat.positionNode = this.onto(spot.x as unknown as F, spot.y as unknown as F, this.turned(own.mul(size) as unknown as Vec3, angle));
    this.facing(mat, spot.x as unknown as F, angle);
    this.group.add(new THREE.Mesh(g, mat));
    return g;
  }

  /** How tall somebody planted a tree: those in rows bear fruit and stay small. */
  private size(t: Spot): number {
    return (t.halfX < 0.25 ? 0.62 : 0.88) + 0.36 * t.luck;
  }

  // --- Lamps, blades of grass, spokes

  /** Low lamps beside the ways, on both sides by turns. */
  private lamps(): void {
    const { s } = this;
    const all: number[] = [];
    const bow = (u: number) => {
      const f = u - Math.floor(u);
      return 16 * (f < 0.5 ? f * (0.5 - f) : (f - 0.5) * (f - 1));
    };
    for (const w of s.ways) {
      const { from, n, step } = this.row(w.around);
      for (let i = 0; i < n; i++) {
        const t = from + (i + 0.5) * step;
        const off = w.atM + w.swayM * bow(t / w.waveM) + (i % 2 ? 1 : -1) * (w.halfM + 0.3);
        const [x, z] = w.around ? [off, t] : [t, off];
        // Not in the middle of a crossing
        if (countryOffWayM(x, z) > 0.2 && Math.abs(x) < s.endM - 2) all.push(z, -x, 0, 1);
      }
    }
    const post = new THREE.CylinderGeometry(0.035, 0.045, 0.86, 5, 1, true).translate(0, 0.43, 0);
    const head = new THREE.CylinderGeometry(0.065, 0.065, 0.13, 6).translate(0, 0.92, 0);
    const cap = new THREE.CylinderGeometry(0.1, 0.1, 0.025, 6).translate(0, 1, 0);
    const form = mergeGeometries([post, head, cap]);
    const part = new Float32Array(form.getAttribute("position").count);
    part.fill(1, post.getAttribute("position").count, post.getAttribute("position").count + head.getAttribute("position").count);
    form.setAttribute("part", new THREE.BufferAttribute(part, 1));
    [post, head, cap].forEach((x) => x.dispose());
    this.made.push(form);
    const spot = attribute<"vec4">("spot", "vec4");
    const shines = varying(attribute<"float">("part", "float")) as unknown as F;
    const own = positionGeometry as unknown as Vec3;
    const base = this.onto(spot.x as unknown as F, spot.y as unknown as F, vec3(0, 0.9, 0) as unknown as Vec3);
    // By night they are to be seen from the other side: never much smaller than a pixel.
    const far = length(base.sub(this.eye));
    const grown = far.mul(0.0085).max(1).mul(step(0.5, this.day.oneMinus())).max(step(far, 260)) as unknown as F;
    const up = vec3(0, 0.92, 0);
    const mat = this.basic(this.lit(mix(vec3(0.16, 0.17, 0.18), vec3(0.75, 0.72, 0.64), shines) as unknown as Vec3, (varying(normalGeometry) as unknown as Vec3).y.mul(0.5).add(0.5) as unknown as F,
      vec3(1, 0.72, 0.4).mul(shines).mul(this.day.oneMinus()).mul(3) as unknown as Vec3));
    mat.positionNode = this.onto(spot.x as unknown as F, spot.y as unknown as F, own.sub(up).mul(grown).add(up) as unknown as Vec3);
    this.facing(mat, spot.x as unknown as F, float(0) as unknown as F);
    this.group.add(new THREE.Mesh(this.many(form, Float32Array.from(all)), mat));
  }

  /** Tufts and flowers around the player: always the same ones at the same place. */
  private lawn(count: number): void {
    const blade = (a: number, lean: number, high: number) => {
      const g = new THREE.BufferGeometry();
      const w = 0.012;
      const p = [[-w, 0, 0], [w, 0, 0], [0.3 * lean + 0.6 * w, 0.6 * high, 0], [lean, high, 0]];
      g.setAttribute("position", new THREE.Float32BufferAttribute(p.flatMap(([x, y]) => [x * Math.cos(a), y, x * Math.sin(a)]).map((v, i) => (i % 3 === 0 ? v + 0.05 * Math.cos(2.7 * a) : i % 3 === 2 ? v + 0.05 * Math.sin(2.7 * a) : v)), 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    };
    const blades = Array.from({ length: 6 }, (_, i) => blade(i * 1.05, 0.05 + 0.02 * (i % 3), 0.13 + 0.05 * ((i * 7) % 4) / 3));
    const form = mergeGeometries(blades);
    blades.forEach((b) => b.dispose());
    this.made.push(form);
    const rnd = random(77);
    const spots = Float32Array.from({ length: 4 * count }, (_, i) => (i % 4 < 2 ? LAWN * rnd() : rnd()));
    const spot = attribute<"vec4">("spot", "vec4");
    // The same tuft comes again every so many metres.
    const place = varying(spot.xy.add(this.under.sub(spot.xy).div(LAWN).round().mul(LAWN))) as unknown as V2;
    const at = vec2(place.y.negate(), place.x) as unknown as V2;
    const away = length(place.sub(this.under));
    const seen = texture(this.picture, vec2(at.y.div(this.s.roundM), at.x.add(REACH).div(2 * REACH))).level(int(0)) as unknown as Vec4;
    const tint = varying(seen.rgb) as unknown as Vec3;
    const grows = step(0.12, this.offWay(at)).mul(step(0.56, seen.a)).mul(smoothstep(LAWN * 0.36, LAWN * 0.5, away).oneMinus()) as unknown as F;
    const flower = step(0.93, spot.w) as unknown as F;
    const high = positionGeometry.y as unknown as F;
    const wind = sin(this.time.mul(1.4).add(place.x.mul(0.6)).add(place.y.mul(0.4))).mul(0.03).mul(high.div(0.18));
    const own = this.turned((positionGeometry as unknown as Vec3).mul(grows.mul(spot.z.mul(0.9).add(0.7)).mul(flower.mul(0.6).add(1))) as unknown as Vec3, spot.w.mul(40) as unknown as F).add(vec3(wind, 0, 0));
    const [tip, blooms] = [varying(high.div(0.2)), varying(flower.mul(spot.z.mul(3).floor().add(1)))] as unknown as [F, F];
    const petal = mix(mix(vec3(0.75, 0.72, 0.62), vec3(0.72, 0.5, 0.06), step(1.5, blooms)), vec3(0.36, 0.22, 0.6), step(2.5, blooms));
    const color = mix(tint.mul(tip.mul(0.85).add(0.62)), petal, step(0.5, blooms).mul(step(0.62, tip)));
    const mat = this.basic(this.lit(color as unknown as Vec3, float(1) as unknown as F), { side: THREE.DoubleSide });
    mat.positionNode = this.onto(place.x as unknown as F, place.y as unknown as F, own as unknown as Vec3);
    this.facing(mat, place.x as unknown as F, float(0) as unknown as F);
    this.group.add(new THREE.Mesh(this.many(form, spots), mat));
  }

  /** Spokes with their lifts, the hub, the tube of light and the glass at both ends. */
  private frame(glass: THREE.Material): void {
    const { g, s } = this;
    const k = new Kit<"pale" | "steel" | "dark" | "light">(true);
    const FLAT: V3 = [Math.PI / 2, 0, 0];
    for (const row of [-1, 0, 1]) for (let i = 0; i < 4; i++) {
      const z = 2 * s.plotXM * row;
      k.within([0, g, z], [0, 0, (i * Math.PI) / 2], () => {
        k.tube("pale", 1.5, 1.5, g - 12.5, [0, -(g + 11.5) / 2, 0], [0, 0, 0], 20, true);
        k.lathe("pale", [[2.4, -g], [2.4, 0.35 - g], [2.25, 0.42 - g], [1.62, 0.5 - g], [1.5, 0.9 - g]], [0, 0, 0], [0, 0, 0], 28);
        for (let a = 0; a < 4; a++) k.box("steel", 0.3, g - 13, 0.12, [1.5 * Math.sin(a * 1.571 + 0.78), -(g + 11.5) / 2, 1.5 * Math.cos(a * 1.571 + 0.78)], [0, a * 1.571 + 0.78, 0]);
        for (let y = 14; y < g - 8; y += 30) k.torus("steel", 1.55, 0.12, [0, -y, 0], FLAT, 3, 14);
      });
      if (i === 0) k.torus("steel", 14, 2.3, [0, g, z], [0, 0, 0], 8, 32);
    }
    // The rail of the cabins goes on where the pillar of the park ends (furniture.ts), up to where they come out of the
    // tube of light.
    k.box("steel", 0.44, g - 6 - PILLAR, 0.12, [0, (g - 6 + PILLAR) / 2, -RAIL_AT]);
    for (let y = PILLAR + 1; y < g - 7; y += 12) k.box("steel", 0.3, 0.3, RAIL_AT - 1.5, [0, y, -(RAIL_AT + 1.5) / 2]);
    for (const [a, b] of [[30 - REACH, -5.7], [-2.1, REACH - 30]]) k.tube("light", 4.5, 4.5, b - a, [0, g, (a + b) / 2], FLAT, 20, true);
    k.box("dark", 4, 0.1, 3.6, [0, g - 1.7, -3.9]);
    for (const e of [1, -1]) k.within([0, g, e * REACH], [0, 0, 0], () => {
      for (let i = 0; i < 12; i++) k.within([0, 0, 0], [0, 0, (i * Math.PI) / 6], () => k.box("dark", 4.5, g - 26, 5, [0, (g + 26) / 2, 0]));
      for (const r of [120, 210, 300]) k.torus("steel", r, 1.6, [0, 0, 0], [0, 0, 0], 5, 72);
      k.torus("dark", g - 1.5, 2.4, [0, 0, 0], [0, 0, 0], 5, 144);
      k.tube("pale", 40, 40, 14, [0, 0, 0], FLAT, 40);
      // A rail before the glass
      for (const y of [0.55, 1.05]) k.torus("steel", g - y, 0.03, [0, 0, -e * 5.4], [0, 0, 0], 3, 300);
    });
    const [p, n] = [varying(positionGeometry), varying(normalGeometry)] as unknown as [Vec3, Vec3];
    const up = vec2(p.x.negate(), float(g).sub(p.y)).normalize();
    const side = n.xy.dot(up).max(0).add(n.z.abs().mul(0.22)).add(n.x.mul(up.y).sub(n.y.mul(up.x)).abs().mul(0.3)) as unknown as F;
    const plain = (color: Vec3) => this.basic(this.lit(color, side), { side: THREE.DoubleSide });
    const c = (r: number, gg: number, b: number) => vec3(r, gg, b) as unknown as Vec3;
    const light = this.basic(vec4(vec3(1, 0.95, 0.86).mul(this.day.mul(6)).add(vec3(0.03, 0.04, 0.07)), 1) as unknown as Vec4);
    const all = k.build({ pale: plain(c(0.6, 0.58, 0.53)), steel: plain(c(0.34, 0.36, 0.38)), dark: plain(c(0.2, 0.22, 0.25)), light }, false);
    all.traverse((o) => o instanceof THREE.Mesh && this.made.push(o.geometry));
    this.group.add(all);
    const pane = new THREE.RingGeometry(38, g, 72, 1);
    this.made.push(pane);
    for (const e of [1, -1]) {
      const o = new THREE.Mesh(pane, glass);
      o.position.set(0, g, e * REACH);
      o.renderOrder = 5;
      this.group.add(o);
    }
  }

  // --- What is close by

  private near(mats: Record<RoomMat, THREE.Material>, board: Board, detail: number): void {
    const pool = (kind: FurnitureKind, forms: readonly (readonly [w: number, d: number])[], each: number) => {
      const templates = forms.map(([w, d], i) => {
        const k = new Kit<RoomMat>();
        FURNITURE[kind]!(k, w, d, random(900 + 17 * i + kind), board);
        const g = k.build(mats, true, 0.1);
        g.traverse((o) => o instanceof THREE.Mesh && this.made.push(o.geometry));
        return g;
      });
      const copies = Array.from({ length: each * forms.length }, (_, i) => templates[i % forms.length].clone());
      for (const o of copies) {
        o.visible = false;
        o.traverse((x) => (x.userData.culled = true));
        this.close.add(o);
      }
      this.pools.push({ kind, copies });
    };
    pool(FurnitureKind.Tree, [[0.6, 0], [0.6, 0], [0.6, 0]], detail < 0.5 ? 2 : detail < 1 ? 4 : 6);
    pool(FurnitureKind.Bench, [[2.8, 0.6]], 6);
    pool(FurnitureKind.Table, [[1.2, 0]], 3);
    pool(FurnitureKind.Planter, [[4.4, 1]], 5);
    this.group.add(this.close);
  }

  /** What it is made of, piece by piece, to be made ready before anybody sees it (ready.ts). */
  get pieces(): readonly THREE.Object3D[] {
    return this.group.children;
  }

  show(on: boolean): void {
    for (const o of this.group.children) o.visible = on;
  }

  /** Everything of the group that is lit like a room. */
  get furniture(): readonly THREE.Object3D[] {
    return this.pools.flatMap((p) => p.copies);
  }

  /** `at` is the unrolled place of the player, `eye` where they look from in the axes of the country, `daylight` 0..1. */
  update(dt: number, at: V3, eye: V3, daylight: number): void {
    this.day.value = MOONLIT + (1 - MOONLIT) * daylight;
    this.time.value = (this.time.value + dt) % 3600;
    this.eye.value.set(...eye);
    const { roundM } = this.s;
    const x = at[0] - roundM * Math.round(at[0] / roundM);
    this.under.value.set(x, at[2]);
    if (Math.hypot(x - this.at.x, at[2] - this.at.y) < STEP) return;
    this.at.set(x, at[2]);
    const by = (t: Spot) => {
      const d = x - t.x;
      return Math.hypot(d - roundM * Math.round(d / roundM), at[2] - t.z);
    };
    const fine = new Set<Spot>();
    for (const { kind, copies } of this.pools) {
      const list = this.spots.filter((t) => t.kind === kind).map((t) => ({ t, d: by(t) })).filter((q) => q.d < 60).sort((a, b) => a.d - b.d).slice(0, copies.length);
      // Whoever is there already stays there.
      const free = new Set(copies);
      for (const o of copies) if (list.some((q) => q.t === o.userData.spot)) free.delete(o);
      for (const { t } of list) {
        fine.add(t);
        let o = copies.find((c) => c.userData.spot === t && !free.has(c));
        if (!o) {
          [o] = free;
          free.delete(o);
          o.userData.spot = t;
          this.put(o, t);
        }
        o.visible = true;
      }
      for (const o of free) {
        o.visible = false;
        o.userData.spot = undefined;
      }
    }
    const [mid, far] = [this.mid, this.far].map((g) => ({ g, a: g.getAttribute("spot") as THREE.InstancedBufferAttribute, n: 0 }));
    for (const t of this.trees) {
      if (fine.has(t)) continue;
      const to = by(t) < MIDDLE ? mid : far;
      to.a.setXYZW(to.n++, t.x, t.z, 6.283 * t.luck, this.size(t));
    }
    for (const { g, a, n } of [mid, far]) {
      a.needsUpdate = true;
      g.instanceCount = n;
    }
  }

  private put(o: THREE.Object3D, t: Spot): void {
    const [x, y, z] = rolled([t.x, 0, t.z]);
    o.position.set(x, y, z);
    let yaw = 6.283 * t.luck;
    if (t.halfZ > 0) {
      yaw = t.halfX > t.halfZ ? 0 : Math.PI / 2;
      // Benches look at the way.
      const step = [Math.sin(yaw), Math.cos(yaw)].map((v) => 1.5 * v);
      const off = (s: number) => countryOffWayM(-(t.z + s * step[1]), t.x + s * step[0]);
      if (off(1) > off(-1)) yaw += Math.PI;
    } else if (t.kind === FurnitureKind.Tree) o.scale.setScalar(this.size(t));
    o.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), t.x / this.g));
  }

  /** What one stands in, in a word. */
  whereabouts(at: V3): string {
    const { ground } = plotAt(this.s, -at[2], at[0]);
    return Math.hypot(at[0] - this.s.roundM * Math.round(at[0] / this.s.roundM), at[2]) < 44 ? "Park" : PLOT_NAME[ground];
  }

  dispose(): void {
    for (const x of this.made) x.dispose();
  }
}

/** In the order of `CountryGround`. */
const PLOT_NAME = ["Wiese", "Dorf", "Wald", "Am See", "Obstgarten", "Felder"];
