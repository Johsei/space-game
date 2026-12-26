// What stands for something in sight, the same in the flight's picture and on the map (AP-38): a
// flat shape for its kind, a bar for whether it comes or goes, and a colour when it is dangerous.
import { Danger, type Passing } from "@/core/combat";

export type SignShape = "ship" | "station" | "vessel" | "drone" | "missile" | "decoy" | "pod";

/** It comes closer, it goes away, brake now, too late for that. */
export const CLOSER = "#6db3ff";
export const AWAY = "#7dffb0";
export const BRAKE = "#ffb35c";
export const LATE = "#ff5a4d";
/** Boarders on their way, in no other colour that means something else. */
export const BOARDERS = "#ff7ad9";

/** Half as long as the bar can get, px. */
export const REACH = 27;
/** Speeds up to this look like standing still, m/s, and the one that fills the bar. */
const [LITTLE, FULL] = [0.3, 1000];

/** How far the bar goes from its middle, -1 to 1: to the left when it comes closer, to the right
 *  when it goes away. At walking pace a step counts as much as among hundreds of metres a second. */
export function swing(closingMPerS: number): number {
  const share = Math.asinh(Math.abs(closingMPerS) / LITTLE) / Math.asinh(FULL / LITTLE);
  return -Math.sign(closingMPerS) * Math.min(1, share) || 0;
}

export const toneOf = (p: Passing): string =>
  p.danger === Danger.Late ? LATE : p.danger === Danger.Brake ? BRAKE : p.closingMPerS > 0 ? CLOSER : AWAY;

/** A faint track with a tick in the middle, the bar on it. */
export function drawBar(c: CanvasRenderingContext2D, x: number, y: number, p: Passing): void {
  const to = x + REACH * swing(p.closingMPerS);
  c.save();
  c.lineCap = "round";
  c.strokeStyle = "rgba(214, 226, 250, 0.32)";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x - REACH, y);
  c.lineTo(x + REACH, y);
  c.stroke();
  if (Math.abs(to - x) > 0.5) {
    c.strokeStyle = toneOf(p);
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(to, y);
    c.stroke();
  }
  c.shadowBlur = 0;
  c.fillStyle = "#e6eeff";
  c.fillRect(x - 0.75, y - 4, 1.5, 8);
  c.restore();
}

/** One flat shape for every kind, so that they can be told apart without colours. */
export function drawSign(c: CanvasRenderingContext2D, kind: SignShape, x: number, y: number, color: string, angle = -Math.PI / 2): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineWidth = 1.6;
  c.shadowColor = "#000";
  c.shadowBlur = 3;
  c.beginPath();
  if (kind === "ship") {
    c.rotate(angle);
    c.moveTo(10, 0);
    c.lineTo(-6, 6);
    c.lineTo(-3, 0);
    c.lineTo(-6, -6);
    c.closePath();
    c.fill();
  } else if (kind === "station") {
    c.rotate(Math.PI / 4);
    c.rect(-5, -5, 10, 10);
    c.stroke();
    c.fillRect(-2, -2, 4, 4);
  } else if (kind === "vessel") c.fillRect(-2.5, -2.5, 5, 5);
  else if (kind === "drone") {
    c.moveTo(0, -5.5);
    c.lineTo(5.5, 0);
    c.lineTo(0, 5.5);
    c.lineTo(-5.5, 0);
    c.closePath();
    c.fill();
  } else if (kind === "pod") {
    // A capsule with a collar in front
    c.rotate(angle);
    c.moveTo(4, -4.5);
    c.lineTo(-3, -4.5);
    c.arc(-3, 0, 4.5, -Math.PI / 2, Math.PI / 2, true);
    c.lineTo(4, 4.5);
    c.closePath();
    c.fill();
    c.moveTo(7.5, -6.5);
    c.lineTo(7.5, 6.5);
    c.lineWidth = 2.4;
    c.stroke();
  } else if (kind === "missile") {
    c.arc(0, 0, 2.6, 0, 2 * Math.PI);
    c.fill();
  } else {
    c.moveTo(-3, -3);
    c.lineTo(3, 3);
    c.moveTo(3, -3);
    c.lineTo(-3, 3);
    c.stroke();
  }
  c.restore();
}
