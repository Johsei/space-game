// Hologram parts for cockpit and flight mode: light only, drawn additively. Lines are thin tubes,
// because GPUs draw plain lines one pixel wide.
import {
  dot, float, Fn, fract, max, mix, normalize, normalView, positionLocal, positionViewDirection, positionWorld, smoothstep, texture,
  time, uniform, uv, vec2, vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { KEEP_NORMALS } from "./normals";

export const HOLO = {
  line: "#4fb8ff", dim: "#2a6ea8", land: "#7fe0ff", moon: "#cfe6ff", ship: "#7dffb0", burn: "#ffb35c", warn: "#ff6a4a", text: "#bfeaff",
} as const;

function light(side: THREE.Side = THREE.DoubleSide): THREE.MeshBasicNodeMaterial {
  return new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS });
}

/** Fine lines running through everything projected, and a very slight flicker. */
const scan = () => fract(positionWorld.y.mul(190).sub(time.mul(0.6))).sub(0.5).abs().mul(0.5).add(0.78)
  .mul(time.mul(31).sin().mul(0.025).add(0.975));

/** A plain glowing material; `power` may be changed later. */
export function holoMaterial(color: THREE.ColorRepresentation, power = 1) {
  const c = new THREE.Color(color);
  const strength = uniform(power);
  const mat = light();
  mat.colorNode = Fn(() => vec3(c.r, c.g, c.b).mul(strength).mul(scan()))();
  return { mat, strength };
}

/** A surface of light: bright at its outline, almost clear in the middle. */
export function holoShell(color: THREE.ColorRepresentation, power = 1): THREE.MeshBasicNodeMaterial {
  const c = new THREE.Color(color);
  const mat = light(THREE.FrontSide);
  mat.colorNode = Fn(() => {
    const rim = float(1).sub(dot(normalize(normalView), positionViewDirection).abs());
    return vec3(c.r, c.g, c.b).mul(rim.pow(2).mul(0.9).add(0.1)).mul(power).mul(scan());
  })();
  return mat;
}

/** A globe of points: `map` decides where the points are bright. */
export function holoGlobe(radius: number, map: THREE.Texture | undefined, color: THREE.ColorRepresentation): THREE.Mesh {
  const c = new THREE.Color(color);
  const mat = light(THREE.FrontSide);
  mat.colorNode = Fn(() => {
    const at = uv();
    const rows = 58;
    const row = at.y.mul(rows);
    const cell = vec2(fract(at.x.mul(rows * 2)).sub(0.5), fract(row).sub(0.5));
    const spot = smoothstep(0.46, 0.2, cell.length());
    const ground = map ? texture(map, at).r : float(0.4);
    const rim = float(1).sub(dot(normalize(normalView), positionViewDirection).abs());
    const grid = max(smoothstep(0.03, 0.0, fract(at.x.mul(12)).sub(0.5).abs()), smoothstep(0.03, 0.0, fract(at.y.mul(6)).sub(0.5).abs()));
    return vec3(c.r, c.g, c.b).mul(ground.mul(spot).mul(1.1).add(rim.pow(2.2).mul(1.3)).add(grid.mul(0.12)).add(0.05)).mul(scan());
  })();
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), mat);
}

/** A tube of light along `points`; undefined with fewer than two different points. */
export function holoLine(points: readonly THREE.Vector3[], radius: number, material: THREE.Material): THREE.Mesh | undefined {
  const clean = points.filter((p, i) => i === 0 || p.distanceToSquared(points[i - 1]) > 1e-9);
  if (clean.length < 2) return undefined;
  const curve = new THREE.CatmullRomCurve3(clean, false, "centripetal");
  return new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(400, clean.length * 3), radius, 5), material);
}

export function holoRing(radius: number, width: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.TorusGeometry(radius, width, 5, 96);
  g.rotateX(Math.PI / 2);
  return new THREE.Mesh(g, material);
}

/** The floor of the projection: rings and spokes fading outwards. */
export function holoFloor(radius: number): THREE.Mesh {
  const c = new THREE.Color(HOLO.line);
  const mat = light();
  mat.colorNode = Fn(() => {
    const p = positionLocal.xz.div(radius);
    const r = p.length();
    const rings = smoothstep(0.07, 0.0, fract(r.mul(6)).sub(0.5).abs());
    const angle = p.y.atan(p.x).div(2 * Math.PI).add(0.5);
    const spokes = smoothstep(0.012, 0.0, fract(angle.mul(24)).sub(0.5).abs().mul(r.add(0.15)));
    const sweep = fract(angle.sub(time.mul(0.12))).pow(10).mul(0.35);
    return vec3(c.r, c.g, c.b).mul(rings.mul(0.32).add(spokes.mul(0.16)).add(sweep)).mul(smoothstep(1, 0.55, r)).mul(0.75);
  })();
  const g = new THREE.CircleGeometry(radius, 64);
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

/** The light rising from the projector, from radius `r0` to `r1` over `height`. */
export function holoCone(r0: number, r1: number, height: number): THREE.Mesh {
  const c = new THREE.Color(HOLO.line);
  const mat = light();
  mat.colorNode = Fn(() => {
    const facing = dot(normalize(normalView), positionViewDirection).abs();
    return vec3(c.r, c.g, c.b).mul(mix(0.2, 0, uv().y.pow(0.6))).mul(smoothstep(0, 0.7, facing)).mul(scan());
  })();
  const g = new THREE.CylinderGeometry(r1, r0, height, 48, 1, true);
  g.translate(0, height / 2, 0);
  return new THREE.Mesh(g, mat);
}

/** Text that always faces the viewer; `size` is the height of the line in m. */
export class HoloLabel {
  readonly sprite: THREE.Sprite;
  private readonly canvas = document.createElement("canvas");
  private readonly map: THREE.CanvasTexture;
  private shown = "";

  constructor(private readonly size: number, private readonly color: string = HOLO.text) {
    this.canvas.width = 512;
    this.canvas.height = 64;
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteNodeMaterial({ map: this.map, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS });
    this.sprite = new THREE.Sprite(mat);
    this.sprite.scale.set(size * 8, size, 1);
    this.sprite.renderOrder = 20;
  }

  set(text: string): void {
    if (text === this.shown) return;
    this.shown = text;
    const g = this.canvas.getContext("2d")!;
    g.clearRect(0, 0, 512, 64);
    g.font = "600 44px system-ui, -apple-system, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = this.color;
    g.fillText(text, 256, 34, 500);
    this.map.needsUpdate = true;
    this.sprite.scale.set(this.size * 8, this.size, 1);
  }

  dispose(): void {
    this.map.dispose();
    this.sprite.material.dispose();
  }
}

/** A small arrowhead with its tip along -z: the own ship in a hologram. */
export function holoShip(size: number, color: THREE.ColorRepresentation = HOLO.ship): THREE.Mesh {
  const g = new THREE.ConeGeometry(size * 0.36, size, 4);
  g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, holoMaterial(color, 1.5).mat);
}
