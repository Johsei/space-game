// People (AP-34): loads bodies, heads and motions once, dresses them and lets them move. Used on the
// bridges; made so that the same people can walk about on stations one day.
import * as THREE from "three/webgpu";

import { forget } from "../kit";
import { handOver } from "../textures";
import { FILES, SKIN } from "./files";
import { type Frame, type Motion, Pack, refine, type Shape } from "./pack";
import { type Posture, type Quat, Rig, type Vec } from "./rig";
import { type Dress, dressMaterial, hairMaterial, helmetMaterials, skinMaterial, suitMaterial } from "./skin";
import { DEEP, HeadAt, helmetGeometry, suitGeometry } from "./suit";

/** Keys of tools/make_people.py. */
export type PersonKey = "f1" | "f2" | "f3" | "f4" | "m1" | "m2" | "m3" | "m4" | "m5";
export type MoveKey = "rest" | "calm" | "look" | "think" | "stand" | "walk" | "run";

/** How much a person may cost, by how near one stands to them. */
export interface Detail {
  /** Round outlines: four times the triangles. */
  fine: boolean;
  /** Side of the textures of the head at most, texels. */
  texels: number;
}

/** The rest of three.js only sees matrices; the poses come from `Rig`. */
class Bones extends THREE.Skeleton {
  constructor(private readonly rig: Rig) {
    super(Array.from({ length: rig.count }, () => new THREE.Bone()), Array.from({ length: rig.count }, () => new THREE.Matrix4()));
  }

  override update(): void {
    this.rig.write(this.boneMatrices as Float32Array);
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

interface Wear {
  frame: Frame;
  pack: Pack;
  colour: THREE.Texture;
  zones: THREE.Texture;
  relief: THREE.Texture;
  moves: Record<string, Motion>;
}

function geometry(s: Shape, fine: boolean): THREE.BufferGeometry {
  const d = fine ? refine(s) : s;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.place, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(d.bones, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(d.weights, 4, true));
  g.setAttribute("ao", new THREE.BufferAttribute(Float32Array.from(d.ao, (x) => x / 255), 1));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  // Poses reach further than the rest pose; people are small, so one ball for all.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
  return g;
}

/** What goes over the uniform in a fight: a suit and a helmet. */
export interface Gear {
  suit: THREE.BufferGeometry;
  helmet: ReturnType<typeof helmetGeometry>;
  stuff: ReturnType<typeof helmetMaterials>;
}

/** The wardrobe: everything is fetched once and shared. */
export class People {
  private readonly files = new Map<string, Promise<unknown>>();
  private readonly trash: { dispose(): void }[] = [];
  private gone = false;

  /** `texels`: side of the uniform's textures. */
  constructor(private readonly texels: number, private readonly folder = "/people") {}

  private once<T>(key: string, make: () => Promise<T>): Promise<T> {
    let p = this.files.get(key) as Promise<T> | undefined;
    if (!p) this.files.set(key, (p = make()));
    return p;
  }

  private url(key: string): string {
    const name = FILES[key];
    if (!name) throw new Error(`no file ${key}`);
    return `${this.folder}/${name}`;
  }

  private pack(key: string): Promise<Pack> {
    return this.once(key, async () => {
      const r = await fetch(this.url(key));
      if (!r.ok) throw new Error(`${key}: ${r.status}`);
      return Pack.open(await r.arrayBuffer());
    });
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    if (this.gone) x.dispose();
    else this.trash.push(x);
    return x;
  }

  private picture(key: string, colour: boolean, texels: number): Promise<THREE.Texture> {
    return this.once(`${key} ${texels}`, async () => {
      const blob = await (await fetch(this.url(key))).blob();
      const full = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "flipY" });
      const side = Math.min(full.width, texels);
      const image = side === full.width ? full
        : await createImageBitmap(full, { resizeWidth: side, resizeHeight: side, resizeQuality: "high", premultiplyAlpha: "none", colorSpaceConversion: "none" });
      if (image !== full) full.close();
      const t = handOver(new THREE.Texture(image));
      t.flipY = false;
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.needsUpdate = true;
      return this.keep(t);
    });
  }

  private wear(sex: string): Promise<Wear> {
    return this.once(`wear-${sex}`, async () => {
      const { texels } = this;
      const [body, moves, colour, zones, relief] = await Promise.all([
        this.pack(`body-${sex}`), this.pack(`moves-${sex}`), this.picture(`body-${sex}-colour.webp`, true, texels),
        this.picture(`body-${sex}-zones.jpg`, false, texels), this.picture(`body-${sex}-relief.jpg`, false, texels),
      ]);
      return { frame: body.frame(), pack: body, colour, zones, relief, moves: moves.motions() };
    });
  }

  private shape(pack: Pack, key: string, part: string, fine: boolean): Promise<THREE.BufferGeometry> {
    return this.once(`${key} ${part} ${fine}`, async () => this.keep(geometry(pack.shape(part)!, fine)));
  }

