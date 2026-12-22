// Parts to build ship and station from: every part gets texture coordinates in metres, and all
// parts of one material end up in one mesh, so a detailed model costs few draw calls.
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

import { TILE_M } from "./textures";

type V3 = readonly [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

/** Scales the texture coordinates to metres: `u` and `v` are the lengths one unit covers. */
function metric(g: THREE.BufferGeometry, u: number, v: number, whole = false): THREE.BufferGeometry {
  const uv = g.getAttribute("uv");
  // Around a cylinder the tile has to repeat a whole number of times.
  const su = whole ? Math.max(1, Math.round(u / TILE_M)) : u / TILE_M;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, (uv.getY(i) * v) / TILE_M);
  return g;
}

export class Kit<M extends string> {
  private readonly parts = new Map<M, THREE.BufferGeometry[]>();
  private readonly stack = [new THREE.Matrix4()];

  add(material: M, g: THREE.BufferGeometry, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): void {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
    flat.applyMatrix4(this.stack.at(-1)!);
    for (const name of Object.keys(flat.attributes)) {
      if (!["position", "normal", "uv"].includes(name)) flat.deleteAttribute(name);
    }
    flat.clearGroups();
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  /** Everything added inside `build` is placed relative to this frame. */
  within(at: V3, rot: V3, build: () => void): void {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at);
    this.stack.push(this.stack.at(-1)!.clone().multiply(m));
    build();
    this.stack.pop();
  }

  /** Cylinder or cone along y. */
  tube(material: M, bottom: number, top: number, h: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], seg = 48, open = false): void {
    const g = new THREE.CylinderGeometry(top, bottom, h, seg, 1, open);
    this.add(material, metric(g, 2 * Math.PI * Math.max(bottom, top), h, true), at, rot);
  }

  box(material: M, w: number, h: number, d: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], round = 0): void {
    const g: THREE.BufferGeometry = round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
    const flat = g.index ? g.toNonIndexed() : g;
    const uv = flat.getAttribute("uv");
    const per = uv.count / 6; // six sides: +x -x +y -y +z -z
    const size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const s = Math.floor(i / per);
      // Each side starts elsewhere on the tile, so boxes in a row do not look alike.
      uv.setXY(i, (uv.getX(i) * size[s][0] + s * 1.7 + at[0] * 0.37) / TILE_M, (uv.getY(i) * size[s][1] + at[1] * 0.41) / TILE_M);
    }
    this.add(material, flat, at, rot);
  }

  /** Straight rod between two points. */
  rod(material: M, a: V3, b: V3, r: number, seg = 6): void {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const g = metric(new THREE.CylinderGeometry(r, r, dir.length(), seg, 1, true), 1, dir.length());
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize()));
    this.add(material, g, from.addScaledVector(dir, 0.5).toArray());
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
  lathe(material: M, profile: readonly (readonly [number, number])[], at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], seg = 56): void {
    const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
    // The faces look outwards only when the outline runs upwards.
    if (pts[0].y > pts.at(-1)!.y) pts.reverse();
    const length = pts.reduce((s, p, i) => (i ? s + p.distanceTo(pts[i - 1]) : 0), 0);
    this.add(material, metric(new THREE.LatheGeometry(pts, seg), 2 * Math.PI * Math.max(...pts.map((p) => p.x)), length, true), at, rot);
  }

  torus(material: M, radius: number, tube: number, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 12, seg = 64): void {
    this.add(material, metric(new THREE.TorusGeometry(radius, tube, sides, seg), 2 * Math.PI * radius, 2 * Math.PI * tube, true), at, rot);
  }

  build(materials: Record<M, THREE.Material>, shadows = true): THREE.Group {
    const group = new THREE.Group();
    for (const [name, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[name]);
      list.forEach((g) => g.dispose());
      const solid = !materials[name].transparent;
      mesh.castShadow = shadows && solid;
      mesh.receiveShadow = solid;
      group.add(mesh);
    }
    return group;
  }
}
