// The trial fight in the app: input, words, marks. The fight itself is tested in the core.
import { deepEqual, equal, ok } from "node:assert/strict";
import { before, test } from "node:test";

import { markFor } from "../src/combat/hud";
import { combatKeys, combatPad, leverKeys } from "../src/combat/keys";
import { combineInputs, IDLE, isIdle, thrustThumb } from "../src/combat/session";
import { LastWords, weapon } from "../src/combat/fate";
import { headline } from "../src/combat/words";
import { initCore } from "../src/core";
import { CombatHappening } from "../src/core/combat";
import { pitOf } from "../src/probe3d/pit";
import { Skin } from "../src/probe3d/skin";
import { SortieStart } from "../src/core/sortie";
import { SortieSession } from "../src/flight/sortie";
import { Fingers } from "../src/flight/fingers";
import { DEFAULT_SETUP, MENU, rulesOf } from "../src/flight/setup";
import { CORE } from "./core-file";

before(() => initCore(CORE));

test("the left thumb thrusts, brakes and dodges", () => {
  equal(thrustThumb(0.1, 0.9).boost, true);
  equal(thrustThumb(0.1, 0.9).right, 0, "a slightly crooked thumb does not dodge");
  equal(thrustThumb(0, -0.9).brake, true);
  const left = thrustThumb(-0.8, 0);
  ok(left.right === -0.8 && !left.boost && !left.brake);
});

test("several sources add up, each stick at most 1", () => {
  const sum = combineInputs([{ ...IDLE, yaw: 0.8 }, { ...IDLE, yaw: 0.7, boost: true }]);
  equal(sum.yaw, 1);
  equal(sum.boost, true);
  ok(isIdle(IDLE) && !isIdle(sum));
});

test("keys and gamepad", () => {
  const k = combatKeys(new Set(["KeyW", "ArrowUp", "KeyA", "Space", "KeyQ"]));
  ok(k.boost && k.pitch === 1 && k.right === -1 && k.decoy && !k.drift);
  const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
  buttons[7] = { value: 1 };
  const p = combatPad({ axes: [0, 0, 1, -1], buttons } as unknown as Parameters<typeof combatPad>[0]);
  ok(p.boost && p.yaw === 1 && p.pitch === 1 && !p.decoy);
});

test("marks outside the picture become arrows that point the right way", () => {
  const inside = markFor(0, 0, false, 400, 800);
  ok(inside.inside && inside.x === 200 && inside.y === 400);
  const right = markFor(3, 0, false, 400, 800);
  ok(!right.inside && right.x > 300 && Math.abs(right.angle) < 1e-9);
  // Behind the camera the projection is mirrored: something on the right shows up on the left.
  const behind = markFor(-0.5, 0, true, 400, 800);
  ok(!behind.inside && behind.x > 300);
});

test("the most important happening makes the headline", () => {
  const at = { at: { x: 0, y: 0, z: 0 }, to: 1, by: 2 };
  const events = [{ what: CombatHappening.Dodged, ...at }, { what: CombatHappening.MissileHit, ...at }];
  ok(headline(events, 1)?.bad);
  equal(headline(events, 1)?.text, "Treffer!");
  // The same for the one who fired; somebody else's fight is no news.
  equal(headline(events, 2)?.text, "Getroffen!");
  equal(headline(events, 2)?.bad, false);
  equal(headline(events, 3), undefined);
  equal(headline([{ what: CombatHappening.Struck, ...at }], 1), undefined);
});

