// A screen on board: a canvas behind glass, for the voyage's cockpit and the bridges in flight.
import { Fn, fract, smoothstep, texture, uniform, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import type { Zone } from "@/cockpit/paint";

import { ADDED, KEEP_NORMALS } from "./normals";

/** A screen in the cabin with a canvas on it. */
export class Display {
  readonly mesh: THREE.Mesh;
  readonly g: CanvasRenderingContext2D;
  zones: Zone[] = [];
  private readonly map: THREE.CanvasTexture;
  readonly bright = uniform(1);
  private pane?: THREE.MeshBasicNodeMaterial;

  constructor(w: number, h: number, pw: number, ph: number, private readonly paint: (d: Display) => Zone[] | void) {
    const canvas = document.createElement("canvas");
    canvas.width = pw;
    canvas.height = ph;
    // Stays in main memory: to hand over a canvas of the graphics chip Safari first reads it back and waits for that
    // (`getImageBytesFromImageBuffer` in WebKit, 1.7 to 3.1 ms a picture on the bridge, 25.12.2026).
    this.g = canvas.getContext("2d", { willReadFrequently: true })!;
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = Fn(() => {
      const at = uv();
      const lines = fract(at.y.mul(ph / 6)).sub(0.5).abs().mul(0.12).add(0.94);
      // Thumb prints and a soft edge: it is a pane, not a sticker.
      const edge = smoothstep(0, 0.012, at.x).mul(smoothstep(1, 0.988, at.x)).mul(smoothstep(0, 0.018, at.y)).mul(smoothstep(1, 0.982, at.y));
      return texture(this.map, at).rgb.mul(lines).mul(edge).mul(1.45).mul(this.bright).add(vec3(0.002, 0.006, 0.009));
    })();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  draw(): void {
    this.zones = this.paint(this) ?? [];
    this.map.needsUpdate = true;
  }

  /** The same picture once more, somewhere else and in another size; `clear`: as light on a pane that
   *  one can see through. */
  copy(w: number, h: number, clear = false): THREE.Mesh {
    if (clear && !this.pane) {
      this.pane = new THREE.MeshBasicNodeMaterial({ ...ADDED, side: THREE.DoubleSide, mrtNode: KEEP_NORMALS });
      this.pane.colorNode = Fn(() => {
        const at = uv();
        const lines = fract(at.y.mul(this.map.image.height / 4)).sub(0.5).abs().mul(0.3).add(0.8);
        return texture(this.map, at).rgb.mul(lines).mul(1.1).mul(this.bright).add(vec3(0.004, 0.012, 0.018));
      })();
    }
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), clear ? this.pane : this.mesh.material);
  }

  dispose(): void {
    this.map.dispose();
    this.pane?.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
