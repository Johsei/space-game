// Parts to build ship and station from: every part gets texture coordinates in metres, and all
// parts of one material end up in one mesh, so a detailed model costs few draw calls.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";

import { TILE_M } from "./textures";

export type V3 = readonly [number, number, number];

/** Thin lights: drawn as lines (`line`), or they would break up into dashes a few metres away. */
const LINES: ReadonlySet<string> = new Set(["strip"]);

const UP = new THREE.Vector3(0, 1, 0);

/** Scales the texture coordinates to metres: `u` and `v` are the lengths one unit covers. */
function metric(g: THREE.BufferGeometry, u: number, v: number, whole = false): THREE.BufferGeometry {
  const uv = g.getAttribute("uv");
  // Around a cylinder the tile has to repeat a whole number of times.
  const su = whole ? Math.max(1, Math.round(u / TILE_M)) : u / TILE_M;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, (uv.getY(i) * v) / TILE_M);
  return g;
}

/** How far a round thing may lie inside its true outline, m: when somebody is close by, and in a coarse model as a share of
 *  the size its smallest parts have. */
const CLOSE_M = 0.025;
const COARSE = 0.035;
const ROUGH = 0.18;

/** Corners around something of radius `r` so that its outline is off by `error` at most, up to `most`. */
const around = (r: number, error: number, most: number, least: number): number =>
  Math.min(most, Math.max(least, r > error ? Math.ceil(Math.PI / Math.acos(1 - error / r)) : 0));

/** The same thing with corners as if it could be off by this much, m. */
type Maker = (error: number) => THREE.BufferGeometry;

/** Kept of a part to make it anew, coarser: how, and where it stands. */
interface Part {
  flat: THREE.BufferGeometry;
  make?: Maker;
  at: THREE.Matrix4;
}

/** For the forms that have them: how to put together a coarse one, and what has been put together. All copies of a model
 *  share it. */
const coarser = new WeakMap<THREE.BufferGeometry, { make: Maker; fine: number; made?: THREE.BufferGeometry }>();

/** The form as it is enough from some way off, with half of the triangles, or as a dot in the distance (`rough`), with a
 *  fifth of them. The same one if there is nothing to save. */
export function coarse(form: THREE.BufferGeometry, rough = false): THREE.BufferGeometry {
  const of = coarser.get(form);
  if (!of) return form;
  // Those as dots only go into a model that is put together once (far.ts).
  if (rough) return of.make(ROUGH * of.fine);
  return (of.made ??= of.make(COARSE * of.fine));
}

export class Kit<M extends string> {
  private readonly parts = new Map<M, Part[]>();
  private readonly stack = [new THREE.Matrix4()];

  /** `afar`: nobody gets nearer than some metres, so thin round parts need fewer corners. */
  constructor(private readonly afar = false) {}

  /** Corners around something of radius `r` when nobody says how many; `most` for big ones. */
  private corners(r: number, most: number): number {
    return this.afar ? Math.min(most, Math.round(14 + 6 * r)) : most;
  }

  add(material: M, flat: THREE.BufferGeometry, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    this.put(material, flat, at, rot);
  }