test("what cost the ship", () => {
  const e = (what: CombatHappening, to: number, by: number) => ({ what, to, by, at: { x: 0, y: 0, z: 0 } });
  const w = new LastWords();
  const far = (id: number) => (id === 7 ? 3210 : undefined);
  w.hear([e(CombatHappening.RoundHit, 1, 5), e(CombatHappening.MissileHit, 1, 7), e(CombatHappening.MissileHit, 2, 1)], 1, far);
  equal(w.fate, undefined);
  w.hear([e(CombatHappening.ShipDown, 2, 1)], 1, far);
  equal(w.fate, undefined, "somebody else's loss");
  w.hear([e(CombatHappening.ShipDown, 1, 7)], 1, far);
  deepEqual(w.fate, { what: CombatHappening.MissileHit, by: 7, distanceM: 3210 });
  equal(weapon(w.fate, (m) => `${m} m`), "Lenkwaffe aus 3210 m");
  w.clear();
  equal(weapon(w.fate, String), "");
  w.hear([e(CombatHappening.ShipDown, 1, 0)], 1, far);
  equal(weapon(w.fate, String), "", "nothing left over from the ship before");
  w.hear([e(CombatHappening.RoundHit, 1, 7), e(CombatHappening.ReactorHit, 1, 7), e(CombatHappening.ShipDown, 1, 7)], 1, far);
  equal(weapon(w.fate, String), "Treffer im Reaktor aus 3210");
});

