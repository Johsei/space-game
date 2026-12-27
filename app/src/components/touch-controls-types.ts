// What the controls for thumbs take, in the browser and elsewhere.
import { createContext } from "react";

import type { IconName } from "./icon";

/** Whether the names of the controls stand beside their symbols (docs/GESTALTUNG.md). */
export const Named = createContext(false);

/** Inside of a list that scrolls. A button in flight answers as soon as a finger touches it; in a list that switched
 *  whatever the finger happened to lie on when it only wanted to scroll (Jojo's throttle was gone, 25.12.2026). */
export const Scrolled = createContext(false);

/** Diameter of a stick, px. */
export const STICK = 124;

/** Width of the lever and of what stands under it, px. */
export const LEVER = 56;

export interface ThumbStickProps {
  label: string;
  /** On the knob: what the stick is for. */
  icon: IconName;
  /** Its directions, shown while the controls show their names. */
  words?: { up?: string; down?: string };
  testID: string;
  onMove: (x: number, y: number) => void;
  /** No knob: only the direction of a swipe counts (length 1). */
  onSwipe?: (x: number, y: number) => void;
}

export interface ThrottleLeverProps {
  height: number;
  /** 0 (off) to 1. */
  value: number;
  /** How hard the main engine pushes, 0 to 1: the lever glows with it. */
  burn: number;
  /** The ship moves the lever by itself. */
  auto?: boolean;
  /** Under the percentage. */
  note: string;
  testID: string;
  /** A finger has moved it, or has only taken hold of it. */
  onChange: (value: number) => void;
}

export interface TouchButtonProps {
  label: string;
  /** Shown in place of the label, which is then read aloud and shown where names are asked for. */
  icon?: IconName;
  /** Symbol and label side by side, in menus. */
  both?: boolean;
  /** How many there are left. */
  count?: number;
  /** A weapon that is ready. */
  fight?: boolean;
  /** The one thing to do next. */
  main?: boolean;
  testID: string;
  width?: number | "100%";
  height?: number;
  /** Switched on. */
  active?: boolean;
  /** A hint is about this button. */
  lit?: boolean;
  disabled?: boolean;
  /** It does not work now: what stands in its way, in a few letters. Pressing it still answers. */
  barred?: string;
  /** Held down (true) and let go (false). */
  onHold?: (down: boolean) => void;
  /** The finger on it has moved by so much, px. */
  onDrag?: (dx: number, dy: number) => void;
  onTap?: () => void;
}

export interface PressAreaProps {
  size: number;
  label: string;
  testID: string;
  onTap: () => void;
  /** Held down for a moment. */
  onLong: () => void;
}