  /** `make` can make the part again with fewer corners, before it was put in its place. */
  private put(material: M, flat: THREE.BufferGeometry, at: V3, rot: V3, make?: Maker): void {
    const way = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at).premultiply(this.stack.at(-1)!);
    const part: Part = { flat: placed(flat, way), make: this.afar ? make : undefined, at: way };
    const list = this.parts.get(material);
    if (list) list.push(part);
    else this.parts.set(material, [part]);
  }

  /** The first form of a round part: with as many corners as were asked for, but no more than one can see. */
  private round(material: M, make: Maker, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    this.put(material, make(this.afar ? CLOSE_M : 0), at, rot, make);
  }

  /** Everything added inside `build` is placed relative to this frame. */
  within(at: V3, rot: V3, build: () => void): void {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at);
    this.stack.push(this.stack.at(-1)!.clone().multiply(m));
    build();
    this.stack.pop();
  }

  /** The same with a frame given by where its x and z axis point; y follows. */
  frame(at: V3, x: V3, z: V3, build: () => void): void {
    const zz = new THREE.Vector3(...z).normalize();
    const xx = new THREE.Vector3(...x);
    xx.addScaledVector(zz, -xx.dot(zz)).normalize();
    const m = new THREE.Matrix4().makeBasis(xx, new THREE.Vector3().crossVectors(zz, xx), zz).setPosition(...at);
    this.stack.push(this.stack.at(-1)!.clone().multiply(m));
    build();
    this.stack.pop();
  }

  /** Closed hull through outlines with the same number of corners, one after the other. Edges
   *  stay sharp; an outline may shrink to a point or a line. */
  loft(material: M, rings: readonly (readonly V3[])[]): void {
    const at = rings.map((r) => r.map((p) => new THREE.Vector3(...p)));
    const n = at[0].length;
    const around = at.map((r) => {
      let s = 0;
      return [0, ...r.map((p, i) => (s += p.distanceTo(r[(i + 1) % n])))];
    });
    const pos: number[] = [];
    const uv: number[] = [];
    const tri = (...c: [THREE.Vector3, number, number][]) => {
      if (new THREE.Triangle(c[0][0], c[1][0], c[2][0]).getArea() < 1e-6) return;
      for (const [p, u, v] of c) {
        pos.push(p.x, p.y, p.z);
        uv.push(u / TILE_M, v / TILE_M);
      }
    };
    let along = 0;
    for (let r = 0; r + 1 < at.length; r++) {
      const [a, b] = [at[r], at[r + 1]];
      const step = a.reduce((s, p, i) => s + p.distanceTo(b[i]), 0) / n;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p: [THREE.Vector3, number, number][] = [
          [a[i], around[r][i], along], [a[j], around[r][i + 1], along], [b[j], around[r + 1][i + 1], along + step], [b[i], around[r + 1][i], along + step],
        ];
        tri(p[0], p[1], p[2]);
        tri(p[0], p[2], p[3]);
      }
      along += step;
    }
    for (const [ring, back] of [[at[0], true], [at.at(-1)!, false]] as const) {
      const normal = new THREE.Vector3();
      ring.forEach((p, i) => normal.add(new THREE.Vector3().crossVectors(p, ring[(i + 1) % n])));
      if (normal.length() < 1e-6) continue;
      normal.normalize();
      const x = new THREE.Vector3().subVectors(ring[1], ring[0]).normalize();
      const y = new THREE.Vector3().crossVectors(normal, x);
      const flat = ring.map((p) => new THREE.Vector2(p.dot(x), p.dot(y)));
      for (const f of THREE.ShapeUtils.triangulateShape(flat, [])) {
        const c = f.map((i) => [ring[i], flat[i].x, flat[i].y] as [THREE.Vector3, number, number]);
        if (back) c.reverse();
        tri(c[0], c[1], c[2]);
      }
    }
    // Outlines may run either way round; what counts is that the faces look outwards.
    let volume = 0;
    for (let i = 0; i < pos.length; i += 9) {
      volume += pos[i] * (pos[i + 4] * pos[i + 8] - pos[i + 5] * pos[i + 7]) + pos[i + 1] * (pos[i + 5] * pos[i + 6] - pos[i + 3] * pos[i + 8])
        + pos[i + 2] * (pos[i + 3] * pos[i + 7] - pos[i + 4] * pos[i + 6]);
    }
    if (volume < 0) {
      for (let i = 0; i < pos.length; i += 9) for (let c = 0; c < 3; c++) [pos[i + c], pos[i + 6 + c]] = [pos[i + 6 + c], pos[i + c]];
      for (let i = 0; i < uv.length; i += 6) for (let c = 0; c < 2; c++) [uv[i + c], uv[i + 4 + c]] = [uv[i + 4 + c], uv[i + c]];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.add(material, g);
  }

  /** Pipe along a smooth curve; `every` > 0 puts ribs of `rib` around it at that distance. */
  pipe(material: M, points: readonly V3[], r: number, seg = 10, every = 0, rib: M = material): void {
    if (LINES.has(material)) return this.line(material, new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal").getPoints(8 * points.length).map((p) => p.toArray()), 2 * r);
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal");
    const long = curve.getLength();
    const steps = Math.max(4, Math.min(64, Math.round(long / (r * 2)))) * (points.length > 2 ? 1 : 0) || 1;
    this.round(material, (error) => metric(new THREE.TubeGeometry(curve, error > CLOSE_M ? Math.ceil(steps / 2) : steps, r, around(r, error, seg, 3)), long, 2 * Math.PI * r));
    for (let i = 0; every && i <= Math.floor(long / every); i++) {
      const t = Math.min(1, (i * every) / long);
      const g = metric(new THREE.TorusGeometry(r * 1.03, r * 0.13, this.afar ? 5 : 6, this.afar ? around(r, CLOSE_M, seg * 2, 8) : seg * 2), 2 * Math.PI * r, 1);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(t)));
      this.add(rib, g, curve.getPointAt(t).toArray());
    }
  }

  /** A line `width` m thick through these points for a material of lines.ts: a corner carries the way of the line as its
   *  normal, and its side and the width as texture coordinates. */
  line(material: M, points: readonly V3[], width: number): void {
    const [at, way, side, index]: number[][] = [[], [], [], []];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const n = at.length / 3;
      for (const p of [a, b]) for (const s of [-1, 1]) {
        at.push(...p);
        way.push(...b.map((x, k) => (x - a[k]) / long));
        side.push(s, width);
      }
      index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(way, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(side, 2));
    g.setIndex(index);
    this.add(material, g);
  }

  /** Only the front of a flat box: for windows and lights in a wall, of which nobody sees more. */
  pane(material: M, w: number, h: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    this.add(material, metric(new THREE.PlaneGeometry(w, h), w, h), at, rot);
  }

  /** Cylinder or cone along y. */
  tube(material: M, bottom: number, top: number, h: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], seg = this.corners(Math.max(bottom, top), 48), open = false): void {
    const r = Math.max(bottom, top);
    // Few corners are meant: a prism.
    const make = (error: number) => metric(new THREE.CylinderGeometry(top, bottom, h, seg > 10 ? around(r, error, seg, 5) : seg, 1, open), 2 * Math.PI * r, h, true);
    this.round(material, make, at, rot);
  }

  box(material: M, w: number, h: number, d: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], round = 0): void {
    if (LINES.has(material)) {
      const size = [w, h, d];
      const long = size.indexOf(Math.max(...size));
      const end = (s: number) => size.map((x, i) => (i === long ? (s * x) / 2 : 0)) as unknown as V3;
      return this.within(at, rot, () => this.line(material, [end(-1), end(1)], Math.max(...size.filter((_, i) => i !== long))));
    }
    const make = (soft: boolean) => this.boxed(soft ? new RoundedBoxGeometry(w, h, d, 1, round) : new THREE.BoxGeometry(w, h, d), [w, h, d], at);
    this.put(material, make(round > 0), at, rot, round > 0 ? (error) => make(round > 2 * error) : undefined);
  }

  /** Texture coordinates of a box in metres. */
  private boxed(g: THREE.BufferGeometry, [w, h, d]: V3, at: V3): THREE.BufferGeometry {
    const uv = g.getAttribute("uv");
    const per = uv.count / 6; // six sides: +x -x +y -y +z -z
    const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const s = Math.floor(i / per);
      // Each side starts elsewhere on the tile, so boxes in a row do not look alike.
      uv.setXY(i, (uv.getX(i) * size[s][0] + s * 1.7 + at[0] * 0.37) / TILE_M, (uv.getY(i) * size[s][1] + at[1] * 0.41) / TILE_M);
    }
    return g;
  }

  /** Straight rod between two points. */
  rod(material: M, a: V3, b: V3, r: number, seg = 6): void {
    if (LINES.has(material)) return this.line(material, [a, b], 2 * r);
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const long = dir.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
    this.round(material, (error) => metric(new THREE.CylinderGeometry(r, r, long, around(r, error, seg, error > CLOSE_M ? 3 : 5), 1, true), 1, long).applyQuaternion(turn), from.addScaledVector(dir, 0.5).toArray());
  }

  /** Square lattice girder along y from `y0` to `y1`. */
  truss(material: M, y0: number, y1: number, half: number, r: number): void {
    const bays = Math.max(1, Math.round((y1 - y0) / (2 * half)));
    const h = (y1 - y0) / bays;
    const corner = [[-half, -half], [half, -half], [half, half], [-half, half]];
    corner.forEach(([x, z], c) => {
      this.rod(material, [x, y0, z], [x, y1, z], r * 1.5, 8);
      const [x2, z2] = corner[(c + 1) % 4];
      for (let i = 0; i <= bays; i++) {
        const y = y0 + i * h;
        this.rod(material, [x, y, z], [x2, y, z2], r);
        if (i < bays) this.rod(material, i % 2 ? [x, y, z] : [x2, y, z2], i % 2 ? [x2, y + h, z2] : [x, y + h, z], r);
      }
    });
  }

  /** Body of revolution around y; `profile` are pairs of radius and height from one end to the
   *  other. */
  lathe(material: M, profile: readonly (readonly [number, number])[], at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0],
    seg = this.corners(Math.max(...profile.map(([r]) => r)), 56)): void {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    // The faces look outwards only when the outline runs upwards.
    if (pts[0].y > pts.at(-1)!.y) pts.reverse();
    const length = pts.reduce((s, p, i) => (i ? s + p.distanceTo(pts[i - 1]) : 0), 0);
    const widest = Math.max(...pts.map((p) => p.x));
    this.round(material, (error) => metric(new THREE.LatheGeometry(pts, seg > 10 ? around(widest, error, seg, 6) : seg), 2 * Math.PI * widest, length, true), at, rot);
  }

  torus(material: M, radius: number, tube: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 12, seg = this.corners(radius, 64)): void {
    if (LINES.has(material)) {
      const points = Array.from({ length: seg + 1 }, (_, i): V3 => [radius * Math.cos((i * 2 * Math.PI) / seg), radius * Math.sin((i * 2 * Math.PI) / seg), 0]);
      return this.within(at, rot, () => this.line(material, points, 2 * tube));
    }
    const make = (error: number) => metric(new THREE.TorusGeometry(radius, tube, around(tube, error, sides, error > CLOSE_M ? 3 : 5), around(radius + tube, error, seg, 6)), 2 * Math.PI * radius, 2 * Math.PI * tube, true);
    this.round(material, make, at, rot);
  }

  /** One mesh for every material; the kit is empty afterwards. Parts smaller than `fine` m across go into meshes of their own,
   *  which cast no shadow and which are hidden from afar (far.ts). */
  build(materials: Record<M, THREE.Material>, shadows = true, fine = 0): THREE.Group {
    const group = new THREE.Group();
    for (const [name, list] of this.parts) {
      const small = ({ flat }: Part) => {
        if (fine === 0) return false;
        flat.computeBoundingBox();
        return flat.boundingBox!.getSize(new THREE.Vector3()).length() < fine;
      };
      const [big, little]: Part[][] = [[], []];
      for (const p of list) (small(p) ? little : big).push(p);
      for (const parts of [big, little]) {
        if (parts.length === 0) continue;
        const form = mergeGeometries(parts.map((p) => p.flat));
        const mesh = new THREE.Mesh(form, materials[name]);
        if (fine > 0 && parts.some((p) => p.make)) {
          let [corner, index] = [0, 0];
          // What cannot be made anew is taken out of the whole again: kept beside it, it would take as much room once more.
          const how = parts.map(({ flat, make, at }) => {
            const [c, i, cs, is] = [corner, index, flat.getAttribute("position").count, flat.index!.count];
            [corner, index] = [corner + cs, index + is];
            return (error: number) => (make ? placed(make(error), at) : cut(form, c, cs, i, is));
          });
          coarser.set(form, { make: (error) => mergeGeometries(how.map((f) => f(error))), fine });
        }
        parts.forEach(({ flat }) => flat.dispose());
        const solid = !materials[name].transparent;
        mesh.castShadow = shadows && solid && parts === big;
        mesh.receiveShadow = solid;
        mesh.userData.fine = parts === little;
        group.add(mesh);
      }
    }
    // The makers of round parts remember the kit: with its parts it took 90 MB for all models.
    this.parts.clear();
    return group;
  }
}

