// People (AP-34): the files are complete and sound, and the corrections to recorded motions do what
// they say: hands arrive, heads turn no further than necks can, and nobody comes apart.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { before, describe, it } from "node:test";

import { FILES, SKIN } from "../src/probe3d/people/files";
import { type Frame, type Motion, Pack, refine, type Shape } from "../src/probe3d/people/pack";
import { KEYS, LAP, UPRIGHT } from "../src/probe3d/people/places";
import { stance } from "../src/probe3d/inside/poses";
import { PersonDoing } from "../src/core/sortie";
import { DEEP, helmetGeometry, suitGeometry } from "../src/probe3d/people/suit";
import { about, held, type Quat, Rig, turn, type Vec } from "../src/probe3d/people/rig";

const DIR = path.join(import.meta.dirname, "../public/people");
const PEOPLE = ["f1", "f2", "f3", "f4", "m1", "m2", "m3", "m4", "m5"];
const SEXES = ["f", "m"] as const;
const open = (key: string) => {
  const b = fs.readFileSync(path.join(DIR, FILES[key]));
  return Pack.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
};
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const far = (a: Vec, b: Vec) => Math.hypot(...sub(a, b));
const RAD = 180 / Math.PI;

const frames = {} as Record<"f" | "m", Frame>;
const moves = {} as Record<"f" | "m", Record<string, Motion>>;
const shapes: Record<string, Shape> = {};

before(async () => {
  for (const sex of SEXES) {
    const body = await open(`body-${sex}`);
    frames[sex] = body.frame();
    shapes[`body-${sex}`] = body.shape("body")!;
    moves[sex] = (await open(`moves-${sex}`)).motions();
  }
  for (const p of PEOPLE) {
    const head = await open(`head-${p}`);
    shapes[`head-${p}`] = head.shape("head")!;
    const hair = head.shape("hair");
    if (hair) shapes[`hair-${p}`] = hair;
  }
});

describe("people: files", () => {
  it("everything named is there under the name of its content, and nothing else", () => {
    const names = Object.values(FILES);
    assert.deepEqual(fs.readdirSync(DIR).filter((f) => f !== "LICENSE.txt").sort(), [...names].sort());
    for (const name of names) {
      const sum = createHash("sha256").update(fs.readFileSync(path.join(DIR, name))).digest("hex");
      assert.ok(sum.startsWith(name.split(".").at(-2)!), name);
    }
    for (const p of PEOPLE) assert.ok(FILES[`head-${p}`] && FILES[`head-${p}-colour.webp`] && SKIN[p as keyof typeof SKIN], p);
  });

  it("all of them together stay a small download", () => {
    const bytes = Object.values(FILES).reduce((s, f) => s + fs.statSync(path.join(DIR, f)).size, 0);
    assert.ok(bytes < 3.4e6, `${(bytes / 1e6).toFixed(2)} MB`);
  });

  it("surfaces are whole: four bones share each vertex, every corner exists", () => {
    for (const [name, s] of Object.entries(shapes)) {
      const n = s.place.length / 3;
      const bones = frames[name.at(-1) === "f" || name.includes("-f") ? "f" : "m"].names.length;
      assert.equal(s.weights.length, 4 * n);
      for (let i = 0; i < n; i++) {
        assert.equal(s.weights[4 * i] + s.weights[4 * i + 1] + s.weights[4 * i + 2] + s.weights[4 * i + 3], 255, name);
        const long = Math.hypot(s.normal[3 * i], s.normal[3 * i + 1], s.normal[3 * i + 2]);
        assert.ok(Math.abs(long - 1) < 0.02, `${name}: normal of ${long}`);
      }
      assert.ok(s.bones.every((b) => b < bones), name);
      assert.ok(s.index.every((i) => i < n), name);
    }
  });

  it("they are as tall as people are", () => {
    for (const p of PEOPLE) {
      const all = [shapes[`body-${p[0]}`], shapes[`head-${p}`]].flatMap((s) => [...s.place].filter((_, i) => i % 3 === 1));
      const [low, high] = [all.reduce((a, b) => Math.min(a, b)), all.reduce((a, b) => Math.max(a, b))];
      assert.ok(Math.abs(low) < 0.03 && high > 1.6 && high < 1.95, `${p}: ${low.toFixed(2)} to ${high.toFixed(2)} m`);
    }
  });

  it("motions run without jumps, also from the end to the start", () => {
    for (const sex of SEXES) {
      for (const [name, m] of Object.entries(moves[sex])) {
        const wide = m.turn.length * 4;
        let worst = 0;
        for (let i = 0; i < m.poses; i++) {
          const j = (i + 1) % m.poses;
          for (let b = 0; b < wide; b += 4) {
            const [p, q] = [i, j].map((k) => [0, 1, 2, 3].map((c) => m.turns[k * wide + b + c] / 32767));
            const dot = Math.abs(p.reduce((s, x, c) => s + x * q[c], 0)) / (Math.hypot(...p) * Math.hypot(...q));
            worst = Math.max(worst, 2 * Math.acos(Math.min(1, dot)) * RAD);
          }
        }
        assert.ok(worst < 35, `${sex} ${name}: ${worst.toFixed(0)}° within 1/${m.rate} s`);
      }
    }
  });
});

