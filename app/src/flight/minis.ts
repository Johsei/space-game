// Small pictures for lists: everything there is to see on the map, on one sheet (`tools/dev/minis.mjs` makes it from the
// models and maps of the game). New ones go to the end, and a changed sheet gets
// a new name, or browsers show the old one.
import { ShipModel, VesselKind } from "@/core/sortie";

export const MINIS = [
  "kestrel", "heron", "albatross", "ferry", "hauler", "tanker", "tug", "freighter",
  "pod", "patrol", "carillon", "highwatch", "longshore", "tidewater", "drone", "sun",
  "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus",
  "neptune", "io", "europa", "ganymede", "callisto", "titan", "titania", "triton",
] as const;
export type Mini = (typeof MINIS)[number];

/** So many lie side by side on the sheet, one above the other, and this is the edge of one, px. */
export const SHEET = { across: 8, down: Math.ceil(MINIS.length / 8), edge: 128, file: "/minis-1.webp" } as const;

export const SHIP_MINI: Record<ShipModel, Mini> = { [ShipModel.Kestrel]: "kestrel", [ShipModel.Heron]: "heron", [ShipModel.Albatross]: "albatross" };
export const VESSEL_MINI: Record<VesselKind, Mini> = {
  [VesselKind.Ferry]: "ferry", [VesselKind.Hauler]: "hauler", [VesselKind.Tanker]: "tanker", [VesselKind.Tug]: "tug",
  [VesselKind.Freighter]: "freighter", [VesselKind.Pod]: "pod", [VesselKind.Patrol]: "patrol",
};
