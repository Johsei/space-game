// The graphics probe (AP-11a): the ship in front of Hochwacht, 400 km above the Earth, to look
// at from all sides. It answers what WebGPU in a phone's browser can show and how fast. A stage
// set without physics or rules; the flight mode (flight.ts) takes its positions from the core.
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as THREE from "three/webgpu";

import { buildStation, Debris, type Station } from "./models";
import { QUALITY } from "./quality";
import { type LightKey, LIGHTS, Stage } from "./stage";

export type ViewKey = "ship" | "close" | "station";
export type { LightKey, StageInfo as ProbeInfo, StageOptions as ProbeOptions } from "./stage";

const STATION_AT = new THREE.Vector3(194, 0, 0);

const VIEWS: Record<ViewKey, { target: THREE.Vector3; from: THREE.Vector3 }> = {
  ship: { target: new THREE.Vector3(-1, 0, 0), from: new THREE.Vector3(-88, 26, 50) },
  close: { target: new THREE.Vector3(17, 0, 0), from: new THREE.Vector3(10, 5.5, 17) },
  station: { target: new THREE.Vector3(190, 0, 0), from: new THREE.Vector3(-230, 120, 300) },
};

export class ProbeRenderer extends Stage {
  private controls?: OrbitControls;
  private station?: Station;
  private debris?: Debris;
  private lightKey: LightKey = "day";

  protected build(): void {
    this.ship.rotation.set(0.5, 0, -Math.PI / 2, "ZXY"); // nose along +x, towards the station
    this.station = buildStation(this.materials);
    this.station.group.position.copy(STATION_AT);
    this.station.group.rotation.set(0, 0, Math.PI / 2); // docking port along -x, towards the ship
    this.debris = new Debris(this.materials, QUALITY[this.opt.quality].debris);
    this.scene.add(this.station.group, this.debris.group);
    // Floodlights: one beside the docking port, one on a boom behind the ship.
    for (const at of [[STATION_AT.x - 111, 5, -9], [-70, 55, 75]] as const) {
      this.addLamp(new THREE.Vector3(...at), new THREE.Vector3(8, 0, 0));
    }
    this.controls = new OrbitControls(this.camera, this.gl.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 620;
    this.controls.rotateSpeed = 0.6;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.autoRotate = true;
    this.controls.addEventListener("start", () => {
      this.controls!.autoRotate = false;
    });
    this.setView("ship");
    this.setLight(this.lightKey);
  }

  setLight(key: LightKey): void {
    this.lightKey = key;
    if (!this.controls) return;
    this.time = 0; // Sun and ground start again where the light wants them
    this.light(LIGHTS[key]);
  }

  setView(key: ViewKey): void {
    if (!this.controls) return;
    const v = VIEWS[key];
    // A narrow screen needs more distance to show the same width.
    const wide = Math.min(1, this.host.clientWidth / Math.max(1, this.host.clientHeight));
    const back = 1 + (key === "close" ? 0.9 : 1.25) * (1 - wide);
    this.controls.target.copy(v.target);
    this.camera.position.copy(v.target).addScaledVector(v.from, back);
    this.controls.autoRotate = true;
    this.controls.update();
  }

  setThrust(on: boolean): void {
    this.thrustGoal = on ? 1 : 0;
  }

  protected frame(dt: number): void {
    this.controls!.update(dt);
    this.station!.spin.rotation.y = this.time * 0.17;
    this.station!.traffic(this.time);
    this.debris!.update(this.time);
  }

  protected shadowArea() {
    const at = this.controls!.target;
    const distance = this.camera.position.distanceTo(at);
    return { at, half: distance < 45 ? 26 : distance < 130 ? 60 : 165 };
  }

  override dispose(): void {
    this.controls?.dispose();
    this.debris?.dispose();
    super.dispose();
  }
}
