// The marks on the picture, drawn on a 2D canvas over it: who that is, how far, whether it comes or
// goes; threats with seconds to go, arrows for what is outside, sight and lead of the guns.
import { Danger, type Passing } from "@/core/combat";
import { BOARDERS, drawBar, drawSign, REACH, type SignShape, toneOf } from "@/flight/signs";
import { FEAR, isStill } from "@/flight/words";
import { typeface } from "@/theme";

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
  /** Chosen by the player: the guns and the nose go there. */
  picked?: boolean;
  /** Under the protection of a station: nobody can hit it. */
  sheltered: boolean;
  passing: Passing;
  /** More about it, for whom the player has picked. */
  more?: string[];
  /** It looks for the player (AP-50): how sure it is that somebody is there, 0 to 1, and its colour. */
  watch?: { notice: number; color: string };
}

/** Boarders (E-065). */
export interface BoatMark {
  mark: HudMark;
  name: string;
  distance: number;
  /** They come for the player's ship: until they are there, s. */
  onUs: boolean;
  timeS?: number;
  friend: boolean;
  /** All the guns fire at it. */
  picked: boolean;
  /** At a hull: how far they are through, 0 to 1. */
  burnt?: number;
}

/** A place or a civil vessel. */
export interface Tag {
  mark: HudMark;
  /** Lines below it, the distance last. */
  lines: string[];
  passing?: Passing;
  /** Below the bar: the speed, and more about what the player has picked. */
  more?: string[];
  /** Drawn at its place when it is only a dot there. */
  sign?: SignShape;
  /** How far below its place the words begin, px. */
  below: number;
  picked?: boolean;
}

