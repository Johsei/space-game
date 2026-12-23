// Controls that work while other fingers are down. Outside the browser there is no flight mode
// yet, so nothing is drawn there; the real ones are in touch-controls.web.tsx.
export interface ThumbPadProps {
  size: number;
  label: string;
  testID: string;
  /** A hint is about this pad. */
  lit?: boolean;
  /** -1 to 1 to the right and up; (0, 0) when let go. */
  onMove: (x: number, y: number) => void;
}

export interface ThumbZoneProps {
  label: string;
  /** Words around the stick, shown until it is used: up, down, sides. */
  words?: { up?: string; down?: string; side?: string };
  testID: string;
  /** Where the resting stick is drawn, px right of the middle and above the usual height. */
  shift?: number;
  lift?: number;
  onMove: (x: number, y: number) => void;
  /** No stick: only the direction of a swipe counts (length 1). */
  onSwipe?: (x: number, y: number) => void;
  /** A short touch without moving; CSS pixels in the window. */
  onTap?: (x: number, y: number) => void;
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

export function ThumbPad(_: ThumbPadProps) {
  return null;
}

export function TouchButton(_: TouchButtonProps) {
  return null;
}

export function ThrottleLever(_: ThrottleLeverProps) {
  return null;
}

export function ThumbZone(_: ThumbZoneProps) {
  return null;
}
