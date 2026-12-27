// What the player may choose about flying (E-035): controls, thrusters, fuel, hologram. Only
// the choices; what they mean for the ship is decided by the core (sim::helm).
import { HelmMode, type HelmRules } from "@/core/combat";
import { loadSettings, storeSettings } from "@/save";

export interface HelmSetup {
  /** What giving thrust means: from pure Newton (free) to the assistant, who works the lever (E-038). */
  control: "free" | "follow" | "cruise" | "assist";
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
  /** Close to a station the sticks ask for speeds: let go, and the ship stands still (E-039). */
  fine: boolean;
  /** Consumption, 1 = real. */
  engineBurn: number;
  jetBurn: number;
  holo: "off" | "small" | "large";
  holoPlace: "left" | "right" | "bottom";
  /** What the hologram is aligned to. */
  holoAxes: "ship" | "orbit" | "ecliptic";
  /** Where the player looks from: behind the ship, its bridge or the bow. */
  view: "chase" | "bridge" | "nose";
  /** From outside: the camera turns with the ship, or stays as it is while the ship turns. */
  cameraFree: boolean;
  /** What speed is measured against, and what "Stopp" stops against. */
  reference: "auto" | "orbit" | "station";
  /** Names beside the symbols of the controls. */
  names: boolean;
  /** Close to a port that is open to the ship a camera at the bow takes the place of the hologram. */
  bowCamera: boolean;
  /** Pictures per second in the corner. */
  frameRate: boolean;
  /** Which figure the player is, see `FIGURES`; without a choice it goes by the player. */
  figure?: number;
}

export const DEFAULT_SETUP: HelmSetup = {
  control: "free", stick: "height", stopTurning: true, jets: "agile", roll: false, invert: false, fine: true,
  engineBurn: 1, jetBurn: 0.1, holo: "small", holoPlace: "right", holoAxes: "ship", view: "chase", cameraFree: false, reference: "auto", names: false, bowCamera: true, frameRate: true,
};

/** Whom one can be, by the number that others are told; keys of `probe3d/people`. */
export const FIGURES = ["f1", "f2", "f3", "f4", "m1", "m2", "m3", "m4", "m5"] as const;

/** The figure of a player: their choice, or always the same one for the same player. */
export function figureOf(chosen: number | undefined, key: string): number {
  if (chosen !== undefined && FIGURES[chosen]) return chosen;
  return [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7) % FIGURES.length;
}

const MODES: Record<HelmSetup["control"], HelmMode> = {
  free: HelmMode.Direct, follow: HelmMode.Follow, cruise: HelmMode.Cruise, assist: HelmMode.Assist,
};

/** Names of the ways to give thrust, for menus. */
export const CONTROLS: [HelmSetup["control"], string][] = [
  ["free", "Frei"], ["follow", "Kurs folgt"], ["cruise", "Tempomat"], ["assist", "Assistent"],
];

export const CONTROL_HINT: Record<HelmSetup["control"], string> = {
  free: "Der Hebel gibt Schub, das Schiff behält Tempo und Richtung. Echt, und am besten für Umlaufbahnen.",
  follow: "Der Hebel gibt Schub, kleine Düsen drehen die Flugrichtung der Nase nach. Dein Tempo bleibt.",
  cruise: "Der Hebel stellt das Tempo, bis 400 m/s. Hebel auf Aus heißt anhalten.",
  assist: "Das Schiff fliegt mit 130 m/s der Nase nach und bremst vor Stationen von selbst. Linker Daumen hoch ist Vollschub, runter bremst. Fasst du den Hebel an, fliegst du wieder frei.",
};

export function loadSetup(): HelmSetup {
  const s = loadSettings();
  const setup = { ...DEFAULT_SETUP, ...(s.scope && { holo: s.scope }), ...s.helm };
  return withControl(setup);
}

/** Until E-038 there were only "lever" and "assist". */
export const withControl = (s: HelmSetup): HelmSetup => (MODES[s.control] === undefined ? { ...s, control: "free" } : s);