describe("people: the skeleton", () => {
  const seated = (sex: "f" | "m", move = "rest", at = 1) => {
    const rig = new Rig(frames[sex]);
    rig.play(moves[sex][move], at);
    rig.solve();
    return rig;
  };
  const near = (a: Vec, b: Vec, by: number, what = "") => assert.ok(far(a, b) < by, `${what} ${a.map((x) => x.toFixed(4))} is not ${b.map((x) => x.toFixed(4))}`);

  it("a hand is held as asked: fingers along x, palm along y", () => {
    for (const [fingers, palm] of [[[0, 0, 1], [0, -1, 0]], [[0.6, 0, 0.8], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]]] as [Vec, Vec][]) {
      const q = held(fingers, palm);
      near(turn(q, [1, 0, 0]), fingers, 1e-6);
      near(turn(q, [0, 1, 0]), palm, 1e-6);
    }
    // A palm that is not at right angles to the fingers comes as near as it can.
    near(turn(held([0, 0, 1], [0, -1, 1]), [0, 1, 0]), [0, -1, 0], 1e-6);
  });

  it("a posture from the core puts feet, knees and hands where it says (AP-88)", () => {
    // Somebody in the middle of a step, in the order of the core's joints: hips, chest, head, then left and right.
    const joints = [0, 0.9, 0, 0, 1.38, 0.03, 0, 1.6, 0.05, 0.17, 1.36, 0.06, -0.17, 1.36, 0, 0.2, 1.09, -0.02, -0.2, 1.1, 0.02, 0.2, 0.85, 0.07, -0.2, 0.88, 0.16,
      0.09, 0.9, 0, -0.09, 0.9, 0, 0.09, 0.5, 0.15, -0.09, 0.48, 0.05, 0.09, 0.09, 0.28, -0.09, 0.12, -0.18, 0.09, 0.02, 0.42, -0.09, 0.02, -0.06];
    for (const sex of SEXES) {
      const rig = new Rig(frames[sex]);
      rig.play(moves[sex].stand, 0);
      rig.solve();
      rig.pose({ joints, limp: false, shift: [0, 0, 0], share: 1 });
      // Made up for somebody of middle size, so limbs cannot be exactly as long.
      for (const [bone, j] of [["L Foot", 13], ["R Foot", 14], ["L Hand", 7], ["R Hand", 8], ["L Calf", 11], ["R Calf", 12]] as const) {
        near(rig.joint(bone), joints.slice(3 * j, 3 * j + 3) as unknown as Vec, 0.1, `${sex} ${bone}`);
      }
    }
  });

  it("wrists arrive where they are sent, and arms keep their length", () => {
    for (const sex of SEXES) {
      for (const [side, x] of [["L", 1], ["R", -1]] as const) {
        const rig = seated(sex);
        const arm = () => [far(rig.joint(`${side} UpperArm`), rig.joint(`${side} Forearm`)), far(rig.joint(`${side} Forearm`), rig.joint(`${side} Hand`))];
        const long = arm();
        const goal: Vec = [x * 0.14, 0.81, 0.3];
        const hold = held([0, 0, 1], [0, -1, 0]);
        rig.reach(side, goal, 1, hold);
        near(rig.joint(`${side} Hand`), goal, 1e-4, `${sex} ${side}`);
        near(turn(rig.worldTurn(`${side} Hand`), [1, 0, 0]), [0, 0, 1], 1e-3);
        arm().forEach((l, i) => assert.ok(Math.abs(l - long[i]) < 1e-4));
        // Nobody can reach three metres: the arm points there, stretched.
        const shoulder = rig.joint(`${side} UpperArm`);
        rig.reach(side, [0, 1, 3], 1);
        const reach = far(rig.joint(`${side} Hand`), shoulder);
        assert.ok(reach > long[0] + long[1] - 0.01 && reach < long[0] + long[1]);
      }
    }
  });

  it("whoever aims has both hands at the gun and the feet on the floor, also when ducked", () => {
    for (const sex of SEXES) {
      for (const low of [0, 0.5, 1]) {
        for (const pitch of [-0.4, 0, 0.4]) {
          const rig = new Rig(frames[sex]);
          rig.play(moves[sex].stand, 1);
          const doing = stance({ doing: PersonDoing.Aim, sex, pitch, low, loading: false, speed: 0, time: 1 });
          assert.equal(doing.holds, "gun");
          if (doing.lean) rig.lean(...doing.lean);
          rig.solve();
          const feet = [rig.joint("L Foot"), rig.joint("R Foot")];
          const eyes = rig.eyes()[1];
          rig.crouch(doing.low ?? 0);
          near(rig.joint("L Foot"), feet[0], 0.01);
          near(rig.joint("R Foot"), feet[1], 0.01);
          assert.ok(eyes - rig.eyes()[1] >= 0.4 * low, `${sex} ${low}: eyes down by ${eyes - rig.eyes()[1]}`);
          for (const [side, h] of [["L", doing.left!], ["R", doing.right!]] as const) {
            rig.reach(side, h.at, h.share, h.hold);
            near(rig.joint(`${side} Hand`), h.at, 0.03, `${sex} ${side} low ${low} pitch ${pitch}`);
          }
        }
      }
    }
  });

  it("keys and lap are where a hand can be with a bent arm", () => {
    for (const sex of SEXES) {
      for (const [goal, lean] of [[KEYS[sex], UPRIGHT[sex]], [LAP[sex], 0]] as const) {
        const rig = new Rig(frames[sex]);
        rig.play(moves[sex].rest, 1);
        rig.lean(lean, 0);
        rig.solve();
        rig.reach("L", goal, 1);
        near(rig.joint("L Hand"), goal, 1e-4, sex);
        const [s, e, w] = ["UpperArm", "Forearm", "Hand"].map((b) => rig.joint(`L ${b}`));
        const [a, b] = [sub(s, e), sub(w, e)];
        const bend = Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))) * RAD;
        assert.ok(bend > 80 && bend < 150, `${sex}: ${bend.toFixed(0)}° at the elbow`);
      }
    }
  });

  it("a head turns to what it looks at, but no further than a neck allows; the arms stay", () => {
    for (const sex of SEXES) {
      const rig = seated(sex);
      const eyes = rig.eyes();
      const hands = ["L Hand", "R Hand"].map((b) => rig.joint(b));
      const at = (yaw: number, up: number): Vec => [
        eyes[0] + 5 * Math.sin(yaw / RAD) * Math.cos(up / RAD), eyes[1] + 5 * Math.sin(up / RAD), eyes[2] + 5 * Math.cos(yaw / RAD) * Math.cos(up / RAD),
      ];
      const angles = () => {
        const f = rig.facing();
        return [Math.atan2(f[0], f[2]) * RAD, Math.asin(f[1]) * RAD];
      };
      for (const [yaw, up] of [[40, 0], [-35, 10], [0, -25]]) {
        const r = seated(sex);
        r.lookAt(at(yaw, up), 1);
        const f = r.facing();
        // The eyes sit ahead of the neck, so the face comes a little beside; 2° nobody sees.
        assert.ok(Math.abs(Math.atan2(f[0], f[2]) * RAD - yaw) < 2 && Math.abs(Math.asin(f[1]) * RAD - up) < 2, `${sex}: ${yaw}°, ${up}°`);
      }
      rig.lookAt(at(175, 0), 1);
      assert.ok(Math.abs(angles()[0]) < 80, `${angles()[0].toFixed(0)}° behind the back`);
      rig.lookAt(at(0, -85), 1);
      assert.ok(angles()[1] > -45);
      ["L Hand", "R Hand"].forEach((b, i) => near(rig.joint(b), hands[i], 1e-4, b));
    }
  });

  it("what goes to the graphics chip carries each joint from where it rests to where it is", () => {
    for (const sex of SEXES) {
      const rest = new Rig(frames[sex]);
      const out = new Float32Array(16 * rest.count);
      rest.write(out);
      for (let i = 0; i < out.length; i++) assert.ok(Math.abs(out[i] - (i % 16 % 5 === 0 ? 1 : 0)) < 1e-5);
      const rig = seated(sex, "think", 3);
      rig.write(out);
      frames[sex].names.forEach((name, i) => {
        const [x, y, z] = rest.joint(name);
        const moved = [0, 1, 2].map((r) => out[16 * i + r] * x + out[16 * i + 4 + r] * y + out[16 * i + 8 + r] * z + out[16 * i + 12 + r]);
        near(moved as unknown as Vec, rig.joint(name), 1e-4, name);
      });
    }
  });

  it("fingers bend towards the palm", () => {
    const hold = held([0, 0, 1], [0, -1, 0]);
    const tip = (bend: number) => {
      const r = new Rig(frames.f);
      r.play(moves.f.rest, 1);
      r.fingers("L", [0, bend, bend, bend, bend], 1);
      r.solve();
      r.reach("L", [0.14, 0.81, 0.3], 1, hold);
      return r.joint("L Finger12")[1];
    };
    assert.ok(tip(0.6) < tip(0) - 0.02);
  });

  it("thrust from behind leans nobody forwards, thrust to the left moves the head left", () => {
    const lean = (forward: number, left: number) => {
      const r = new Rig(frames.m);
      r.play(moves.m.rest, 1);
      r.lean(forward, left);
      r.solve();
      return r.joint("Head");
    };
    const calm = lean(0, 0);
    assert.ok(lean(0.1, 0)[2] > calm[2] + 0.02);
    assert.ok(lean(0, 0.1)[0] > calm[0] + 0.02);
  });
});

