// What the player's character hears (E-072): the list, not the sounds.
import { deepEqual, equal, ok } from "node:assert/strict";
import { before, test } from "node:test";

import { cuesOf, type Ears, earsOf, Hearing, type Heard, waysOf } from "../src/combat/hearing";
import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { CombatHappening, CrewGear } from "../src/core/combat";
import { ShipModel, SortieStart, SortieStation } from "../src/core/sortie";
import { SortieSession } from "../src/flight/sortie";
import { CORE } from "./core-file";

before(() => initCore(CORE));

const [ME, FOE, OTHER] = [1, 2, 3];
const HOME: Ears = { ship: ME, home: true, park: false, air: 1, sealed: false };
const ON_FOE: Ears = { ship: FOE, home: false, park: false, air: 1, sealed: true };
const STATION: Ears = { home: false, station: SortieStation.Carillon, park: false, air: 1, sealed: false };
const SUIT: Ears = { home: false, park: false, ride: "suit", air: 0, sealed: true };
const ALL = Object.values(CombatHappening).filter((x): x is CombatHappening => typeof x === "number");

/** Of all cues only those that are not a loudspeaker. */
const real = (what: CombatHappening, to: number, by: number, ears: Ears) => cuesOf({ what, to, by }, ears, ME).filter((c) => c.through !== "radio");

test("space is silent: nothing that happens to others is heard, whoever did it", () => {
  for (const what of ALL) {
    for (const [to, by] of [[FOE, OTHER], [0, FOE], [0, 0]]) deepEqual(cuesOf({ what, to, by }, HOME, ME), [], CombatHappening[what]);
    // Own pods leave by the own hangar; everything else that we do elsewhere at most a computer tells.
    if (what !== CombatHappening.Boarding) deepEqual(real(what, FOE, ME, HOME), [], CombatHappening[what]);
    deepEqual(real(what, 0, ME, HOME).length, what === CombatHappening.Boarding ? 1 : 0);
  }
});

test("a blow against the own hull is heard on board, not in a station and not in a suit outside", () => {
  for (const what of [CombatHappening.MissileHit, CombatHappening.RoundHit, CombatHappening.Rammed, CombatHappening.ShipDown, CombatHappening.EngineOut, CombatHappening.Latched]) {
    equal(real(what, ME, FOE, HOME).length, 1, CombatHappening[what]);
    for (const ears of [STATION, SUIT, ON_FOE]) deepEqual(real(what, ME, FOE, ears), [], CombatHappening[what]);
    if (what !== CombatHappening.EngineOut) equal(real(what, FOE, OTHER, ON_FOE).length, 1, "and on board of a foe what hits that one");
  }
  equal(waysOf(STATION).radio.gain, 0, "nobody tells in a station what the own ship reports");
});

test("without air only what one touches is left, and it is dull", () => {
  const [full, thin, none] = [1, 0.3, 0].map((air) => waysOf({ ...HOME, air }));
  ok(full.air.gain > thin.air.gain && thin.air.gain > 0 && none.air.gain === 0);
  ok(full.hull.hz > thin.hull.hz && thin.hull.hz > none.hull.hz && none.hull.gain > 0.5);
  ok(waysOf({ ...HOME, sealed: true }).air.hz < full.air.hz, "a helmet muffles");
  equal(waysOf(SUIT).radio.gain, 1, "the suit has a radio");
});

/** Lets time pass and collects what is heard. */
function listen(s: SortieSession, h: Hearing, seconds: number, until: (x: Heard) => boolean = () => false) {
  const sounds: string[] = [];
  let last!: Heard;
  for (let t = 0; t < seconds; t += 0.02) {
    last = h.hear(s, s.advance(0.02).events, 0.02);
    sounds.push(...last.cues.map((c) => c.sound));
    if (until(last)) break;
  }
  return { sounds, last };
}

test("in flight: ventilation, engine, thrusters; the clamps let go", () => {
  const s = new SortieSession(1, SortieStart.Docked);
  const h = new Hearing();
  const { last: docked, sounds } = listen(s, h, 1);
  ok(docked.hum.fans > 0 && docked.hum.engine === 0 && docked.hum.station === 0);
  deepEqual(sounds, [], "nothing begins with a bang");
  s.undock();
  ok(listen(s, h, 3).sounds.includes("release"));
  const f = new SortieSession(1, SortieStart.Approach);
  const g = new Hearing();
  listen(f, g, 1);
  f.setInput("test", { ...IDLE, throttle: 1 });
  ok(listen(f, g, 4).last.hum.engine > 1);
  f.setInput("test", { ...IDLE, yaw: 1 });
  ok(listen(f, g, 2, (x) => x.hum.jets > 0.1).last.hum.jets > 0.1);
  f.paused = true;
  const { hum } = listen(f, g, 0.1).last;
  ok(Object.values(hum).every((x) => x === 0), "it stands still, and so does the sound");
});

test("on foot: steps, and the air of the ship one is in", () => {
  const s = new SortieSession(1, SortieStart.Docked, ShipModel.Heron);
  const h = new Hearing();
  s.stay();
  listen(s, h, 2);
  s.walk.ahead = 1;
  s.walk.facingRad = Math.PI;
  const { sounds } = listen(s, h, 4);
  ok(sounds.some((x) => x === "step" || x === "boot"), sounds.join());
  const ears = (over: object) => earsOf({ now: { ...s.now, ...over } });
  const fight = { ...s.view, damage: { ...s.view.damage, air: 0 }, crew: { ...s.view.crew, gear: CrewGear.Sealed } };
  deepEqual([ears({ fight }).air, ears({ fight }).sealed], [0, true]);
  const { foot } = s.now;
  const hall = { ...foot, atHome: false, places: [{ ...foot.places[0], station: SortieStation.Carillon, ship: undefined, model: undefined }] };
  deepEqual(ears({ fight, foot: hall }), STATION, "a hole in the own ship does not take the air from the station");
});

test("a ride in the cab: doors, a jerk, the motor, a jerk, doors", () => {
  const s = new SortieSession(1, SortieStart.Docked, ShipModel.Heron);
  const h = new Hearing();
  s.stay();
  s.advance(0.02);
  const { foot } = s.now;
  const ride = [[0, 0], [1, 0], [1, 1], [1, 3], [1, 0], [0, 0]].map(([shut, y]) => {
    const now = { ...s.now, foot: { ...foot, seated: false, riding: true, cab: { decks: [], goal: 1, shut }, velocity: { x: 0, y, z: 0 } } };
    const { cues, hum } = h.hear({ now, shots: [], boarders: [], paused: false, waiting: false, alone: true, warp: 1 } as unknown as SortieSession, [], 0.02);
    return [cues.map((c) => c.sound).join(), hum.motor > 0.8 ? "fast" : ""].filter(Boolean).join();
  });
  deepEqual(ride.map((x) => x.split(",").filter((y) => ["door", "lift", "fast"].includes(y)).join()), ["", "door", "lift", "fast", "lift", "door"]);
});