export function storeSetup(helm: HelmSetup): void {
  storeSettings({ ...loadSettings(), helm });
}

export const rulesOf = (s: HelmSetup): HelmRules => ({
  mode: MODES[s.control],
  realisticJets: s.jets === "realistic",
  stopTurning: s.stopTurning,
  manualRoll: s.roll,
  fine: s.fine,
  engineBurn: s.engineBurn,
  jetBurn: s.jetBurn,
});

type Choice<K extends keyof HelmSetup> = { key: K; name: string; hint?: string | ((s: HelmSetup) => string); options: [HelmSetup[K], string][] };
type AnyChoice = { [K in keyof HelmSetup]-?: Choice<K> }[keyof HelmSetup];

/** The menu, in the order it is shown. */
export const MENU: { title: string; choices: AnyChoice[] }[] = [
  {
    title: "Steuerung",
    choices: [
      {
        key: "control", name: "Gas geben", options: CONTROLS, hint: (s) => CONTROL_HINT[s.control],
      },
      {
        key: "stick", name: "Linker Daumen", options: [["height", "Seite + Höhe"], ["ahead", "Seite + vor/zurück"], ["swipe", "Wischen"]],
        hint: "Kleine Schubdüsen, außer beim Assistenten. Die fehlende Richtung bekommt zwei Tasten. Wischen gibt einen kurzen Stoß.",
      },
      {
        key: "stopTurning", name: "Drehung", options: [[true, "Stoppt selbst"], [false, "Dreht weiter"]],
        hint: "Dreht weiter: Du musst selbst gegensteuern, wie im echten Weltraum.",
      },
      {
        key: "fine", name: "An Stationen", options: [[true, "Feinsteuerung"], [false, "Aus"]],
        hint: "Feinsteuerung: Näher als 400 Meter und langsamer als 20 m/s stellst du mit den Sticks das Tempo. Loslassen heißt stehen bleiben.",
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
        key: "view", name: "Blick", options: [["chase", "Von außen"], ["bridge", "Brücke"], ["nose", "Am Bug"]],
        hint: "Auf der Brücke siehst du durch die Fenster dasselbe wie von außen. Mit einem Finger schaust du dich um.",
      },
      {
        key: "reference", name: "Tempo gemessen gegen", options: [["auto", "Automatisch"], ["orbit", "Umlaufbahn"], ["station", "Station"]],
        hint: "Umlaufbahn: gegen einen Kreis in deiner Höhe. Automatisch: bis 20 Kilometer gegen die Station. „Stopp“ bremst gegen dasselbe.",
      },
      { key: "bowCamera", name: "Beim Andocken", options: [[true, "Bugkamera"], [false, "Hologramm"]] },
      {
        key: "figure", name: "Deine Figur", options: FIGURES.map((_, i) => [i, String(i + 1)]),
        hint: "So sehen dich die anderen, ab dem nächsten Mal an Bord. 1 bis 4 sind Frauen, 5 bis 9 Männer.",
      },
      { key: "frameRate", name: "Bildrate", options: [[true, "Zeigen"], [false, "Aus"]], hint: "Bilder pro Sekunde oben rechts. Grün ist flüssig." },
      { key: "names", name: "Tasten im Flug", options: [[false, "Nur Symbole"], [true, "Mit Namen"]], hint: "Im Einstieg stehen die Namen immer dabei." },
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
      {
        key: "holoPlace", name: "Platz", options: [["left", "Oben links"], ["right", "Oben rechts"], ["bottom", "Unten"]],
        hint: "Auf der Brücke steht es immer über dem Projektionstisch.",
      },
      {
        key: "holoAxes", name: "Ausrichtung", options: [["ship", "Schiff"], ["orbit", "Umlaufbahn"], ["ecliptic", "Ekliptik"]],
        hint: "Tippen auf das Hologramm ändert den Maßstab.",
      },
    ],
  },
];
