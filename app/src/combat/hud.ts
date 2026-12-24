// The marks on the picture in a fight, drawn on a 2D canvas over it: threats with seconds to
// go, arrows for what is outside the picture, sight and lead of the bow gun.
export interface HudMark {
  /** CSS pixels. */
  x: number;
  y: number;
  /** Outside the picture: drawn as an arrow at its rim. */
  inside: boolean;
  /** Direction from the middle for the arrow, rad. */
  angle: number;
}

export interface ShipMark {
  mark: HudMark;
  name: string;
  distance: number;
  /** 0 to 1. */
  hull: number;
  friend: boolean;
  marked: boolean;
  /** Under the protection of a station: nobody can hit it. */
  sheltered: boolean;
}

export interface HudData {
  missiles: { mark: HudMark; timeS?: number; onUs: boolean; distance: number }[];
  drones: { mark: HudMark; distance: number; armour: number; marked?: boolean }[];
  ships?: ShipMark[];
  /** Civil vessels near by: only their names. */
  vessels?: { mark: HudMark; text: string }[];
  /** Named places, such as the port to dock at. */
  places?: { mark: HudMark; text: string }[];
  sight?: HudMark;
  /** Direction of the motion and its opposite. */
  course?: { ahead: HudMark; back: HudMark };
  aim?: { mark: HudMark; ready: boolean };
  /** 0..1, red rim after a hit. */
  pain: number;
}

const RED = "#ff5a4d";
const AMBER = "#ffb35c";
const BLUE = "#a9c8ff";
const GREEN = "#7dffb0";

export function hudColor(timeS: number | undefined): string {
  return timeS !== undefined && timeS < 4 ? RED : AMBER;
}

export function drawHud(c: CanvasRenderingContext2D, w: number, h: number, d: HudData): void {
  c.clearRect(0, 0, w, h);
  if (d.pain > 0.01) {
    const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    g.addColorStop(0, "rgba(255, 40, 20, 0)");
    g.addColorStop(1, `rgba(255, 40, 20, ${0.6 * d.pain})`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  c.shadowColor = "rgba(0, 0, 0, 0.9)";
  c.shadowBlur = 3;
  c.textAlign = "center";
  c.font = "600 12px system-ui, -apple-system, sans-serif";
  if (d.vessels?.length) {
    c.save();
    c.font = "500 11px system-ui, -apple-system, sans-serif";
    c.fillStyle = "rgba(210, 226, 250, 0.72)";
    for (const { mark, text } of d.vessels) c.fillText(text, mark.x, mark.y);
    c.restore();
  }
  if (d.sight?.inside) {
    const { x, y } = d.sight;
    c.strokeStyle = BLUE;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(x, y, 17, 0, 2 * Math.PI);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      c.moveTo(x + dx * 11, y + dy * 11);
      c.lineTo(x + dx * 23, y + dy * 23);
    }
    c.stroke();
  }
  if (d.course?.ahead.inside) courseMark(c, d.course.ahead, false);
  if (d.course?.back.inside) courseMark(c, d.course.back, true);
  if (d.aim?.mark.inside) {
    const { x, y } = d.aim.mark;
    c.strokeStyle = c.fillStyle = d.aim.ready ? "#7dffb0" : BLUE;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, d.aim.ready ? 7 : 9, 0, 2 * Math.PI);
    if (d.aim.ready) c.fill();
    c.stroke();
    if (d.sight?.inside && !d.aim.ready) {
      c.globalAlpha = 0.35;
      c.beginPath();
      c.moveTo(d.sight.x, d.sight.y);
      c.lineTo(x, y);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  for (const { mark, text } of d.places ?? []) {
    c.strokeStyle = c.fillStyle = "#ffd76a";
    if (!mark.inside) {
      arrow(c, mark, 9);
      // On the inner side of the arrow, never on top of it
      const half = c.measureText(text).width / 2;
      c.fillText(text, Math.min(w - half - 6, Math.max(half + 6, mark.x - Math.cos(mark.angle) * (half + 15))), mark.y - Math.sin(mark.angle) * 22 + 4);
      continue;
    }
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(mark.x, mark.y, 12, 0, 2 * Math.PI);
    c.stroke();
    c.fillText(text, mark.x, mark.y + 28);
  }
  for (const t of d.drones) {
    c.strokeStyle = c.fillStyle = t.marked ? RED : AMBER;
    if (!t.mark.inside) {
      arrow(c, t.mark, 9);
      continue;
    }
    const { x, y } = t.mark;
    const s = 15;
    c.lineWidth = 2;
    c.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      c.moveTo(x + a * s, y + b * (s - 7));
      c.lineTo(x + a * s, y + b * s);
      c.lineTo(x + a * (s - 7), y + b * s);
    }
    c.stroke();
    if (t.marked) {
      c.beginPath();
      c.arc(x, y, 22, 0, 2 * Math.PI);
      c.stroke();
    }
    c.fillRect(x - s, y + s + 4, 2 * s * t.armour, 3);
    c.fillText(range(t.distance), x, y + s + 20);
  }
  for (const s of d.ships ?? []) shipMark(c, s);
  for (const m of d.missiles) {
    if (!m.onUs) continue;
    const color = hudColor(m.timeS);
    c.strokeStyle = c.fillStyle = color;
    if (!m.mark.inside) {
      arrow(c, m.mark, color === RED ? 14 : 10);
      if (m.timeS !== undefined) {
        const back = 26;
        c.fillText(seconds(m.timeS), m.mark.x - Math.cos(m.mark.angle) * back, m.mark.y - Math.sin(m.mark.angle) * back + 4);
      }
      continue;
    }
    const { x, y } = m.mark;
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(x, y - 12);
    c.lineTo(x + 12, y);
    c.lineTo(x, y + 12);
    c.lineTo(x - 12, y);
    c.closePath();
    c.stroke();
    if (m.timeS !== undefined) c.fillText(seconds(m.timeS), x, y - 17);
  }
  c.shadowBlur = 0;
}

/** Corners, name, distance and hull; pale while it is sheltered. */
function shipMark(c: CanvasRenderingContext2D, s: ShipMark): void {
  const { x, y, inside } = s.mark;
  c.strokeStyle = c.fillStyle = s.friend ? GREEN : s.marked ? RED : AMBER;
  c.globalAlpha = s.sheltered && !s.friend ? 0.75 : 1;
  if (!inside) {
    arrow(c, s.mark, s.friend ? 7 : 11);
    c.globalAlpha = 1;
    return;
  }
  const r = 19;
  c.lineWidth = 2;
  c.beginPath();
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.moveTo(x + a * r, y + b * (r - 8));
    c.lineTo(x + a * r, y + b * r);
    c.lineTo(x + a * (r - 8), y + b * r);
  }
  c.stroke();
  if (s.marked) {
    c.beginPath();
    c.arc(x, y, 27, 0, 2 * Math.PI);
    c.stroke();
  }
  c.fillText(s.name, x, y - r - 7);
  if (s.hull < 0.995) c.fillRect(x - r, y + r + 4, 2 * r * s.hull, 3);
  c.fillText(range(s.distance), x, y + r + 20);
  c.globalAlpha = 1;
}