export interface HudData {
  missiles: { mark: HudMark; timeS?: number; onUs: boolean; distance: number }[];
  drones: { mark: HudMark; distance: number; armour: number; marked?: boolean; picked?: boolean; more?: string[]; passing?: Passing }[];
  ships?: ShipMark[];
  /** Pods and suits on their way or at a hull. */
  boats?: BoatMark[];
  /** Civil vessels and stations. */
  tags?: Tag[];
  /** Where to go: the port to dock at. */
  goal?: Tag;
  /** Where hunters think the player is. */
  guesses?: HudMark[];
  sight?: HudMark;
  /** Direction of the motion and its opposite. */
  course?: { ahead: HudMark; back: HudMark };
  /** Lead of the point defence by hand: where to point, and the share of the rounds that would hit. */
  aim?: { mark: HudMark; ready: boolean; chance?: number };
  /** The own missiles on their way. */
  own?: { mark: HudMark; distance: number }[];
  /** The hologram: words make room for it. */
  disc?: { x: number; y: number; r: number };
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
  c.font = `600 12px ${typeface}`;
  for (const t of d.tags ?? []) tag(c, w, t, d.disc);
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
    // Beside the ring around the target, whose name and distance stand above and below.
    if (d.aim.chance !== undefined) write(c, hitChance(d.aim.chance), x + 52, y + 4);
    if (d.sight?.inside && !d.aim.ready) {
      c.globalAlpha = 0.35;
      c.beginPath();
      c.moveTo(d.sight.x, d.sight.y);
      c.lineTo(x, y);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  if (d.goal) {
    const { mark, lines, passing, more } = d.goal;
    c.strokeStyle = c.fillStyle = GOLD;
    if (!mark.inside) outside(c, w, mark, 9, lines.join(" "), passing, d.disc);
    else {
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(mark.x, mark.y, 12, 0, 2 * Math.PI);
      c.stroke();
      words(c, w, mark, 28, [lines.join(" ")], passing, more, d.disc);
    }
  }
  for (const { x, y, inside } of d.guesses ?? []) {
    if (!inside) continue;
    c.save();
    c.strokeStyle = c.fillStyle = AMBER;
    c.lineWidth = 1.6;
    c.setLineDash([4, 4]);
    c.beginPath();
    c.arc(x, y, 13, 0, 2 * Math.PI);
    c.stroke();
    c.setLineDash([]);
    write(c, "sucht dich hier", x, y + 27);
    c.restore();
  }
  for (const t of d.drones) {
    c.strokeStyle = c.fillStyle = t.marked ? RED : AMBER;
    if (!t.mark.inside) {
      arrow(c, t.mark, 9);
      continue;
    }
    const { x, y } = t.mark;
    const s = 15;
    c.lineWidth = t.picked ? PICKED : 2;
    c.beginPath();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      c.moveTo(x + a * s, y + b * (s - 7));
      c.lineTo(x + a * s, y + b * s);
      c.lineTo(x + a * (s - 7), y + b * s);
    }
    c.stroke();
    c.lineWidth = 2;
    if (t.marked) {
      c.beginPath();
      c.arc(x, y, 22, 0, 2 * Math.PI);
      c.stroke();
    }
    c.fillRect(x - s, y + s + 4, 2 * s * t.armour, 3);
    words(c, w, t.mark, s + 20, [range(t.distance)], t.passing, t.more, d.disc);
  }
  for (const { mark: { x, y, inside }, distance } of d.own ?? []) {
    if (!inside || distance < 60) continue;
    c.strokeStyle = GREEN;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(x, y - 7);
    c.lineTo(x + 6, y + 4);
    c.lineTo(x - 6, y + 4);
    c.closePath();
    c.stroke();
  }
  for (const s of d.ships ?? []) shipMark(c, w, s, d.disc);
  for (const b of d.boats ?? []) boatMark(c, w, b, d.disc);
  for (const m of d.missiles) {
    if (!m.onUs) continue;
    const color = hudColor(m.timeS);
    c.strokeStyle = c.fillStyle = color;
    if (!m.mark.inside) {
      arrow(c, m.mark, color === RED ? 14 : 10);
      if (m.timeS !== undefined) {
        const back = 26;
        write(c, seconds(m.timeS), m.mark.x - Math.cos(m.mark.angle) * back, m.mark.y - Math.sin(m.mark.angle) * back + 4);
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
    if (m.timeS !== undefined) write(c, seconds(m.timeS), x, y - 17);
  }
  c.shadowBlur = 0;
}

/** A ring around the sign of a pod, broken while the guns do not aim at it, with its name: nothing else looks like it. */
function boatMark(c: CanvasRenderingContext2D, w: number, b: BoatMark, disc: HudData["disc"]): void {
  const color = b.friend ? GREEN : b.picked ? RED : BOARDERS;
  const { x, y, inside } = b.mark;
  const loud = b.onUs && !b.friend;
  c.save();
  c.strokeStyle = c.fillStyle = color;
  c.font = `700 ${loud ? 13 : 11}px ${typeface}`;
  const when = b.burnt !== undefined ? `${Math.round(100 * b.burnt)} %` : b.timeS !== undefined ? `${seconds(b.timeS)} s` : range(b.distance);
  if (!inside) {
    // Who it is the warning says.
    if (loud) outside(c, w, b.mark, 14, when, undefined, disc);
    c.restore();
    return;
  }
  const r = loud ? 20 : 13;
  drawSign(c, "pod", x, y, color);
  c.lineWidth = b.picked ? PICKED : 2.2;
  if (b.burnt !== undefined) {
    c.globalAlpha = 0.35;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.stroke();
    c.globalAlpha = 1;
    c.beginPath();
    c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * b.burnt);
    c.stroke();
  } else {
    if (!b.picked) c.setLineDash([(r * Math.PI) / 4, (r * Math.PI) / 4]);
    c.beginPath();
    c.arc(x, y, r, Math.PI / 8, 2 * Math.PI + Math.PI / 8);
    c.stroke();
    c.setLineDash([]);
  }
  if (loud || b.friend) write(c, b.name, x, y - r - 7);
  write(c, when, x, y + r + 16);
  if (loud && b.burnt === undefined) {
    c.font = `600 11px ${typeface}`;
    write(c, b.picked ? "alle PDC feuern" : "antippen", x, y + r + 31);
  }
  c.restore();
}

/** Corners, name, distance and hull; pale while it is sheltered. */
function shipMark(c: CanvasRenderingContext2D, w: number, s: ShipMark, disc: HudData["disc"]): void {
  const { x, y, inside } = s.mark;
  c.strokeStyle = c.fillStyle = s.watch?.color ?? (s.friend ? GREEN : s.marked ? RED : AMBER);
  c.globalAlpha = s.sheltered && !s.friend ? 0.75 : 1;
  if (!inside) {
    // Friends are looked for by name; who attacks has to be seen at once.
    outside(c, w, s.mark, s.friend ? 8 : 11, s.friend && s.name ? `${s.name} ${range(s.distance)}` : "", s.passing, disc);
    c.globalAlpha = 1;
    return;
  }
  const r = 19;
  c.lineWidth = s.picked ? PICKED : 2;
  c.beginPath();
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.moveTo(x + a * r, y + b * (r - 8));
    c.lineTo(x + a * r, y + b * r);
    c.lineTo(x + a * (r - 8), y + b * r);
  }
  c.stroke();
  c.lineWidth = 2;
  if (s.marked) {
    c.beginPath();
    c.arc(x, y, 27, 0, 2 * Math.PI);
    c.stroke();
  }
  if (s.watch && s.watch.notice > 0.01) {
    // Full circle: it is sure.
    c.lineWidth = 3.5;
    c.beginPath();
    c.arc(x, y, 31, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * s.watch.notice);
    c.stroke();
  }
  write(c, s.name, x, y - (s.watch ? 37 : r + 7));
  if (s.hull < 0.995) c.fillRect(x - r, y + r + 4, 2 * r * s.hull, 3);
  words(c, w, s.mark, r + 20, [range(s.distance)], s.passing, s.more, disc);
  c.globalAlpha = 1;
}

