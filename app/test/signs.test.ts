// The marks on the flight's picture (AP-38): does it come or go, how fast, and is it dangerous.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { drawHud, type HudData, type HudMark } from "../src/combat/hud";
import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { Danger, type Passing } from "../src/core/combat";
import { SortiePointing, SortieStart, SortieStation } from "../src/core/sortie";
import { contactOf, stationKey } from "../src/flight/contacts";
import { AWAY, BRAKE, CLOSER, LATE, REACH, swing, toneOf } from "../src/flight/signs";
import { SortieSession } from "../src/flight/sortie";
import { CORE } from "./core-file";

before(() => initCore(CORE));

const passing = (closingMPerS: number, danger = Danger.Clear): Passing => ({ distanceM: 900, closingMPerS, nearestM: 140, timeS: closingMPerS > 0 ? 40 : undefined, danger });
const inside: HudMark = { x: 200, y: 300, inside: true, angle: 0 };
const outside: HudMark = { x: 360, y: 300, inside: false, angle: 0 };

/** What is written, and the thick lines of the bars. */
function drawn(data: Partial<HudData>) {
  const words: { text: string; x: number; y: number; color: string }[] = [];
  const bars: { from: number; to: number; color: string }[] = [];
  let line: number[] = [];
  const c: Record<string, unknown> = {
    measureText: (t: string) => ({ width: 6 * t.length }),
    fillText: (text: string, x: number, y: number) => words.push({ text, x, y, color: c.fillStyle as string }),
    beginPath: () => (line = []),
    moveTo: (x: number) => line.push(x),
    lineTo: (x: number) => line.push(x),
    stroke: () => c.lineWidth === 4 && bars.push({ from: line[0], to: line[1], color: c.strokeStyle as string }),
  };
  for (const k of ["clearRect", "fillRect", "arc", "rect", "closePath", "fill", "save", "restore", "translate", "rotate", "strokeText"]) c[k] = () => {};
  drawHud(c as unknown as CanvasRenderingContext2D, 390, 700, { missiles: [], drones: [], pain: 0, ...data });
  return { words, bars, text: words.map((w) => w.text) };
}

