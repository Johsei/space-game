// Display data of the bodies: German names and map colours. No physics here.
import type { BodyKey } from "./core";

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

/** The map shows the Sun up to Saturn. */
export const MAP_BODIES: readonly BodyKey[] = [
  "sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn",
];

/** Bodies the planner offers as origin and target. */
export const PLANNER_BODIES: readonly BodyKey[] = [
  "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune",
];