/** Circle with three ticks: that is where the ship goes. With a cross: that is where it comes
 *  from; the main engine pointed there brakes. */
function courseMark(c: CanvasRenderingContext2D, { x, y }: HudMark, back: boolean): void {
  c.strokeStyle = back ? "#ffcf8a" : "#8dffc0";
  c.lineWidth = 1.8;
  c.beginPath();
  c.arc(x, y, 9, 0, 2 * Math.PI);
  const ticks = back ? [[-1, -0.6], [1, -0.6], [0, 1]] : [[-1, 0], [1, 0], [0, -1]];
  for (const [dx, dy] of ticks) {
    const n = Math.hypot(dx, dy);
    c.moveTo(x + (dx / n) * 9, y + (dy / n) * 9);
    c.lineTo(x + (dx / n) * 17, y + (dy / n) * 17);
  }
  if (back) {
    c.moveTo(x - 6, y - 6);
    c.lineTo(x + 6, y + 6);
    c.moveTo(x + 6, y - 6);
    c.lineTo(x - 6, y + 6);
  }
  c.stroke();
}

const seconds = (s: number) => (s < 10 ? s.toFixed(1).replace(".", ",") : Math.round(s).toString());
const range = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

function arrow(c: CanvasRenderingContext2D, m: HudMark, size: number): void {
  c.save();
  c.translate(m.x, m.y);
  c.rotate(m.angle);
  c.beginPath();
  c.moveTo(size, 0);
  c.lineTo(-size * 0.8, size * 0.75);
  c.lineTo(-size * 0.35, 0);
  c.lineTo(-size * 0.8, -size * 0.75);
  c.closePath();
  c.fill();
  c.restore();
}

/** Where arrows to things outside the picture move: height of the middle and half the height, as
 *  shares of the picture. The usual one leaves room at the bottom for the thumbs. */
export interface Rim {
  mid: number;
  half: number;
}
const RIM: Rim = { mid: 0.46, half: 0.3 };
/** On the bridge they stay above the displays. */
export const BRIDGE_RIM: Rim = { mid: 0.31, half: 0.17 };

/** Mark for a point given in clip coordinates (`behind`: it lies behind the camera). */
export function markFor(ndcX: number, ndcY: number, behind: boolean, w: number, h: number, rim = RIM): HudMark {
  const flip = behind ? -1 : 1;
  let x = ndcX * flip;
  let y = -ndcY * flip;
  const inside = !behind && Math.abs(x) < 0.97 && y > -0.86 && y < 0.95;
  const angle = Math.atan2(y * h, x * w);
  if (!inside) {
    // On an ellipse around the middle of the picture.
    x = (Math.cos(angle) * (w / 2 - 34)) / (w / 2);
    y = 2 * (rim.mid + Math.sin(angle) * rim.half) - 1;
  }
  return { x: (x + 1) * 0.5 * w, y: (y + 1) * 0.5 * h, inside, angle };
}
