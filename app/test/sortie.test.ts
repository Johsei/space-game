import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { combatKeys, soften } from "../src/combat/keys";
import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { HelmMode } from "../src/core/combat";
import { CONTROLS, DEFAULT_SETUP, rulesOf, withControl } from "../src/flight/setup";
import { SortieAttack, SortiePhase, SortiePointing, SortiePort, SortieStart, SortieWarning } from "../src/core/sortie";
import { SortieSession } from "../src/flight/sortie";
import { alarm, dockHint, duration, metres, pace } from "../src/flight/words";

before(() => initCore(new URL("../public/sim_ffi.wasm", import.meta.url)));

/** Lets time pass in uneven pictures, as a phone would. */
function wait(s: SortieSession, seconds: number, until: () => boolean = () => false) {
  for (let t = 0, i = 0; t < seconds && !until(); i++) {
    const dt = i % 3 ? 0.016 : 0.019;
    s.advance(dt);
    t += dt;
  }
}

describe("one flight", () => {
  it("undocks, and the autopilot docks at the depot", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    assert.ok(s.docked && !s.running);
    s.undock();
    assert.ok(s.running);
    s.order({ autopilot: true });
    wait(s, 600, () => !s.running);
    assert.equal(s.now.phase, SortiePhase.Docked);
    assert.equal(s.now.goal, SortiePort.Hochwacht);
    assert.equal(s.orders.autopilot, false);
    assert.ok(s.now.bumpMPerS < 0.7 && s.view.fuel === 1);
  });

  it("does the same whatever the frame rate", () => {
    const fly = (dt: number) => {
      const s = new SortieSession(3, SortieStart.Approach);
      s.setInput("keys", combatKeys(new Set(["KeyT", "ArrowLeft"]), true));
      while (Math.round(s.now.timeS * 60) < 240) s.advance(dt);
      return s.now;
    };
    assert.deepEqual(fly(1 / 60), fly(1 / 120));
  });

  it("the picture moves between two steps", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    s.setInput("keys", { ...IDLE, throttle: 1 });
    wait(s, 1);
    s.advance(1 / 60);
    const a = s.advance(0).position;
    const b = s.advance(1 / 240).position;
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 0.05);
  });

  it("touching the controls takes over, thrust ends time-lapse and docking computer", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    s.order({ autopilot: true });
    s.setInput("touch", { ...IDLE, decoy: true });
    assert.equal(s.orders.autopilot, true);
    s.setInput("touch", { ...IDLE, yaw: 0.5 });
    assert.equal(s.orders.autopilot, false);
    s.order({ berth: true });
    s.setInput("touch", { ...IDLE, forward: 1 });
    assert.equal(s.orders.berth, true);
    s.warp = 10;
    s.setInput("touch", { ...IDLE, throttle: 0.3 });
    assert.ok(!s.orders.berth && s.warp === 1);
  });

  it("time runs faster only far from the stations", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    s.setWarp(100);
    s.advance(0.02);
    assert.equal(s.warp, 1);
    // Away from the Earth; straight ahead is the station.
    s.order({ pointing: SortiePointing.Out });
    wait(s, 15);
    s.setInput("keys", { ...IDLE, boost: true });
    wait(s, 90, () => s.now.canWarp);
    s.setInput("keys", IDLE);
    assert.ok(s.now.canWarp);
    const t = s.now.timeS;
    s.setWarp(1000);
    for (let i = 0; i < 20; i++) s.advance(0.05);
    assert.ok(Math.abs(s.now.timeS - t - 1000) < 60, String(s.now.timeS - t));
    s.call(SortieAttack.Missiles);
    assert.ok(s.warp === 1 && s.armed);
  });

  it("weapons work only when unlocked; marked drones get the missiles", () => {
    const s = new SortieSession(5, SortieStart.Raid);
    assert.ok(s.armed);
    wait(s, 60, () => s.now.targets.length > 0 || !s.running);
    s.armed = false;
    s.setInput("keys", { ...IDLE, fire: true });
    s.setInput("keys", IDLE);
    assert.equal(s.view.tubesLeft, s.place.tubes);
    if (!s.running) return;
    s.armed = true;
    s.mark(s.now.targets[0]);
    s.fire();
    assert.equal(s.view.tubesLeft, s.place.tubes - 1);
    assert.equal(s.marked.size, 0);
    assert.equal(s.view.own.length, 1);
  });
});

describe("flight words", () => {
  it("the loudest danger comes first", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    const orbit = s.orbit(1);
    assert.equal(alarm(s.now, orbit), undefined);
    assert.match(alarm({ ...s.now, heat: 0.7, warning: SortieWarning.Collision }, orbit)!.text, /KOLLISION/);
    assert.match(alarm({ ...s.now, heat: 0.7 }, orbit)!.text, /verglüht/);
    assert.match(alarm(s.now, { ...orbit, burns: true, toLowS: 1200 })!.text, /in 20 min/);
    assert.match(dockHint(s.now), /Andockhilfe/);
    assert.equal(s.orders.pointing, SortiePointing.Free);
  });

  it("formats in German", () => {
    assert.equal(metres(2892.4), "2,9 km");
    assert.equal(metres(400_120), "400 km");
    assert.equal(metres(3.14), "3,1 m");
    assert.equal(pace(0.351), "0,35 m/s");
    assert.equal(pace(-0.001), "0,00 m/s");
    assert.equal(pace(7668), "7,67 km/s");
    assert.equal(duration(5550), "in 93 min");
    assert.equal(duration(7500), "in 2 h 05 min");
  });

  it("sticks have a dead zone and reach full deflection", () => {
    assert.equal(soften(0.1), 0);
    assert.equal(soften(-1), -1);
  });
});

describe("ways to give thrust", () => {
  it("each choice has its mode in the core, and old settings still load", () => {
    const modes = CONTROLS.map(([control]) => rulesOf({ ...DEFAULT_SETUP, control }).mode);
    assert.deepEqual(modes, [HelmMode.Direct, HelmMode.Follow, HelmMode.Cruise, HelmMode.Assist]);
    assert.equal(withControl({ ...DEFAULT_SETUP, control: "lever" as never }).control, "free");
    assert.equal(withControl({ ...DEFAULT_SETUP, control: "assist" }).control, "assist");
  });

  it("the cruise control holds the speed of the lever and stops when it is off", () => {
    const s = new SortieSession(1, SortieStart.Raid);
    s.rules = rulesOf({ ...DEFAULT_SETUP, control: "cruise" });
    // Half the way is a quarter of 400 m/s.
    s.setInput("touch", { ...IDLE, throttle: 0.5 });
    for (let i = 0; i < 480; i++) s.advance(1 / 60);
    assert.ok(Math.abs(s.view.speedMPerS - 100) < 1, String(s.view.speedMPerS));
    s.setInput("touch", IDLE);
    for (let i = 0; i < 480; i++) s.advance(1 / 60);
    assert.ok(s.view.speedMPerS < 1, String(s.view.speedMPerS));
  });
});