  async person(key: PersonKey, dress: Dress, { fine, texels }: Detail): Promise<Person> {
    const hairy = FILES[`head-${key}-hair.webp`] !== undefined;
    const [wear, pack, colour, relief, strands] = await Promise.all([
      this.wear(key[0]), this.pack(`head-${key}`), this.picture(`head-${key}-colour.webp`, true, texels),
      this.picture(`head-${key}-relief.jpg`, false, texels), hairy ? this.picture(`head-${key}-hair.webp`, true, texels) : undefined,
    ]);
    const body = await this.shape(wear.pack, `body-${key[0]}`, "body", fine);
    const head = await this.shape(pack, key, "head", fine);
    const hair = strands && await this.shape(pack, key, "hair", false);
    const mats = [dressMaterial(wear.colour, wear.zones, wear.relief, dress, SKIN[key]), skinMaterial(colour, relief)];
    if (strands) mats.push(hairMaterial(strands));
    for (const m of mats) this.keep(m);
    return new Person(key[0] as "f" | "m", wear.frame, wear.moves, [body, head, ...(hair ? [hair] : [])], mats);
  }

  /** Suit and helmet for a man or a woman; made here, there is nothing to fetch but the uniform. */
  private gear(sex: string, fine: boolean): Promise<Gear> {
    return this.once(`gear-${sex}-${fine}`, async () => {
      const { pack, frame } = await this.wear(sex);
      const stuff = await this.once("helmet", async () => {
        const all = helmetMaterials();
        for (const m of Object.values(all)) this.keep(m);
        return all;
      });
      const s = pack.shape("body")!;
      const rig = new Rig(frame);
      const helmet = helmetGeometry(rig, DEEP[sex as "f" | "m"]);
      for (const g of Object.values(helmet)) this.keep(g);
      return { suit: this.keep(suitGeometry(fine ? refine(s) : s, frame, rig)), helmet, stuff };
    });
  }

  /** Gives somebody a suit and a helmet to put on. */
  async equip(person: Person, fine: boolean): Promise<void> {
    const gear = await this.gear(person.sex, fine);
    if (!this.gone) person.equip(gear);
  }

  dispose(): void {
    this.gone = true;
    for (const x of this.trash) x.dispose();
  }
}

/** What a hand is doing: where the wrist is, how firmly it is there (0..1), how it is turned, and how
 *  far each finger bends, thumb first. */
export interface HandAt {
  at: Vec;
  share: number;
  hold?: Quat;
  fingers?: readonly number[];
}

/** What somebody does besides the recorded motion. All in the person's own axes: feet at the origin,
 *  y up, looking along +z, so +x is on the left. */
export interface Doing {
  /** Where the head turns and how far, 0..1, and what the eyes are on already. */
  look?: { at: Vec; share: number; eyes?: Vec };
  left?: HandAt;
  right?: HandAt;
  /** Lean of the upper body under thrust, rad: forwards, to the left. */
  lean?: readonly [number, number];
  /** How far the hips sink, m: they duck. */
  low?: number;
  /** Where the ankles are, and how firmly. */
  feet?: { left: Vec; right: Vec; share: number };
  /** How the core has worked out that they hold themselves; the rest comes on top of it. */
  body?: Posture;
}

export class Person {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  private readonly bones: Bones;
  private now: { key: MoveKey; time: number };
  private before?: { key: MoveKey; time: number };
  private mixed = 1;
  private fade = 0.6;
  private suit?: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>;
  private helmet?: THREE.Group;
  private readonly head: HeadAt;
  /** What is in the right hand, in the axes of that hand: x to the fingertips, y out of the palm. */
  private thing?: THREE.Object3D;
  /** Pictures for which the suit is drawn although nobody sees it, so that it is ready when it is needed. */
  private trying = 0;

  constructor(readonly sex: "f" | "m", frame: Frame, private readonly moves: Record<string, Motion>, shapes: THREE.BufferGeometry[], mats: THREE.Material[]) {
    this.rig = new Rig(frame);
    this.bones = new Bones(this.rig);
    this.head = new HeadAt(this.rig);
    this.now = { key: "rest", time: 0 };
    shapes.forEach((g, i) => {
      const mesh = new THREE.SkinnedMesh(g, mats[i]);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(this.bones, new THREE.Matrix4());
      // three.js would take the rest pose, which stands where a seated person has no head.
      mesh.boundingSphere = g.boundingSphere;
      // Hair is full of holes: its shadow would be a hard stencil. How dark it is under it is in `ao`.
      mesh.castShadow = i < 2;
      mesh.renderOrder = i < 2 ? 0 : 1;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    });
  }

  /** Length of a motion, s. */
  length(key: MoveKey): number {
    return this.moves[key].poses / this.moves[key].rate;
  }

  /** How fast somebody gets ahead in this motion, m/s. */
  pace(key: MoveKey): number {
    return (this.moves[key].stride ?? 0) / this.length(key);
  }

  get doing(): MoveKey {
    return this.now.key;
  }

