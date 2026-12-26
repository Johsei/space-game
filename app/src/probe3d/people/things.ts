// What people hold in their hand (E-064): the handgun everybody has, and a cup. In the axes of the right hand, see
// `Person.take`: x to the fingertips, y out of the palm, z to the thumb. One mesh each, colours at the corners.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

type V3 = readonly [number, number, number];

const paint = (g: THREE.BufferGeometry, color: string): THREE.BufferGeometry => {
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: 3 * n }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return g;
};
const box = (color: string, size: V3, at: V3, lean = 0) => paint(new THREE.BoxGeometry(...size).rotateY(lean).translate(...at), color);
/** A tube along x. */
const tube = (color: string, r: number, long: number, at: V3) => paint(new THREE.CylinderGeometry(r, r, long, 12).rotateZ(Math.PI / 2).translate(...at), color);

/** Where the hand closes around the grip, and where the muzzle is. */
const GRIP: V3 = [0.078, 0.034, 0];
export const MUZZLE: V3 = [0.262, 0.034, 0.058];

function pistolShape(): THREE.BufferGeometry {
  const [x, y] = GRIP;
  const [black, steel, light] = ["#15171b", "#4b5058", "#c06a1c"];
  const parts = [
    // Slide, with a ramp to the muzzle, and the frame under it
    box(steel, [0.176, 0.027, 0.03], [x + 0.088, y, 0.06]), box(steel, [0.03, 0.023, 0.022], [x + 0.168, y, 0.057]),
    box(black, [0.166, 0.024, 0.016], [x + 0.084, y, 0.038]),
    tube(black, 0.0075, 0.016, [MUZZLE[0] - 0.008, y, MUZZLE[2]]),
    // Grip, leaning back a little, and the foot of the magazine
    box(black, [0.044, 0.028, 0.105], [x + 0.012, y, -0.016], 0.2), box(steel, [0.05, 0.031, 0.01], [x + 0.001, y, -0.07], 0.2),
    // Trigger guard
    box(black, [0.05, 0.008, 0.005], [x + 0.064, y, 0.004]), box(black, [0.005, 0.008, 0.03], [x + 0.088, y, 0.018]),
    box(steel, [0.005, 0.006, 0.02], [x + 0.058, y, 0.02], -0.25),
    // Sights, and a strip that shows whose it is
    box(black, [0.012, 0.018, 0.007], [x + 0.008, y, 0.078]), box(black, [0.006, 0.004, 0.008], [x + 0.166, y, 0.078]),
    box(light, [0.07, 0.0282, 0.004], [x + 0.09, y, 0.052]),
  ];
  // Grooves to pull the slide back
  for (let i = 0; i < 5; i++) parts.push(box(black, [0.003, 0.0285, 0.02], [x + 0.012 + 0.008 * i, y, 0.061]));
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

function cupShape(): THREE.BufferGeometry {
  const at: V3 = [0.088, 0.052, 0.01];
  const up = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2).translate(...at);
  return mergeGeometries([
    paint(up(new THREE.CylinderGeometry(0.036, 0.031, 0.1, 18)), "#d8d5cc"),
    paint(up(new THREE.CylinderGeometry(0.0365, 0.0365, 0.012, 18).translate(0, 0.046, 0)), "#20242a"),
  ])!;
}

/** Both of them; every hand gets a copy. */
export class Things {
  private readonly stuff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 });
  private readonly shapes = { gun: pistolShape(), cup: cupShape() };

  make(what: keyof Things["shapes"]): THREE.Mesh {
    const m = new THREE.Mesh(this.shapes[what], this.stuff);
    // No shadow of their own: nobody sees it, and it would take a shader more in the middle of the game.
    m.receiveShadow = true;
    return m;
  }

  dispose(): void {
    for (const g of Object.values(this.shapes)) g.dispose();
    this.stuff.dispose();
  }
}