describe("people: rounder outlines", () => {
  const flat = (normals: number[]): Shape => ({
    place: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normal: new Float32Array(normals), uv: new Float32Array(6), bones: new Uint8Array(12).map((_, i) => i % 4),
    weights: new Uint8Array([255, 0, 0, 0, 128, 127, 0, 0, 100, 100, 55, 0]), ao: new Uint8Array([0, 100, 200]), index: new Uint16Array([0, 1, 2]),
  });

  it("four triangles for one; what is flat stays flat", () => {
    const r = refine(flat([0, 0, 1, 0, 0, 1, 0, 0, 1]));
    assert.equal(r.index.length, 12);
    assert.equal(r.place.length, 18);
    for (let i = 2; i < 18; i += 3) assert.equal(r.place[i], 0);
    for (let i = 0; i < 6; i++) assert.equal(r.weights.slice(4 * i, 4 * i + 4).reduce((a, b) => a + b, 0), 255);
  });

  it("the middle of an edge on a ball comes nearer to the ball", () => {
    // A corner of a ball of radius 1: the middle of a chord lies at cos 45° = 0.707 from its centre.
    const s = flat([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    s.place.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const r = refine(s);
    for (let i = 3; i < 6; i++) {
      // The middle (½, ½) laid on the tangent planes of both ends is (1, ½) and (½, 1), their mean
      // (¾, ¾); 0.7 of the way there from (½, ½) is (0.675, 0.675).
      const from = Math.hypot(r.place[3 * i], r.place[3 * i + 1], r.place[3 * i + 2]);
      assert.ok(Math.abs(from - 0.675 * Math.SQRT2) < 1e-6, String(from));
    }
  });
});

// Keeps the helper honest: a turn by 90° about y brings z to x.
describe("people: turning", () => {
  it("about an axis", () => {
    const q: Quat = about([0, 1, 0], Math.PI / 2);
    const [x, y, z] = turn(q, [0, 0, 1]);
    assert.ok(Math.abs(x - 1) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z) < 1e-9);
  });
});

describe("people: suits and helmets", () => {
  it("the helmet has room for every head, and its glass stands before every nose", async () => {
    for (const key of Object.keys(SKIN)) {
      const body = await open(`body-${key[0]}`);
      const rig = new Rig(body.frame());
      const { shell, glass } = helmetGeometry(rig, DEEP[key[0] as "f" | "m"]);
      const eyes = rig.eyes();
      const mid = [0, eyes[1], eyes[2] - 0.085];
      // How far the helmet reaches each way from the middle of the head, in steps of 15 degrees
      const cell = (x: number, y: number, z: number) => `${Math.round(Math.atan2(x, z) / 0.262)} ${Math.round(Math.asin(y / Math.hypot(x, y, z)) / 0.262)}`;
      const reach = new Map<string, number>();
      for (const g of [shell, glass]) {
        const p = g.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const [x, y, z] = [p.getX(i) - mid[0], p.getY(i) - mid[1], p.getZ(i) - mid[2]];
          reach.set(cell(x, y, z), Math.min(reach.get(cell(x, y, z)) ?? 9, Math.hypot(x, y, z)));
        }
      }
      const head = await open(`head-${key}`);
      let out = 0;
      for (const part of ["head", "hair"]) {
        const s = head.shape(part);
        for (let i = 0; s && i < s.place.length; i += 3) {
          const [x, y, z] = [s.place[i] - mid[0], s.place[i + 1] - mid[1], s.place[i + 2] - mid[2]];
          if (y > -0.09) out = Math.max(out, Math.hypot(x, y, z) - (reach.get(cell(x, y, z)) ?? 9));
        }
      }
      assert.ok(out < 0.004, `${key}: ${(out * 1000).toFixed(0)} mm outside`);
    }
  });

  it("a suit is the body with more on it, bound to real bones, and closes from the feet to the gloves", async () => {
    for (const sex of ["f", "m"]) {
      const body = await open(`body-${sex}`);
      const s = body.shape("body")!;
      const g = suitGeometry(s, body.frame(), new Rig(body.frame()));
      const [p, w, b, make] = ["position", "skinWeight", "skinIndex", "make"].map((n) => g.getAttribute(n));
      const n = s.place.length / 3;
      assert.ok(p.count > n);
      for (let i = 0; i < p.count; i++) {
        assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)));
        assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.02);
        assert.ok(b.getX(i) < body.frame().names.length);
        if (i < n) assert.ok(Math.hypot(p.getX(i) - s.place[3 * i], p.getY(i) - s.place[3 * i + 1], p.getZ(i) - s.place[3 * i + 2]) < 0.05);
      }
      const at = (test: (i: number) => boolean) => Array.from({ length: n }, (_, i) => i).filter(test).map((i) => make.getW(i));
      const feet = at((i) => s.place[3 * i + 1] < 0.1);
      const hands = at((i) => Math.abs(s.place[3 * i]) > 0.56);
      assert.ok(Math.max(...feet) < 0.1 && Math.min(...hands) > 0.85 && Math.max(...hands) < 1);
    }
  });
});
