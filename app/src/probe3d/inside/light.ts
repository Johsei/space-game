// Light worked out beforehand (AP-51, E-062). Lamps, their shadows and what walls and floors throw to and fro are
// traced once for every room (scripts/bake-light.ts) and lie in a grid of points in one texture. A surface looks up
// there what reaches it and from where, instead of asking every lamp: cheaper than two lamps, and it knows them all.
//
// Two texels per point: the mean light in colour, and which way it mostly comes from (length 0..2, 2: all of it from one
// side). After the example of three.js' `LightProbeGrid`, which has one light and seven texels for a single upright box.
import { cameraViewMatrix, cross, dot, int, length, max, mix, normalWorldGeometry, positionWorld, smoothstep, texture3D, uniform, vec3, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

import plan from "./light.json";

type Three = readonly [number, number, number];

/** A room in the texture. Its box lies along `way`, from `low` on, `size` m across, high and long, measured from `a`. */
export interface Block {
  key: string;
  /** First texel and number of texels: across, up, along. */
  at: Three;
  n: Three;
  a: Three;
  way: readonly [number, number];
  /** How much the floor rises per metre along the way. */
  slope: number;
  low: Three;
  size: Three;
  /** Fingerprint of the room it was traced for. */
  of: string;
}

export interface Plan {
  /** Size of the texture; the directions lie behind the colours, so it is twice as deep. */
  size: Three;
  file: string;
  blocks: Block[];
}

const PLAN = plan as unknown as Plan;
const BLOCKS = new Map(PLAN.blocks.map((b) => [b.key, b]));
/** What is in no room, and everything before the file is there, gets this much from all sides. */
export const PLAIN = 0.5;

/** From the axes of the room into the texture, 0..1 each: rows of a matrix. */
export function intoTexture(b: Block, [W, H, D]: Three): THREE.Matrix4 {
  const [x, z] = b.way;
  const [sx, sy, sz] = [b.n[0] / b.size[0] / W, b.n[1] / b.size[1] / H, b.n[2] / b.size[2] / (2 * D)];
  const across = new THREE.Vector4(z, 0, -x, -(b.a[0] * z - b.a[2] * x));
  const along = new THREE.Vector4(x, 0, z, -(b.a[0] * x + b.a[2] * z));
  const up = new THREE.Vector4(0, 1, 0, -b.a[1]).addScaledVector(along, -b.slope);
  const row = (v: THREE.Vector4, s: number, at: number, low: number) => [v.x * s, v.y * s, v.z * s, (v.w - low) * s + at] as const;
  return new THREE.Matrix4().set(...row(across, sx, b.at[0] / W, b.low[0]), ...row(up, sy, b.at[1] / H, b.low[1]), ...row(along, sz, b.at[2] / (2 * D), b.low[2]), 0, 0, 0, 1);
}

/** What the lamps of a place do at the moment: how bright, and how much of the light has turned red. */
export interface Glow {
  power: number;
  red: number;
}

const STEADY: Glow = { power: 1, red: 0 };

/** The light of a room for everything that stands in the axes of `frame`; to be hung on its objects as `userData.lit`. */
export class Lit {
  readonly rows = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
  /** Middles of the first and last texel. */
  readonly low = new THREE.Vector3();
  readonly high = new THREE.Vector3();
  /** How the frame lies in the scene: a quaternion. */
  readonly turn = new THREE.Vector4(0, 0, 0, 1);
  readonly glow = new THREE.Vector2(1, 0);
  private readonly into?: THREE.Matrix4;
  private readonly now = new THREE.Matrix4();
  private at = -1;

  constructor(key: string, private readonly frame: THREE.Object3D, private readonly lamps: Glow = STEADY) {
    const b = BLOCKS.get(key);
    const [W, H, D] = PLAN.size;
    const size = [W, H, 2 * D];
    const at = b?.at ?? [0, 0, 0];
    const n = b?.n ?? [1, 1, 1];
    for (let i = 0; i < 3; i++) {
      this.low.setComponent(i, (at[i] + 0.5) / size[i]);
      this.high.setComponent(i, (at[i] + n[i] - 0.5) / size[i]);
    }
    if (b) this.into = intoTexture(b, PLAN.size);
  }

  /** As it stands in this picture. */
  in(picture: number): this {
    if (picture === this.at) return this;
    this.at = picture;
    this.glow.set(this.lamps.power, this.lamps.red);
    if (!this.into) return this;
    const e = this.now.copy(this.frame.matrixWorld).invert().premultiply(this.into).elements;
    this.rows.forEach((r, i) => r.set(e[i], e[i + 4], e[i + 8], e[i + 12]));
    const { x, y, z, w } = TURN.setFromRotationMatrix(this.frame.matrixWorld);
    this.turn.set(x, y, z, w);
    return this;
  }
}

const TURN = new THREE.Quaternion();
const NOWHERE = new Lit("", new THREE.Object3D());

/** Of the nearest ancestor that has some. */
export function litOf(o: THREE.Object3D | null): Lit {
  for (let x = o; x; x = x.parent) if (x.userData.lit instanceof Lit) return x.userData.lit;
  return NOWHERE;
}

const RED = vec3(1, 0.06, 0.03);

/** What three.js hands to a light while it builds a material. */
interface Lighting {
  irradiance: THREE.Node<"vec3"> & { addAssign: (n: unknown) => void };
  reflectedLight: Record<"directDiffuse" | "directSpecular", { addAssign: (n: unknown) => void }>;
  lightingModel: { direct: (d: object, b: unknown) => void; indirectRadiance: (at: (way: THREE.Node<"vec3">) => unknown, b: unknown) => void };
}

class RoomLightNode extends THREE.AnalyticLightNode<RoomLight> {
  static get type() {
    return "RoomLightNode";
  }

  setup(builder: THREE.NodeBuilder): undefined {
    const of = <T,>(pick: (l: Lit) => T) => ({ object, renderId }: THREE.NodeFrame) => pick(litOf(object).in(renderId));
    const rows = [0, 1, 2].map((i) => uniform(new THREE.Vector4()).onObjectUpdate(of((l) => l.rows[i])));
    const low = uniform(new THREE.Vector3()).onObjectUpdate(of((l) => l.low));
    const high = uniform(new THREE.Vector3()).onObjectUpdate(of((l) => l.high));
    const turn = uniform(new THREE.Vector4(0, 0, 0, 1)).onObjectUpdate(of((l) => l.turn));
    const glow = uniform(new THREE.Vector2()).onObjectUpdate(of((l) => l.glow));
    const here = vec4(positionWorld, 1);
    // Half a cell out of the wall, where the points stand: right behind it the nearest lamp would count for everything.
    const [W, H, D] = PLAN.size;
    const out = vec3(...(rows.map((r) => dot(r.xyz.div(length(r.xyz).max(1e-6)), normalWorldGeometry)) as [never, never, never])).mul(vec3(0.5 / W, 0.5 / H, 0.25 / D));
    const at = vec3(...(rows.map((r) => dot(r, here)) as [never, never, never])).add(out).clamp(low, high).toVar();
    const map = texture3D(this.light!.map);
    const mean = map.sample(at).level(int(0)).rgb.toVar();
    const from = map.sample(at.add(vec3(0, 0, 0.5))).level(int(0)).xyz.toVar();
    const all = mix(mean, RED.mul(dot(mean, vec3(0.2126, 0.7152, 0.0722))).mul(2.2), glow.y).mul(glow.x).toVar();
    const much = length(from).toVar();
    // The one-sided share as a lamp far away, which models shapes and shines in metal; the rest from all around.
    const share = much.mul(0.5).min(1).toVar();
    const world = from.add(cross(turn.xyz, cross(turn.xyz, from).add(from.mul(turn.w))).mul(2)).div(max(much, 1e-4));
    const { context } = builder as unknown as { context: Lighting };
    // Where light comes from several sides, their mean way turns from one point to the next, and shine would draw lines: it
    // counts only as far as there is one side.
    const shine = vec3(0).toVar();
    const { directDiffuse, directSpecular } = context.reflectedLight;
    context.lightingModel.direct({
      lightDirection: cameraViewMatrix.transformDirection(world), lightColor: all.mul(share).mul(4), lightNode: this, reflectedLight: { ...context.reflectedLight, directDiffuse, directSpecular: shine },
    }, builder);
    directSpecular.addAssign(shine.mul(smoothstep(0.15, 0.5, share)));
    context.irradiance.addAssign(all.mul(share.oneMinus()));
    // What metal and lacquer mirror of the room: brighter towards the lamps
    const side = world.mul(much);
    context.lightingModel.indirectRadiance((way) => all.mul(dot(side, way).mul(0.75).add(1).max(0)).div(Math.PI), builder);
    return undefined;
  }
}

/** Lights everything in the scene by its `Lit`. */
export class RoomLight extends THREE.Light {
  readonly map: THREE.Data3DTexture;

  constructor() {
    super("#fff", 1);
    const [W, H, D] = PLAN.size;
    const data = new Uint16Array(W * H * 2 * D * 4);
    const plain = THREE.DataUtils.toHalfFloat(PLAIN);
    for (let i = 0; i < data.length / 2; i++) data[i] = plain;
    this.map = new THREE.Data3DTexture(data, W, H, 2 * D);
    this.map.format = THREE.RGBAFormat;
    this.map.type = THREE.HalfFloatType;
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }

  async load(): Promise<void> {
    const r = await fetch(PLAN.file);
    if (!r.ok) throw new Error(`${PLAN.file}: ${r.status}`);
    unpack(new Uint16Array(await r.arrayBuffer()), PLAN, this.map.image.data as unknown as Uint16Array);
    this.map.needsUpdate = true;
  }

  dispose(): void {
    super.dispose();
    this.map.dispose();
  }
}
RoomLight.registerNode(RoomLightNode);

/** The file holds one block after the other: first all colours, then all directions, three half floats each. */
export function unpack(file: Uint16Array, { size: [W, H, D], blocks }: Plan, into: Uint16Array): void {
  let i = 0;
  for (const { at, n } of blocks) {
    for (const deep of [0, D]) {
      for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) {
        const o = 4 * (at[0] + x + W * (at[1] + y + H * (at[2] + z + deep)));
        for (let c = 0; c < 3; c++) into[o + c] = file[i++];
      }
    }
  }
  if (i !== file.length) throw new Error("light: file and plan do not belong together");
}
