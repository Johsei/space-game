// The hologram map of flight mode and fight: a small projection fixed to the screen, seen from
// behind and above the ship. The ship is in the middle, its nose points away from the viewer.
// Every thing stands on a stalk, so that height above or below the ship's own plane shows.
// Positions and the way ahead come from the core; this file only scales them.
import * as THREE from "three/webgpu";

import { HOLO, holoFloor, HoloLabel, holoMaterial, holoRing, holoShip } from "./holo";

/** Where the map stands on the screen: centre and width in CSS pixels. */
export interface ScopeSpot {
  x: number;
  y: number;
  size: number;
  /** Counts up with every tap: the next step of the scale. */
  zoom?: number;
  /** What the map is aligned to; unset = the ship. */
  axes?: "ship" | "orbit" | "ecliptic";
}

/** Many small shapes of light of one kind. */
export class Shapes {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();

  constructor(geometry: THREE.BufferGeometry, private readonly most: number) {
    const mat = new THREE.MeshBasicMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geometry, mat, most);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.n = 0;
  }

  add(at: THREE.Vector3, q: THREE.Quaternion, scale: THREE.Vector3, color: THREE.Color, power: number): void {
    if (this.n >= this.most) return;
    this.mesh.setMatrixAt(this.n, this.m.compose(at, q, scale));
    this.mesh.setColorAt(this.n, new THREE.Color(color).multiplyScalar(power));
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const LEVEL = new THREE.Quaternion();

/** The projection itself, radius 1. Things are given anew for every picture. */
export class Scope {
  readonly group = new THREE.Group();
  /** Turned towards the viewer; children in the map's frame. */
  protected readonly table = new THREE.Group();
  private readonly balls = new Shapes(new THREE.OctahedronGeometry(1, 1), 160);
  private readonly cones = new Shapes(new THREE.ConeGeometry(0.42, 1.5, 5).rotateX(-Math.PI / 2), 60);
  private readonly rods = new Shapes(new THREE.CylinderGeometry(1, 1, 1, 5), 160);
  private readonly discs = new Shapes(new THREE.RingGeometry(0.55, 1, 20).rotateX(-Math.PI / 2), 60);
  private readonly label = new HoloLabel(0.2);
  private readonly own = holoShip(0.17);
  private readonly shade: THREE.Mesh;
  private spot?: ScopeSpot;
  private grown = 0;

  constructor() {
    // Light alone would vanish before a bright Earth: a dark glass behind it.
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), new THREE.MeshBasicMaterial({
      color: "#020814", transparent: true, opacity: 0.8, depthTest: false, depthWrite: false,
    }));
    this.table.add(holoFloor(1), holoRing(1, 0.014, holoMaterial(HOLO.line, 1.2).mat), this.own,
      this.balls.mesh, this.cones.mesh, this.rods.mesh, this.discs.mesh);
    this.table.rotation.x = 0.88;
    this.table.position.y = -0.1;
    this.label.sprite.position.set(-0.72, -0.92, 0.1);
    this.group.add(this.shade, this.table, this.label.sprite);
    this.group.visible = false;
    this.group.matrixAutoUpdate = false;
    this.settle();
  }

  /** Everything lies over the picture, whatever its depth. Call after adding parts. */
  protected settle(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) && !(o instanceof THREE.Sprite)) return;
      o.renderOrder = o === this.shade ? 900 : 901;
      (o.material as THREE.Material).depthTest = false;
      o.castShadow = o.receiveShadow = false;
    });
  }

  /** Parts that stay, in the map's frame. */
  addPart(...o: THREE.Object3D[]): void {
    this.table.add(...o);
    this.settle();
  }

  setSpot(spot: ScopeSpot | undefined): void {
    this.spot = spot;
  }

  /** Attitude of the ship on a map that does not turn with it; both in the map's frame. */
  setShip(nose: THREE.Vector3, up: THREE.Vector3): void {
    const right = nose.clone().cross(up);
    this.own.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nose.clone().negate()));
  }

  get on(): boolean {
    return this.spot !== undefined;
  }

  /** Fixes the map to its place on the screen; after the camera has moved. */
  place(camera: THREE.PerspectiveCamera, width: number, height: number, show: boolean, dt: number): void {
    this.grown += ((show && this.spot ? 1 : 0) - this.grown) * (1 - Math.exp(-dt * 7));
    this.group.visible = this.grown > 0.02 && this.spot !== undefined;
    if (!this.spot || !this.group.visible) return;
    const away = 4;
    const unit = (2 * away * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    const x = (this.spot.x - width / 2) * unit;
    const y = (height / 2 - this.spot.y) * unit;
    // Unfolds like a projector being switched on.
    const s = (this.spot.size / 2.24) * unit;
    // Off the middle of the picture perspective would pull the table askew: this shear undoes it.
    this.group.matrix.set(1, 0, -x / away, x, 0, 1, -y / away, y, 0, 0, 1, -away, 0, 0, 0, 1)
      .scale(new THREE.Vector3(s * Math.min(1, this.grown * 1.4), s * this.grown, s)).premultiply(camera.matrixWorld);
    this.group.matrixWorldNeedsUpdate = true;
  }

  begin(text: string): void {
    this.label.set(text);
    for (const s of [this.balls, this.cones, this.rods, this.discs]) s.begin();
  }

  end(): void {
    for (const s of [this.balls, this.cones, this.rods, this.discs]) s.end();
  }

  dot(at: THREE.Vector3, size: number, color: THREE.Color, power = 1): void {
    this.balls.add(at, LEVEL, new THREE.Vector3().setScalar(size), color, power);
  }

  /** An arrowhead with its tip along `course` (map's frame). */
  arrow(at: THREE.Vector3, course: THREE.Vector3, size: number, color: THREE.Color, power = 1): void {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), course.clone().normalize());
    this.cones.add(at, q, new THREE.Vector3().setScalar(size), color, power);
  }

  rod(a: THREE.Vector3, b: THREE.Vector3, width: number, color: THREE.Color, power = 1): void {
    const way = b.clone().sub(a);
    const long = way.length();
    if (long < 1e-4) return;
    this.rods.add(a.clone().addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, way.divideScalar(long)),
      new THREE.Vector3(width, long, width), color, power);
  }

  /** The stalk from the ship's plane up or down to a thing, with a ring at its foot. */
  stalk(at: THREE.Vector3, color: THREE.Color): void {
    const foot = new THREE.Vector3(at.x, 0, at.z);
    this.rod(foot, at, 0.011, color, 0.9);
    this.discs.add(foot, LEVEL, new THREE.Vector3().setScalar(0.055), color, 0.9);
  }

  dispose(): void {
    this.label.dispose();
    for (const s of [this.balls, this.cones, this.rods, this.discs]) s.mesh.dispose();
  }
}
