// What the controls for thumbs take, in the browser and elsewhere.
import type { IconName } from "./icon";

export interface ThumbPadProps {
  size: number;
  label: string;
  testID: string;
  /** A hint is about this pad. */
  lit?: boolean;
  /** -1 to 1 to the right and up; (0, 0) when let go. */
  onMove: (x: number, y: number) => void;
}

/** Diameter of a stick, px. */
export const STICK = 124;

export interface ThumbStickProps {
  label: string;
  /** Words in the stick, shown until it is used: up, down, sides. */
  words?: { up?: string; down?: string; side?: string };
  testID: string;
  onMove: (x: number, y: number) => void;
  /** No knob: only the direction of a swipe counts (length 1). */
  onSwipe?: (x: number, y: number) => void;
}

export interface ThrottleLeverProps {
  height: number;
  /** 0 (off) to 1. */
  value: number;
  /** Under the percentage. */
  note: string;
  testID: string;
  onChange: (value: number) => void;
}

export interface TouchButtonProps {
  label: string;
  /** Shown in place of the label, which is then only read aloud. */
  icon?: IconName;
  testID: string;
  width?: number;
  height?: number;
  /** Switched on. */
  active?: boolean;
  /** A hint is about this button. */
  lit?: boolean;
  disabled?: boolean;
  /** Held down (true) and let go (false). */
  onHold?: (down: boolean) => void;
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