/** How strong the corners are around what the player has chosen, px. */
const PICKED = 4;
const PALE = "#dbe6fb";
const GOLD = "#ffd76a";

/** Words with a dark edge, to be read in front of clouds and of space alike. */
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  c.save();
  c.lineJoin = "round";
  c.lineWidth = 3;
  c.strokeStyle = "rgba(4, 8, 18, 0.62)";
  c.shadowBlur = 0;
  c.strokeText(text, x, y);
  c.fillText(text, x, y);
  c.restore();
}

/** What there is to say about a mark, `below` px under it: lines, the bar, and more under that. What
 *  is dangerous comes first and in its colour. Where the hologram stands in the way they go beside it. */
function words(c: CanvasRenderingContext2D, w: number, { x, y }: HudMark, below: number, lines: string[], p?: Passing, more: string[] = [],
  disc?: HudData["disc"]): void {
  const fear = p && p.danger !== Danger.Clear ? [FEAR[p.danger]] : [];
  const small = `600 11px ${typeface}`;
  const tall = 13 * (lines.length - 1) + (p ? 9 + 14 * (fear.length + more.length) : 0);
  const wide = Math.max(...[...lines, ...more].map((t) => c.measureText(t).width), 2 * REACH);
  const half = wide / 2;
  let mid = Math.min(w - half - 5, Math.max(half + 5, x));
  let top = y + below;
  if (disc && Math.abs(mid - disc.x) < half + disc.r && top + tall > disc.y - 0.85 * disc.r && top - 12 < disc.y + 0.85 * disc.r) {
    const side = disc.x + disc.r + 10 + wide < w ? 1 : -1;
    mid = disc.x + side * (disc.r + 10 + half);
    top = Math.max(y + 4, disc.y - 0.7 * disc.r);
    c.save();
    c.globalAlpha *= 0.6;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x + side * 14, y);
    c.lineTo(mid - side * (half + 4), top - 4);
    c.stroke();
    c.restore();
  }
  lines.forEach((text, i) => write(c, text, mid, top + 13 * i));
  if (!p) return;
  top += 13 * (lines.length - 1) + 9;
  drawBar(c, mid, top, p);
  c.save();
  [...fear, ...more].forEach((text, i) => {
    const loud = i < fear.length;
    c.font = loud ? `700 13px ${typeface}` : small;
    c.fillStyle = loud || (i === fear.length && !isStill(p)) ? toneOf(p) : PALE;
    write(c, text, mid, top + 17 + 14 * i);
  });
  c.restore();
}

function tag(c: CanvasRenderingContext2D, w: number, t: Tag, disc: HudData["disc"]): void {
  const { x, y, inside } = t.mark;
  c.save();
  c.font = `600 11px ${typeface}`;
  c.fillStyle = c.strokeStyle = PALE;
  if (!inside) {
    // Only what is dangerous, or what somebody has asked for
    outside(c, w, t.mark, 9, t.lines.join(" "), t.passing, disc);
    c.restore();
    return;
  }
  c.globalAlpha = t.picked || (t.passing && t.passing.danger !== Danger.Clear) ? 1 : 0.88;
  if (t.sign) drawSign(c, t.sign, x, y, PALE);
  if (t.picked) {
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(x, y, 14, 0, 2 * Math.PI);
    c.stroke();
  }
  words(c, w, t.mark, t.below, t.lines, t.passing, t.more, disc);
  c.restore();
}

/** Arrow at the rim with words on its inner side, never on top of it. */
function outside(c: CanvasRenderingContext2D, w: number, m: HudMark, size: number, text: string, p?: Passing,
  disc?: HudData["disc"]): void {
  const fear = p && p.danger !== Danger.Clear ? p : undefined;
  if (fear) c.fillStyle = toneOf(fear);
  arrow(c, m, fear ? size + 3 : size);
  if (!text && !fear) return;
  const lines = [text, ...(fear ? [FEAR[fear.danger]] : [])].filter((t) => t);
  const half = Math.max(...lines.map((t) => c.measureText(t).width), 2 * REACH) / 2;
  let x = Math.min(w - half - 6, Math.max(half + 6, m.x - Math.cos(m.angle) * (half + 15)));
  const y = m.y - Math.sin(m.angle) * 22 + 4;
  // Beside the hologram, not across it
  if (disc && Math.abs(x - disc.x) < half + disc.r && Math.abs(y - disc.y) < disc.r) x = disc.x + (disc.x > w / 2 ? -1 : 1) * (disc.r + 8 + half);
  // Towards the middle of the picture there is room.
  lines.forEach((t, i) => write(c, t, x, y + (Math.sin(m.angle) > 0.3 ? -14 * (lines.length - 1 - i) : 14 * i)));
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
const hitChance = (p: number) => (p < 0.001 ? "unter 0,1 %" : `${p < 0.0995 ? (100 * p).toFixed(1).replace(".", ",") : Math.round(100 * p)} %`);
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
const RIM: Rim = { mid: 0.41, half: 0.235 };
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