  /** Goes over to another motion within `fade` seconds. */
  play(key: MoveKey, from = 0, fade = 0.6): void {
    if (fade > 0) this.before = this.now;
    this.now = { key, time: from };
    this.mixed = fade > 0 ? 0 : 1;
    this.fade = fade;
  }

  update(dt: number, doing: Doing = {}): void {
    const { rig, moves, now, before } = this;
    now.time += dt;
    if (before && this.mixed < 1) {
      before.time += dt;
      this.mixed = Math.min(1, this.mixed + dt / this.fade);
      rig.play(moves[before.key], before.time);
      rig.play(moves[now.key], now.time, this.mixed * this.mixed * (3 - 2 * this.mixed));
    } else {
      this.before = undefined;
      rig.play(moves[now.key], now.time);
    }
    if (doing.lean) rig.lean(...doing.lean);
    const hands = [["L", doing.left], ["R", doing.right]] as const;
    for (const [side, h] of hands) if (h?.fingers) rig.fingers(side, h.fingers, h.share);
    rig.solve();
    rig.crouch(doing.low ?? 0);
    if (doing.body) rig.pose(doing.body);
    if (doing.feet) for (const [side, at] of [["L", doing.feet.left], ["R", doing.feet.right]] as const) rig.step(side, at, doing.feet.share);
    if (doing.look) rig.lookAt(doing.look.at, doing.look.share, doing.look.eyes);
    for (const [side, h] of hands) if (h) rig.reach(side, h.at, h.share, h.hold);
    if (this.thing) {
      this.thing.position.set(...rig.joint("R Hand"));
      this.thing.quaternion.set(...rig.worldTurn("R Hand"));
    }
  }

  /** Puts something into the right hand, or nothing. It is not theirs: whoever gives it takes care of it. */
  take(thing: THREE.Object3D | undefined): void {
    if (thing === this.thing) return;
    if (this.thing) this.group.remove(this.thing);
    this.thing = thing;
    if (thing) this.group.add(thing);
  }

  equip(gear: Gear): void {
    const body = this.group.children[0] as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>;
    const suit = (this.suit = new THREE.SkinnedMesh(gear.suit, suitMaterial(body.material)));
    suit.bindMode = THREE.DetachedBindMode;
    suit.bind(this.bones, new THREE.Matrix4());
    suit.boundingSphere = gear.suit.boundingSphere;
    suit.castShadow = suit.receiveShadow = true;
    this.helmet = new THREE.Group();
    for (const key of ["shell", "trim", "lamps", "glass"] as const) {
      const mesh = new THREE.Mesh(gear.helmet[key], gear.stuff[key]);
      mesh.castShadow = key === "shell";
      mesh.receiveShadow = key !== "glass";
      // Over the hair, which is drawn late itself
      mesh.renderOrder = key === "glass" ? 2 : 0;
      this.helmet.add(mesh);
    }
    this.group.add(suit, this.helmet);
    this.trying = 3;
    this.wear(0);
  }

  /** `dressed`: 0 uniform, 1 suit on, 2 helmet closed. `from`: where the helmet comes from, in the person's axes. After
   *  `update`, for the helmet follows the head. Answers where the hands hold it while it goes on, the left one first. */
  wear(dressed: number, from: Vec = [0, 0.95, 0.42]): readonly [Vec, Vec] | undefined {
    const { suit, helmet, rig, group } = this;
    if (!suit || !helmet) return undefined;
    const trying = this.trying > 0;
    if (trying) this.trying--;
    const level = Math.min(1, dressed);
    suit.material.userData.level = level;
    suit.visible = level > 0 || trying;
    group.children[0].visible = level < 1;
    const on = Math.max(0, dressed - 1);
    helmet.visible = on > 0 || trying;
    if (!helmet.visible) return undefined;
    helmet.scale.setScalar(on > 0 ? 1 : 1e-4);
    const { turn, at } = this.head.place(rig);
    helmet.quaternion.set(...turn);
    helmet.position.set(...at);
    if (on >= 1) return undefined;
    // Up from the lap in a bow, then down over the head.
    const s = on * on * (3 - 2 * on);
    const eyes = new THREE.Vector3(...rig.eyes());
    const above = eyes.clone().add(new THREE.Vector3(0, 0.34, 0.1));
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), above.clone().add(new THREE.Vector3(0, 0.02, 0.28)), above);
    const way = on < 0.6 ? curve.getPoint(Math.min(1, s / 0.648)) : above.lerp(eyes, THREE.MathUtils.smoothstep(on, 0.6, 1));
    helmet.position.add(way.clone().sub(eyes));
    return [[way.x + 0.15, way.y - 0.06, way.z - 0.08], [way.x - 0.15, way.y - 0.06, way.z - 0.08]];
  }

  /** Frees what belongs to this person alone; `People` keeps the rest. */
  dispose(): void {
    this.take(undefined);
    this.suit?.material.dispose();
    forget(this.group);
    this.bones.dispose();
  }
}
