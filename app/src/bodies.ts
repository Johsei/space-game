// Display data of the bodies: German names and map colours. No physics here.
import type { BodyKey } from "./core";
import type { SceneKey } from "./core/scene";

export const BODY_NAMES: Record<BodyKey, string> = {
  sun: "Sonne",
  mercury: "Merkur",
  venus: "Venus",
  earth: "Erde",
  mars: "Mars",
  jupiter: "Jupiter",
  saturn: "Saturn",
  uranus: "Uranus",
  neptune: "Neptun",
};

export const BODY_COLORS: Record<BodyKey, string> = {
  sun: "#ffc454",
  mercury: "#a8a29e",
  venus: "#e9d29a",
  earth: "#5aa0ff",
  mars: "#e5704f",
  jupiter: "#d9a066",
  saturn: "#e3c98a",
  uranus: "#8fd3e0",
  neptune: "#5b7cf0",
};

/** Bodies the planner offers as origin and target. */
export const PLANNER_BODIES: readonly BodyKey[] = [
  "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune",
];

/** Names in the 3D view (AP-13): bodies, the Moon, places and the own ship. */
export const SCENE_NAMES: Record<SceneKey, string> = {
  ...BODY_NAMES,
  moon: "Mond",
  io: "Io",
  europa: "Europa",
  ganymede: "Ganymed",
  callisto: "Kallisto",
  titan: "Titan",
  titania: "Titania",
  triton: "Triton",
};

export const SCENE_COLORS: Record<SceneKey, string> = {
  ...BODY_COLORS,
  moon: "#c9c6bd",
  io: "#e3d58a",
  europa: "#d8cfc0",
  ganymede: "#b3aca2",
  callisto: "#8f8579",
  titan: "#d9a95c",
  titania: "#b7b2ab",
  triton: "#cfc4bd",
};
