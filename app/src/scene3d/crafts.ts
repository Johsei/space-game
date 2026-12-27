// Ships and stations of the flight on the map: the same models, to scale, but in the map's own light,
// because the map draws with WebGL and the flight with WebGPU. Loaded only when the map is close enough.
import * as THREE from "three";

import { ShipModel, sortieScene } from "@/core/sortie";
import { buildAlbatross } from "@/probe3d/albatross";
import { buildCarillon } from "@/probe3d/carillon";
import { buildHeron } from "@/probe3d/heron";
import { buildLongshore, buildShip, buildStation, type Mat, type Materials } from "@/probe3d/models";
import { buildTidewater } from "@/probe3d/tidewater";

import { SPHERE_VERTEX } from "./shaders";

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
uniform vec3 uEarthPos;
uniform float uEarthR;
uniform vec3 uColor;
uniform vec3 uGlow;
uniform float uMetal;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunPos - vWorldPos);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  // Plates in slightly different tones with seams; from afar they melt into one.
  vec2 g = vUv * vec2(3.0, 2.0);
  vec2 e = abs(fract(g) - 0.5);
  float near = 1.0 - smoothstep(0.15, 0.7, max(fwidth(g.x), fwidth(g.y)));
  float plate = 1.0 + near * (0.16 * (hash(floor(g)) - 0.5) - 0.22 * smoothstep(0.46, 0.49, max(e.x, e.y)));
  // The Earth's shadow, with a soft edge.
  vec3 c = uEarthPos - vWorldPos;
  float along = dot(c, L);
  float sun = along < 0.0 ? 1.0 : smoothstep(uEarthR - 30.0, uEarthR + 90.0, length(c - L * along));
  vec3 D = normalize(c);
  float shine = max(dot(N, D), 0.0) * smoothstep(-0.35, 0.8, -dot(D, L));
  float diff = max(dot(N, L), 0.0) * sun;
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), mix(24.0, 60.0, uMetal)) * (0.12 + 0.5 * uMetal) * step(0.0, dot(N, L)) * sun;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  // A map has to stay readable by night: a little light comes from beside the camera.
  vec3 from = normalize(V + 0.7 * normalize(cross(V, D)) - 0.3 * D);
  float lamp = 0.05 + 0.34 * max(dot(N, from), 0.0) * (1.0 - 0.6 * diff) + 0.08 * rim;
  vec3 light = vec3(1.0, 0.97, 0.92) * diff * 1.05 + vec3(0.42, 0.6, 0.95) * shine * 0.42 + vec3(0.66, 0.78, 1.0) * lamp;
  gl_FragColor = vec4(uColor * plate * light + spec + uGlow, 1.0);
}
`;

/** Colour, how much metal, and own light of every surface of the flight's models. */
const SURFACES: Record<Mat, [color: string, metal?: number, glow?: string]> = {
  hull: ["#e4e6ea"], dark: ["#565b63"], steel: ["#a3a8b0", 0.8], orange: ["#d2622a"], blue: ["#3f5f86"], sand: ["#a58f6c"],
  foil: ["#c9cacc", 0.7], gold: ["#d9a24a", 0.8], radiator: ["#4a4446", 0, "#1c0802"], solar: ["#2c4a86", 0.6], nozzle: ["#8a7f78", 0.7],
  window: ["#0b0d11", 0.5, "#ffd9a0"], lamp: ["#e8f1ff", 0, "#f4f8ff"], red: ["#400", 0, "#ff3a2a"], green: ["#040", 0, "#3aff70"],
  shell: ["#c4c9d0"], bay: ["#aeb6c0", 0, "#5e554a"], panel: ["#223", 0, "#dcebff"], garden: ["#0d1f16", 0.3, "#223a24"],
  ember: ["#120904", 0, "#ff6a2a"], glass: ["#101c2b", 1], armor: ["#7f878e"], gun: ["#3a3f46", 0.4],
  meadow: ["#6d8a45", 0, "#4c6230"], pane: ["#8fb0c8", 0.2],
};

export interface Crafts {
  ship(model: ShipModel): THREE.Group;
  /** The levels of Carillon and the ring of Highwatch turn; how far says the core. */
  carillon: { group: THREE.Group; levels: THREE.Group[] };
  highwatch: { group: THREE.Group; spin: THREE.Group };
  longshore: { group: THREE.Group };
  /** Built when somebody first looks at it; its cylinder and fields turn, too. */
  tidewater(): { group: THREE.Group; living: THREE.Group; fields: THREE.Group };
  /** Bodies' places change with the map's origin: before every picture. */
  light(sun: THREE.Vector3, earth: THREE.Vector3, earthR: number): void;
  dispose(): void;
}

/** Everything here is in km like the map around it. `pause` lets the flight draw a picture between two models. */
export async function buildCrafts(pause: () => Promise<unknown>): Promise<Crafts> {
  const shared = { uSunPos: { value: new THREE.Vector3() }, uEarthPos: { value: new THREE.Vector3() }, uEarthR: { value: 6371 } };
  const surfaces = Object.fromEntries(Object.entries(SURFACES).map(([name, [color, metal = 0, glow = "#000"]]) => [name, new THREE.ShaderMaterial({
    vertexShader: SPHERE_VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      // The map's shaders write what the screen shows.
      uColor: { value: new THREE.Color(color).convertLinearToSRGB() }, uGlow: { value: new THREE.Color(glow).convertLinearToSRGB() },
      uMetal: { value: metal },
    },
  })])) as unknown as Materials;
  const made: THREE.Group[] = [];
  const finish = (inner: THREE.Object3D): THREE.Group => {
    // Lettering needs lamps, which the map does not have.
    const words: THREE.Mesh[] = [];
    inner.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) words.push(o);
    });
    for (const w of words) {
      w.removeFromParent();
      w.geometry.dispose();
      const m = w.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.dispose();
    }
    const group = new THREE.Group();
    group.add(inner);
    group.scale.setScalar(0.001);
    made.push(group);
    return group;
  };
  const carillon = buildCarillon(surfaces);
  await pause();
  const highwatch = buildStation(surfaces);
  highwatch.group.rotation.z = Math.PI / 2; // port along -x, as in the flight
  await pause();
  const longshore = buildLongshore(surfaces);
  longshore.rotation.z = -Math.PI / 2;
  surfaces.pane.visible = false; // the map has no glass one could see through
  let tidewater: ReturnType<Crafts["tidewater"]> | undefined;
  const build = { [ShipModel.Kestrel]: buildShip, [ShipModel.Heron]: buildHeron, [ShipModel.Albatross]: buildAlbatross };
  const ships = new Map<ShipModel, THREE.Group>();
  const first = (model: ShipModel): THREE.Group => {
    const inner = build[model](surfaces, "");
    // Models have the nose along y, the core along x.
    inner.rotation.z = -Math.PI / 2;
    const ship = finish(inner);
    ships.set(model, ship);
    return ship;
  };
  for (const model of [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross]) {
    await pause();
    first(model);
  }
  return {
    // Every one of a class is the same thing somewhere else.
    ship: (model) => (ships.get(model) ?? first(model)).clone(),
    carillon: { group: finish(carillon.group), levels: carillon.levels },
    highwatch: { group: finish(highwatch.group), spin: highwatch.spin },
    longshore: { group: finish(longshore) },
    tidewater: () => {
      if (!tidewater) {
        const { group, living, fields } = buildTidewater(surfaces, sortieScene().yard);
        tidewater = { group: finish(group), living, fields };
      }
      return tidewater;
    },
    light: (sun, earth, earthR) => {
      shared.uSunPos.value.copy(sun);
      shared.uEarthPos.value.copy(earth);
      shared.uEarthR.value = earthR;
    },
    dispose: () => {
      for (const g of made) g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      for (const m of Object.values(surfaces)) m.dispose();
    },
  };
}
