// What the player may choose about flying (E-035): controls, thrusters, fuel, hologram. Only
// the choices; what they mean for the ship is decided by the core (sim::helm).
import type { HelmRules } from "@/core/combat";
import { loadSettings, storeSettings } from "@/save";

export interface HelmSetup {
  /** Lever for the main engine, or the assistant: the ship flies where the nose points. */
  control: "lever" | "assist";
  /** What the left thumb does with the small thrusters. The other pair of directions gets buttons. */
  stick: "height" | "ahead" | "swipe";
  /** Turning ends by itself. */
  stopTurning: boolean;
  /** Strong thrusters for the feel, or what a ship of this size could do. */
  jets: "agile" | "realistic";
  /** The player rolls, with two buttons. */
  roll: boolean;
  /** Thumb up lowers the nose, as with a yoke. */
  invert: boolean;
  /** Consumption, 1 = real. */
  engineBurn: number;
  jetBurn: number;
  holo: "off" | "small" | "large";
  holoPlace: "left" | "right" | "bottom";
  /** What the hologram is aligned to. */
  holoAxes: "ship" | "orbit" | "ecliptic";
  /** What speed is measured against, and what "Halt" stops against. */
  reference: "auto" | "orbit" | "station";
}

export const DEFAULT_SETUP: HelmSetup = {
  control: "lever", stick: "height", stopTurning: true, jets: "agile", roll: false, invert: false,
  engineBurn: 1, jetBurn: 0.1, holo: "small", holoPlace: "right", holoAxes: "ship", reference: "auto",
};

export function loadSetup(): HelmSetup {
  const s = loadSettings();
  return { ...DEFAULT_SETUP, ...(s.scope && { holo: s.scope }), ...s.helm };
}

export function storeSetup(helm: HelmSetup): void {
  storeSettings({ ...loadSettings(), helm });
}

export const rulesOf = (s: HelmSetup): HelmRules => ({
  assist: s.control === "assist",
  realisticJets: s.jets === "realistic",
  stopTurning: s.stopTurning,
  manualRoll: s.roll,
  engineBurn: s.engineBurn,
  jetBurn: s.jetBurn,
});

type Choice<K extends keyof HelmSetup> = { key: K; name: string; hint?: string; options: [HelmSetup[K], string][] };
type AnyChoice = { [K in keyof HelmSetup]: Choice<K> }[keyof HelmSetup];

/** The menu, in the order it is shown. */
export const MENU: { title: string; choices: AnyChoice[] }[] = [
  {
    title: "Steuerung",
    choices: [
      {
        key: "control", name: "Antrieb", options: [["lever", "Schubhebel"], ["assist", "Assistent"]],
        hint: "Schubhebel: Das Schiff wird immer schneller, solange das Triebwerk brennt. Assistent: Es fliegt der Nase nach.",
      },
      {
        key: "stick", name: "Linker Daumen", options: [["height", "Seite + Höhe"], ["ahead", "Seite + vor/zurück"], ["swipe", "Wischen"]],
        hint: "Kleine Schubdüsen, nur mit Schubhebel. Die fehlende Richtung bekommt zwei Tasten. Wischen gibt einen kurzen Stoß.",
      },
      {
        key: "stopTurning", name: "Drehung", options: [[true, "Stoppt selbst"], [false, "Dreht weiter"]],
        hint: "Dreht weiter: Du musst selbst gegensteuern, wie im echten Weltraum.",
      },
      {
        key: "jets", name: "Schubdüsen", options: [["agile", "Kräftig"], ["realistic", "Realistisch"]],
        hint: "Realistisch: etwa ein Zehntel der Kraft. Eine Vierteldrehung dauert rund fünf Sekunden.",
      },
      { key: "roll", name: "Rollen", options: [[false, "Aus"], [true, "Tasten"]], hint: "Ohne Rollen bleibt der Horizont waagerecht." },
      { key: "invert", name: "Daumen hoch", options: [[false, "Nase hoch"], [true, "Nase runter"]] },
    ],
  },
  {
    title: "Anzeige",
    choices: [
      {
        key: "reference", name: "Tempo gemessen gegen", options: [["auto", "Automatisch"], ["orbit", "Umlaufbahn"], ["station", "Station"]],
        hint: "Umlaufbahn: gegen einen Kreis in deiner Höhe. Automatisch: bis 20 Kilometer gegen die Station. „Halt“ bremst gegen dasselbe.",
      },
    ],
  },
  {
    title: "Treibstoffverbrauch",
    choices: [
      { key: "engineBurn", name: "Haupttriebwerk", options: [[0, "Keiner"], [1, "Echt"], [10, "× 10"], [100, "× 100"]] },
      {
        key: "jetBurn", name: "Schubdüsen", options: [[0, "Keiner"], [0.1, "× 0,1"], [1, "Echt"], [10, "× 10"]],
        hint: "Kräftige Düsen mit echtem Verbrauch leeren den Tank in einer halben Minute.",
      },
    ],
  },
  {
    title: "Hologramm",
    choices: [
      { key: "holo", name: "Größe", options: [["off", "Aus"], ["small", "Klein"], ["large", "Groß"]] },
      { key: "holoPlace", name: "Platz", options: [["left", "Oben links"], ["right", "Oben rechts"], ["bottom", "Unten"]] },
      {
        key: "holoAxes", name: "Ausrichtung", options: [["ship", "Schiff"], ["orbit", "Umlaufbahn"], ["ecliptic", "Ekliptik"]],
        hint: "Tippen auf das Hologramm ändert den Maßstab.",
      },
    ],
  },
];