test("a hit is shown on the plate that one sees", () => {
  // A plate at x = 2 that looks along x, and one behind it that looks the same way
  const at = [2, -5, -5, 2, 5, -5, 2, 5, 5, 2, -5, 5, 1, -5, -5, 1, 5, -5, 1, 5, 5, 1, -5, 5];
  const skin = new Skin(at, [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  // The core says it was at x = 3.
  const met = skin.meet([3, 1, 1], [-1, 0, 0], 10);
  deepEqual(met?.at.map((x) => Math.round(x * 1e6) / 1e6), [2, 1, 1]);
  deepEqual(met?.out, [1, 0, 0]);
  // Past it, and from behind: nothing there.
  equal(skin.meet([3, 7, 1], [-1, 0, 0], 10), undefined);
  equal(skin.meet([0, 1, 1], [1, 0, 0], 10), undefined);
});

test("what one sees in a hole lies behind the plates, and a thin one is open to the other side", () => {
  // A box 10 m wide and `thick` m deep, its front at x = 0
  const box = (thick: number) => new Skin(
    [0, -5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, -thick, -5, -5, -thick, 5, -5, -thick, 5, 5, -thick, -5, 5],
    [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6],
  );
  equal(pitOf(box(0.3), [0, 0, 0], [1, 0, 0], 1, 1), undefined);
  for (const [thick, deepest] of [[1, 1], [8, 2.6]]) {
    const pit = pitOf(box(thick), [0, 0, 0], [1, 0, 0], 2, 1)!;
    ok(pit.index.length % 3 === 0 && pit.index.every((i) => i < pit.what.length));
    for (let i = 0; i < pit.at.length; i += 3) ok(pit.at[i] < 0 && pit.at[i] > -deepest, `${pit.at[i]} m in ${thick} m`);
  }
});

test("a tap on the decoy between two pictures counts, once", () => {
  const s = new SortieSession(3, SortieStart.Raid);
  s.advance(0.05);
  s.setInput("touch", { ...IDLE, decoy: true });
  s.setInput("touch", IDLE);
  s.advance(0.05);
  s.advance(0.05);
  equal(s.view.decoysLeft, s.scene.decoys - 1);
});

test("with the lever keys and triggers move the engine", () => {
  const held = new Set(["KeyW", "ShiftLeft", "KeyQ", "KeyT", "KeyX"]);
  const k = combatKeys(held, true);
  ok(k.boost && !k.drift && k.roll === -1 && k.forward === 1 && k.stop);
  equal(leverKeys(held), 1);
  const buttons = Array.from({ length: 17 }, () => ({ value: 0 }));
  buttons[7] = { value: 0.5 };
  const p = combatPad({ axes: [0, 0, 0, 0], buttons } as unknown as Parameters<typeof combatPad>[0], true);
  ok(p.throttle === 0.5 && !p.boost);
});

test("the lever keeps its thrust and the ship its speed", () => {
  const s = new SortieSession(3, SortieStart.Approach);
  s.rules = rulesOf(DEFAULT_SETUP);
  s.advance(0.05);
  equal(Math.round(s.view.speedMPerS), 0);
  s.setInput("touch", { ...IDLE, throttle: 0.5 });
  for (let i = 0; i < 40; i++) s.advance(0.05);
  // Half of 50 m/s² for two seconds, within a step
  ok(Math.abs(s.view.speedMPerS - 50) < 1, String(s.view.speedMPerS));
  s.setInput("touch", IDLE);
  const before = s.view.speedMPerS;
  s.advance(0.5);
  ok(Math.abs(s.view.speedMPerS - before) < 0.5);
  s.paused = true;
  const at = s.now.timeS;
  s.advance(1);
  equal(s.now.timeS, at, "the open menu stops the clock");
  s.paused = false;
  s.waiting = true;
  s.advance(1);
  equal(s.now.timeS, at, "so does a card that asks");
});

test("every default is a choice in the menu", () => {
  for (const c of MENU.flatMap((m) => m.choices)) {
    // Without a choice everybody gets a figure by their key.
    if (c.key !== "figure") ok(c.options.some(([v]) => v === DEFAULT_SETUP[c.key]), c.key);
  }
});

/** A page that counts what it is asked to listen to, and controls with fingers on them. */
function glass() {
  const page = new EventTarget();
  const fingers = new Fingers();
  let hidden = false;
  fingers.watch(page, () => hidden);
  const control = () => {
    const el = { contains: (x: unknown) => x === el };
    return el;
  };
  const say = (type: string, more: object = {}) => page.dispatchEvent(Object.assign(new Event(type), more));
  const touch = (pointerId: number, isPrimary = false) => ({ pointerId, pointerType: "touch", isPrimary });
  return { fingers, control, say, touch, hide: () => { hidden = true; say("visibilitychange"); } };
}

test("a stick comes free however the touch ends", () => {
  const ends: [string, (g: ReturnType<typeof glass>, other: object) => void][] = [
    ["the finger goes up elsewhere", (g) => g.say("pointerup", { pointerId: 1 })],
    ["the system takes the touch", (g) => g.say("pointercancel", { pointerId: 1 })],
    ["only the list of touches tells", (g, other) => g.say("touchend", { touches: [{ target: other }] })],
    ["the page loses the focus", (g) => g.say("blur")],
    ["the page is hidden", (g) => g.hide()],
    ["the next first finger", (g) => g.fingers.take(g.touch(9, true), g.control(), () => {})],
  ];
  for (const [how, end] of ends) {
    const g = glass();
    const [stick, lever] = [g.control(), g.control()];
    let gone = 0;
    g.fingers.take(g.touch(1, true), stick, () => gone++);
    g.fingers.take(g.touch(2), lever, () => {});
    g.say("touchstart", { touches: [{ target: stick }, { target: lever }] });
    equal(gone, 0, how);
    end(g, lever);
    g.say("pointerup", { pointerId: 1 });
    equal(gone, 1, `${how}: exactly once`);
    ok(!g.fingers.holds(1, stick));
  }
});

test("a new finger on the same stick wins, on another one it changes nothing", () => {
  const g = glass();
  const [stick, lever] = [g.control(), g.control()];
  let gone = 0;
  g.fingers.take(g.touch(1, true), stick, () => gone++);
  g.fingers.take(g.touch(2), lever, () => {});
  equal(gone, 0);
  ok(g.fingers.holds(1, stick));
  g.fingers.take(g.touch(3), stick, () => {});
  equal(gone, 1);
  ok(g.fingers.holds(3, stick) && g.fingers.holds(2, lever));
  g.say("touchend", { touches: [{ target: stick }] });
  ok(g.fingers.holds(3, stick) && !g.fingers.holds(2, lever));
});
