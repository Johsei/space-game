// The Kestrel's cockpit: one seat, everything within reach, a canopy all around. It is the cabin
// of the voyage (AP-16).
import * as THREE from "three/webgpu";

import { around, buildCabin, type CabinMat, DISPLAY, HOLO_AT } from "../cabin";
import { Kit, type V3 } from "../kit";
import { aftDeck, belted, type Mats, type Room, type ScreenAt, wayIn } from "./parts";

export function kestrel(m: Mats): Room {
  // The way from the decks and the aft deck itself, as in core/src/inside.rs.
  const [from, to, half] = [0.62, 1.82, 0.58];
  const cabin = buildCabin(m, { from, to, half });
  const k = new Kit<CabinMat>();
  wayIn(k, 0.01, to, half, to - from);
  aftDeck(k, -0.95, 0.95, 0, 2.45, to);
  cabin.group.add(k.build(m));
  const eye: V3 = [0, 1.3, 0.12];
  // The displays lie on the slope of the dashboard, which looks up and back.
  const slope = (key: keyof typeof DISPLAY, shows: ScreenAt["shows"]): ScreenAt => {
    const { angle, w, h, out } = DISPLAY[key];
    const lean = Math.atan2(0.265, 0.2);
    const n = around(angle, -Math.sin(lean), Math.cos(lean));
    const at = around(angle, 0.93, 0.737).addScaledVector(n, out);
    return { shows, w, h, at: at.toArray(), to: at.clone().add(n).toArray() };
  };
  const lamps = around(0, 0.996, 0.945);
  return {
    origin: { x: 24.72, y: 2.3 },
    seat: { at: [0, 0, 0.09], hand: [0.17, 0.68, 0.52], fingers: [-0.1, 0.35, 0.9], palm: [-0.9, 0, 0.2], grip: 0.85, lean: 0.05, up: 0, back: 0 },
    belts: belted(m, [0, 0, 0.09]), group: cabin.group, glass: cabin.glass, crew: [], sights: [], tall: { eye, pitch: -20, fov: 78 }, wide: { eye, pitch: -14, fov: 64 },
    screens: [slope("main", "flight"), slope("ship", "ship"), slope("scope", "scope"), { shows: "lamps", w: 0.5, h: 0.0333, at: lamps.toArray(), to: eye }],
    holo: { at: HOLO_AT.clone().add(new THREE.Vector3(0, 0.2, 0)), size: 0.42, foot: HOLO_AT.y + 0.02 },
    lamps: [
      { color: "#54c4ff", power: 1.3, reach: 2.2, at: [0, 0.98, -0.72] },
      { color: "#54c4ff", power: 0.8, reach: 1.8, at: around(41, 0.72, 0.98).toArray() },
      { color: "#54c4ff", power: 0.8, reach: 1.8, at: around(-41, 0.72, 0.98).toArray() },
      { color: "#ffe2bd", power: 2.4, reach: 4, at: [0, 2.15, -0.25] },
    ],
    ambient: 0.9, half: 2.4, lever: cabin.lever.pull,
  };
}
