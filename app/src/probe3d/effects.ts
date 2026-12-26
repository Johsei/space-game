// Cheap light for the fight: glowing dots (engines, trails, sparks, blasts) and streaks
// (rounds), each kind drawn in one go.
import { exp, Fn, smoothstep, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";
import { KEEP_NORMALS } from "./normals";

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const X = new THREE.Vector3(1, 0, 0);

function light(): THREE.MeshBasicNodeMaterial {
  return new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS,
  });
}

/** Fills an instanced mesh anew for every picture. */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private shown = 0;
  /** The most that was in use lately. */
  private peak = [0, 0];
  private calls = 0;
  protected readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly room: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, room);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < room; i++) {
      this.mesh.setMatrixAt(i, ZERO);
      this.mesh.setColorAt(i, this.c);
    }
  }

  begin(): void {
    this.n = 0;
  }

  protected put(color: THREE.Color, power: number): void {
    if (this.n >= this.room) return;
    this.mesh.setMatrixAt(this.n, this.m);
    this.mesh.setColorAt(this.n, this.c.copy(color).multiplyScalar(power));
    this.n++;
  }

  end(): void {
    // A picture that is left out never reaches the chip, and what was put away in it would stay there: all that was in use
    // in the last second or two is sent, too.
    if (++this.calls % 90 === 0) this.peak = [0, this.peak[0]];
    this.peak[0] = Math.max(this.peak[0], this.n, this.shown);
    const most = Math.max(...this.peak);
    for (let i = this.n; i < this.shown; i++) this.mesh.setMatrixAt(i, ZERO);
    this.shown = this.n;
    // Only what is in use goes to the graphics chip.
    for (const [a, wide] of [[this.mesh.instanceMatrix, 16], [this.mesh.instanceColor, 3]] as const) {
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, Math.max(1, most) * wide);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.dispose();
  }
}

export class Glows extends Pool {
  private readonly s = new THREE.Vector3();

  constructor(room: number) {
    const mat = light();
    mat.colorNode = Fn(() => {
      const r = uv().sub(0.5).length().mul(2);
      return vec3(exp(r.mul(r).mul(-7)).add(exp(r.mul(-22)).mul(1.5)).mul(smoothstep(1, 0.7, r)));
    })();
    super(new THREE.PlaneGeometry(1, 1), mat, room);
  }

  /** A dot facing the camera; `size` in m. */
  dot(at: THREE.Vector3, size: number, color: THREE.Color, power: number, camera: THREE.Camera): void {
    this.m.compose(at, camera.quaternion, this.s.setScalar(size));
    this.put(color, power);
  }

  /** A lamp on a hull: right beside it, it is a small bright thing and not a cloud of light. */
  lamp(at: THREE.Vector3, size: number, color: THREE.Color, power: number, camera: THREE.Camera): void {
    this.dot(at, Math.min(size, 0.1 * at.distanceTo(camera.position)), color, power, camera);
  }
}

export class Streaks extends Pool {
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();

  constructor(room: number, color?: THREE.ColorRepresentation) {
    const mat = light();
    mat.color.set(color ?? "#fff");
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1, true);
    g.rotateZ(-Math.PI / 2);
    super(g, mat, room);
  }

  /** A rod of light from `from` along `way`. */
  line(from: THREE.Vector3, way: THREE.Vector3, width: number, color: THREE.Color, power: number): void {
    const length = way.length();
    if (length < 1e-6) return;
    this.q.setFromUnitVectors(X, this.d.copy(way).divideScalar(length));
    this.m.compose(this.mid.copy(from).addScaledVector(way, 0.5), this.q, this.s.set(length, width, width));
    this.put(color, power);
  }
}
