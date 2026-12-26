// What lies over the picture of somebody on foot with a gun (E-064): where a shot goes and how far it may be off, that
// it has hit, and that one is hit oneself. Flat shapes on the canvas of the marks.
import type { HudMark } from "@/combat/hud";
import type { FootView, GunShot } from "@/core/sortie";
import { typeface } from "@/theme";

const LINE = "rgba(236, 243, 255, 0.92)";
const HIT = "#ffffff";
const DOWN = "#ff5a4d";
const HIT_S = 0.22;
const HURT_S = 0.9;

export interface AimPicture {
  foot: FootView;
  shots: readonly GunShot[];
  /** Upright angle of the view, rad. */
  fov: number;
  /** Where the player looks in this place, rad. */
  yaw: number;
  /** The ship that somebody in a pod flies to. */
  goal?: { mark: HudMark; name: string };
}

export class AimMarks {
  private hit = 0;
  private hard = false;
  /** Those who have hit the player: from where, rad to the left of the view, and how long ago. */
  private readonly wounds: { from: number; age: number }[] = [];
  private health = 1;

  draw(c: CanvasRenderingContext2D, w: number, h: number, dt: number, p: AimPicture): void {
    const { foot } = p;
    c.clearRect(0, 0, w, h);
    this.hit = Math.max(0, this.hit - dt / HIT_S);
    for (const s of p.shots) {
      if (s.mine && s.hit) [this.hit, this.hard] = [1, s.head || s.down];
      if (s.hitMe) this.wounds.push({ from: Math.atan2(-(s.start.z - foot.at.z), s.start.x - foot.at.x) - p.yaw, age: 0 });
    }
    for (const x of this.wounds) x.age += dt;
    while (this.wounds.length > 0 && this.wounds[0].age > HURT_S) this.wounds.shift();
    this.health += (foot.health - this.health) * (1 - Math.exp(-dt * 6));

    if (foot.ride && !foot.ride.pod) visor(c, w, h);
    const fresh = Math.max(0, ...this.wounds.map((x) => 1 - x.age / HURT_S));
    const red = foot.outS > 0 ? 0.75 : Math.min(0.8, 0.75 * (1 - this.health) + 0.35 * fresh);
    if (red > 0.02) {
      const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.56);
      g.addColorStop(0, "rgba(150, 12, 8, 0)");
      g.addColorStop(1, `rgba(150, 12, 8, ${red.toFixed(3)})`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    if (foot.outS > 0) {
      c.fillStyle = "rgba(4, 6, 12, 0.45)";
      c.fillRect(0, 0, w, h);
      return;
    }
    if (p.goal?.mark.inside) {
      const { mark: { x, y }, name } = p.goal;
      c.save();
      c.strokeStyle = c.fillStyle = "#ffb347";
      c.lineWidth = 1.8;
      c.shadowColor = "rgba(0, 0, 0, 0.85)";
      c.shadowBlur = 3;
      c.beginPath();
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        c.moveTo(x + sx * 20, y + sy * 12);
        c.lineTo(x + sx * 20, y + sy * 20);
        c.lineTo(x + sx * 12, y + sy * 20);
      }
      c.stroke();
      c.font = `600 12px ${typeface}`;
      c.textAlign = "center";
      c.fillText(name, x, y - 28);
      c.restore();
    }
    const [x, y] = [w / 2, h / 2];
    c.save();
    c.translate(x, y);
    c.lineCap = "round";
    c.shadowColor = "rgba(0, 0, 0, 0.85)";
    c.shadowBlur = 3;
    if (foot.armed && foot.loading === undefined && !foot.ride) {
      // Two standard deviations: most shots end inside of the ticks.
      const gap = Math.max(5, (Math.tan(2 * foot.spreadRad) / Math.tan(p.fov / 2)) * (h / 2));
      c.strokeStyle = LINE;
      c.fillStyle = LINE;
      c.lineWidth = 2;
      if (!foot.aimed) {
        c.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          c.moveTo(dx * gap, dy * gap);
          c.lineTo(dx * (gap + 8), dy * (gap + 8));
        }
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, foot.aimed ? 1.7 : 1.3, 0, 7);
      c.fill();
    }
    if (this.hit > 0) {
      c.globalAlpha = this.hit;
      c.strokeStyle = this.hard ? DOWN : HIT;
      c.lineWidth = this.hard ? 3 : 2.2;
      const [a, b] = this.hard ? [7, 17] : [7, 13];
      c.beginPath();
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        c.moveTo(dx * a, dy * a);
        c.lineTo(dx * b, dy * b);
      }
      c.stroke();
    }
    for (const { from, age } of this.wounds) {
      c.globalAlpha = 1 - age / HURT_S;
      c.strokeStyle = DOWN;
      c.lineWidth = 5;
      c.beginPath();
      c.arc(0, 0, 64, -Math.PI / 2 - from - 0.35, -Math.PI / 2 - from + 0.35);
      c.stroke();
    }
    c.restore();
  }
}

/** The edge of the helmet around the face. */
function visor(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.ellipse(w / 2, h * 0.47, w * 0.56, h * 0.52, 0, 0, 2 * Math.PI, true);
  c.fillStyle = "#0a0d13";
  c.shadowColor = "rgba(120, 170, 230, 0.55)";
  c.shadowBlur = 26;
  c.fill("evenodd");
  c.restore();
}