describe("marks of what is in sight", () => {
  it("the bar goes left for closer, right for away, and is nothing at rest", () => {
    assert.equal(swing(0), 0);
    // ln(x + sqrt(x² + 1)) for x = v / 0.3, as a share of that for 1000 m/s, 8.8049
    for (const [v, share] of [[1, 0.2179], [10, 0.477], [100, 0.7385], [1000, 1], [30_000, 1]]) {
      assert.ok(Math.abs(swing(v) + share) < 1e-3, `${v} m/s closer: ${swing(v)}`);
      assert.ok(Math.abs(swing(-v) - share) < 1e-3, `${v} m/s away: ${swing(-v)}`);
    }
  });

  it("green for away, blue for closer, and danger before both", () => {
    assert.equal(toneOf(passing(-5)), AWAY);
    assert.equal(toneOf(passing(5)), CLOSER);
    assert.equal(toneOf(passing(5, Danger.Brake)), BRAKE);
    assert.equal(toneOf(passing(5, Danger.Late)), LATE);
  });

  it("stands under the distance, with its speed only where somebody asked", () => {
    const lines = ["Beaver · Frachter", "900 m"];
    const closer = drawn({ tags: [{ mark: inside, lines, passing: passing(10), below: 20 }] });
    assert.deepEqual(closer.text, lines);
    assert.equal(closer.bars.length, 1);
    assert.ok(Math.abs(closer.bars[0].from - 200) < 1e-9 && Math.abs(closer.bars[0].to - (200 - 0.477 * REACH)) < 0.05);
    assert.equal(closer.bars[0].color, CLOSER);
    const away = drawn({ tags: [{ mark: inside, lines, passing: passing(-10), more: ["10,0 m/s"], below: 20 }] });
    assert.deepEqual(away.text, [...lines, "10,0 m/s"]);
    assert.ok(away.bars[0].to > 200 && away.bars[0].color === AWAY);
    assert.equal(drawn({ tags: [{ mark: inside, lines, passing: passing(0), below: 20 }] }).bars.length, 0);
    // One line under the other
    for (const { words } of [closer, away]) words.slice(1).forEach((w, i) => assert.ok(w.y >= words[i].y + 11, `${w.text}: ${w.y} under ${words[i].y}`));
  });

  it("warns in words, also of what is outside the picture", () => {
    const lines = ["Carillon", "2,4 km"];
    const seen = drawn({ goal: { mark: inside, lines, passing: passing(300, Danger.Brake), more: ["300 m/s"], below: 28 } });
    assert.deepEqual(seen.text, ["Carillon 2,4 km", "Jetzt bremsen", "300 m/s"]);
    assert.equal(seen.words[1].color, BRAKE);
    const behind = drawn({ tags: [{ mark: outside, lines, passing: passing(300, Danger.Late), below: 20 }] });
    assert.deepEqual(behind.text, ["Carillon 2,4 km", "Ausweichen!"]);
    // Next to the arrow, not on it, and within the picture
    for (const w of behind.words) assert.ok(w.x + 3 * w.text.length < 360 - 9 && w.x > 0, `${w.text} at ${w.x}`);
    const ship = { mark: outside, name: "Ada", distance: 2_400, hull: 1, friend: true, marked: false, sheltered: false, passing: passing(5) };
    assert.deepEqual(drawn({ ships: [ship] }).text, ["Ada 2,4 km"]);
    assert.deepEqual(drawn({ ships: [{ ...ship, friend: false }] }).text, [], "who attacks is an arrow and no more");
  });

  it("makes room for the hologram, and stays in the picture", () => {
    const goal = { mark: inside, lines: ["Highwatch", "1,6 km"], passing: passing(300, Danger.Late), more: ["300 m/s"], below: 28 };
    const disc = { x: 195, y: 350, r: 58 };
    const { words } = drawn({ goal, disc });
    assert.equal(words.length, 3);
    for (const w of words) assert.ok(w.x - 3 * w.text.length > disc.x + disc.r && w.x + 3 * w.text.length < 390, `${w.text} at ${w.x}`);
    // One in the corner on the right leaves only the left.
    const corner = { x: 310, y: 90, r: 75 };
    for (const w of drawn({ goal: { ...goal, mark: { ...inside, x: 300, y: 60 } }, disc: corner }).words) assert.ok(w.x + 3 * w.text.length < corner.x - corner.r);
    const [name] = drawn({ goal: { ...goal, mark: { ...inside, x: 385 } } }).words;
    assert.ok(name.x + 3 * name.text.length <= 390, "at the edge of the picture");
  });

  it("the ship's own words for what it is about to hit", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    for (const station of [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore]) {
      assert.equal(contactOf(s, stationKey(station))!.passing.danger, Danger.Clear, "at rest nothing is dangerous");
    }
    // Full throttle towards another station: first there is time, then it is time to brake, then it is too late.
    s.undock();
    s.aimFor(SortieStation.Highwatch);
    s.order({ pointing: SortiePointing.Goal });
    for (let i = 0; i < 400; i++) s.advance(0.05);
    const danger = (): Danger => s.now.passingGoal.danger;
    assert.ok(danger() === Danger.Clear);
    s.setInput("test", { ...IDLE, throttle: 1 });
    const said: { danger: Danger; left: number; fast: number }[] = [];
    while (s.running && said.length < 2000 && danger() !== Danger.Late) {
      s.advance(0.05);
      said.push({ danger: danger(), left: s.now.passingGoal.distanceM, fast: s.now.passingGoal.closingMPerS });
    }
    const first = said.find((x) => x.danger === Danger.Brake)!;
    const last = said.at(-1)!;
    assert.equal(last.danger, Danger.Late);
    assert.ok(first.left > last.left && first.fast > 50, `${first.left} m with ${first.fast} m/s, ${last.left} m`);
    // Braking as hard as the crew can bear, 3.6 g, takes v²/2a, and turning the ship round comes on top.
    assert.ok(last.left > last.fast ** 2 / 2 / (3.6 * 9.81), `${last.left} m with ${last.fast} m/s`);
  });
});
