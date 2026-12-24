// Controls that work while other fingers are down. Outside the browser there is no flight mode
// yet, so nothing is drawn there; the real ones are in touch-controls.web.tsx.
import type { PressAreaProps, ThrottleLeverProps, ThumbPadProps, ThumbStickProps, TouchButtonProps } from "./touch-controls-types";

export type { PressAreaProps, ThrottleLeverProps, ThumbPadProps, ThumbStickProps, TouchButtonProps } from "./touch-controls-types";

export function ThumbPad(_: ThumbPadProps) {
  return null;
}

export function PressArea(_: PressAreaProps) {
  return null;
}

export function TouchButton(_: TouchButtonProps) {
  return null;
}

export function ThrottleLever(_: ThrottleLeverProps) {
  return null;
}

export function ThumbStick(_: ThumbStickProps) {
  return null;
}
