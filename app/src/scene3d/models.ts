// Simple models of the ship and the four stations, to scale in km (the ship is 60 m long).
// Placeholder shapes that read well at a glance: thrust axis y, nose up. No physics here.

import * as THREE from "three";

import type { PlaceKey } from "@/core/game";

import { SPHERE_VERTEX } from "./shaders";

const HULL_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
uniform vec3 uColor;
uniform float uGlow;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunPos - vWorldPos);
  vec3 V = normalize(cameraPosition - vWorldPos);
  if (dot(N, V) < 0.0) N = -N;
  // Plating: thin darker seams.
  vec2 g = abs(fract(vUv * vec2(12.0, 6.0)) - 0.5);
  float seam = 1.0 - 0.18 * smoothstep(0.46, 0.5, max(g.x, g.y));
  float diff = max(dot(N, L), 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 40.0) * 0.35 * step(0.0, dot(N, L));
  float fill = 0.05 + 0.05 * max(dot(N, V), 0.0);
  gl_FragColor = vec4(uColor * seam * (diff * 1.15 + fill + uGlow) + spec, 1.0);
}
`;

type Add = (geo: THREE.BufferGeometry, color: string, place?: (m: THREE.Mesh) => void, glow?: number) => void;

function builder(materials: THREE.ShaderMaterial[]): { group: THREE.Group; add: Add } {
  const group = new THREE.Group();
  const byColor = new Map<string, THREE.ShaderMaterial>();
  const add: Add = (geo, color, place, glow = 0) => {
    const id = `${color}/${glow}`;
    let mat = byColor.get(id);
    if (!mat) {
      mat = new THREE.ShaderMaterial({
        vertexShader: SPHERE_VERTEX,
        fragmentShader: HULL_FRAGMENT,
        uniforms: {
          uSunPos: { value: new THREE.Vector3() },
          uColor: { value: new THREE.Color(color).convertLinearToSRGB() },
          uGlow: { value: glow },
        },
        side: THREE.DoubleSide,
      });
      byColor.set(id, mat);
      materials.push(mat);
    }
    const mesh = new THREE.Mesh(geo, mat);
    place?.(mesh);
    group.add(mesh);
  };
  return { group, add };
}

const M = 0.001; // metres in km

/** The freighter: habitat and bridge at the nose, cargo and four tanks on a spine, radiators,
 *  shielded drive at the tail. */
export function buildShip(materials: THREE.ShaderMaterial[]): THREE.Group {
  const { group, add } = builder(materials);
  const at = (x: number, y: number, z: number) => (m: THREE.Mesh) => m.position.set(x * M, y * M, z * M);
  const cyl = (r0: number, r1: number, h: number, seg = 24) => new THREE.CylinderGeometry(r0 * M, r1 * M, h * M, seg);
  add(cyl(1, 1, 44, 8), "#6d737d", at(0, -2, 0)); // spine
  add(cyl(3.2, 4.4, 9), "#d9dde3", at(0, 19, 0)); // habitat
  add(new THREE.SphereGeometry(3.2 * M, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), "#eef1f5", at(0, 23.5, 0));
  add(cyl(3.45, 3.6, 0.7), "#ffd890", at(0, 21.4, 0), 0.8); // lit windows
  add(cyl(4.6, 4.6, 1), "#c4763a", at(0, 14, 0)); // stripe
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const x = 4.6 * Math.cos(a);
    const z = 4.6 * Math.sin(a);
    add(new THREE.BoxGeometry(5 * M, 9 * M, 5 * M), i % 2 ? "#7d6a52" : "#5b6b7e", (m) => {
      at(x, 7, z)(m);
      m.rotation.y = -a;
    });
    add(new THREE.CapsuleGeometry(3 * M, 7 * M, 8, 20), "#b8bec7", at(x, -6, z)); // tanks
  }
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(15 * M, 11 * M, 0.25 * M), "#3b2f36", at(side * 9.5, -16.5, 0), 0.06); // radiators
  }
  add(cyl(6, 6, 1.4, 32), "#4b5058", at(0, -23, 0)); // shadow shield
  add(cyl(2, 3.4, 4), "#8d949e", at(0, -25.6, 0));
  add(new THREE.CylinderGeometry(1.6 * M, 4.2 * M, 6 * M, 28, 1, true), "#5a4a40", at(0, -30, 0)); // nozzle
  return group;
}

/** Stations: hub, ring and panels; size and shape differ by place (spin axis z). */
export function buildStation(key: PlaceKey, materials: THREE.ShaderMaterial[]): THREE.Group {
  const { group, add } = builder(materials);
  const shape = {
    highwatch: { ring: 170, tube: 11, hub: 24, length: 280, panels: 2, color: "#cfd4db" },
    moorings: { ring: 210, tube: 13, hub: 18, length: 60, panels: 0, color: "#b7a68c" },
    fulcrum: { ring: 0, tube: 0, hub: 22, length: 160, panels: 4, color: "#c3c8cf" },
    selene: { ring: 65, tube: 10, hub: 16, length: 70, panels: 2, color: "#d8d2c6" },
  }[key];
  const zCyl = (r: number, h: number) => new THREE.CylinderGeometry(r * M, r * M, h * M, 24).rotateX(Math.PI / 2);
  add(zCyl(shape.hub, shape.length), shape.color);
  add(zCyl(shape.hub * 1.06, 3), "#ffd890", undefined, 0.7);
  if (shape.ring > 0) {
    add(new THREE.TorusGeometry(shape.ring * M, shape.tube * M, 14, 72), shape.color);
    add(new THREE.TorusGeometry(shape.ring * M, shape.tube * 1.04 * M, 6, 72).scale(1, 1, 0.12), "#ffd890", undefined, 0.6);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      add(new THREE.BoxGeometry(shape.ring * M, 5 * M, 5 * M), "#8d949e", (m) => {
        m.position.set((shape.ring / 2) * Math.cos(a) * M, (shape.ring / 2) * Math.sin(a) * M, 0);
        m.rotation.z = a;
      });
    }
  }
  if (key === "moorings") {
    // Docks along the ring.
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      add(new THREE.BoxGeometry(34 * M, 20 * M, 46 * M), i % 3 ? "#6f7680" : "#c4763a", (m) => {
        m.position.set(shape.ring * 1.12 * Math.cos(a) * M, shape.ring * 1.12 * Math.sin(a) * M, 0);
        m.rotation.z = a;
      });
    }
  }
  if (key === "fulcrum") {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      add(new THREE.SphereGeometry(24 * M, 24, 16), "#aeb5bf", (m) =>
        m.position.set(48 * Math.cos(a) * M, 48 * Math.sin(a) * M, (i % 2 ? 26 : -26) * M));
    }
  }
  for (let i = 0; i < shape.panels; i++) {
    const side = i % 2 ? -1 : 1;
    const z = (i < 2 ? 1 : -1) * (shape.length / 2 + 8);
    add(new THREE.BoxGeometry(110 * M, 26 * M, 0.6 * M), "#24407a", (m) => m.position.set(side * 72 * M, 0, z * M), 0.03);
    add(new THREE.BoxGeometry(20 * M, 2 * M, 2 * M), "#8d949e", (m) => m.position.set(side * 10 * M, 0, z * M));
  }
  return group;
}