/** Marks something as big enough to be shown in as much detail as its own distance asks for (far.ts). */
export function chunk<T extends THREE.Object3D>(o: T): T {
  o.userData.chunk = true;
  return o;
}

/** Some of the parts of a form that was put together from many. */
function cut(form: THREE.BufferGeometry, corner: number, corners: number, index: number, indices: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(form.attributes)) {
    const { array, itemSize } = a as THREE.BufferAttribute;
    g.setAttribute(name, new THREE.BufferAttribute(array.slice(corner * itemSize, (corner + corners) * itemSize), itemSize));
  }
  g.setIndex(Array.from(form.index!.array.slice(index, index + indices), (i) => i - corner));
  return g;
}

/** A part where it belongs, with what all parts of a mesh need to have. */
function placed(g: THREE.BufferGeometry, at: THREE.Matrix4): THREE.BufferGeometry {
  // All parts of a mesh need an index or none. With one, a corner that several triangles share
  // is worked out once: a third of the work for everything round.
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute("position").count }, (_, i) => i));
  g.applyMatrix4(at);
  for (const name of Object.keys(g.attributes)) {
    if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
  }
  g.clearGroups();
  return g;
}

/** Takes a copy of a model out of the picture for good. Copies share geometry and material, and the renderer keeps what it
 *  has prepared for a mesh, buffers on the graphics chip among it, for as long as these two live. */
export function forget(copy: THREE.Object3D): void {
  copy.removeFromParent();
  copy.traverse((o) => o.dispatchEvent({ type: "dispose" } as never));
}
