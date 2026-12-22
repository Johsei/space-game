import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { initCore } from "../src/core";
import { FlightAdvice, flightInstruments, FlightPointing, FlightStation, FlightStatus } from "../src/core/pilot";
import { hint, metres, pace } from "../src/flight/hints";
import { keyInput, padActions, padInput, soften } from "../src/flight/keys";
import { combine, FlightSession, NO_INPUT } from "../src/flight/session";

before(() => initCore(new URL("../public/sim_ffi.wasm", import.meta.url)));

/** Lets time pass in uneven pictures, as a phone would. */
function wait(s: FlightSession, seconds: number, until: () => boolean = () => false) {
  for (let t = 0, i = 0; t < seconds && !until(); i++) {
    const dt = i % 3 ? 0.016 : 0.019;
    s.advance(dt);
    t += dt;
  }
}

describe("flight session", () => {
  it("the autopilot flies there and back and reports the crossing", () => {
    const s = new FlightSession();
    assert.equal(s.state.status, FlightStatus.Docked);
    s.setAutopilot(true); // undocks by itself
    assert.equal(s.state.status, FlightStatus.Free);
    wait(s, 600, () => s.state.status !== FlightStatus.Free);
    assert.equal(s.state.status, FlightStatus.Docked);
    assert.equal(s.state.target, FlightStation.Hochwacht);
    assert.ok(s.leg!.autopilot && s.leg!.touch < 0.6 && s.leg!.seconds > 100);
    assert.equal(s.leg!.from, FlightStation.Hochwacht);
    assert.equal(s.autopilot, false);
    s.setAutopilot(true);
    assert.equal(s.leg, undefined);
    wait(s, 600, () => s.state.status !== FlightStatus.Free);
    assert.equal(s.leg!.from, FlightStation.Depot);
  });

  it("does the same whatever the frame rate", () => {
    const fly = (dt: number) => {
      const s = new FlightSession();
      s.undock();
      s.setInput("keys", { ...NO_INPUT, forward: -1, yaw: 0.3 });
      for (let i = 0; i < Math.round(8 / dt); i++) s.advance(dt);
      while (s.state.steps < 480) s.advance(1 / 60);
      return s.state;
    };
    const a = fly(1 / 64);
    assert.equal(a.steps, 480);
    assert.deepEqual(fly(1 / 32), a);
  });

  it("the picture moves between two steps", () => {
    const s = new FlightSession();
    s.undock();
    s.setAssist(false);
    s.advance(1 / 60 + 1e-6);
    const x0 = s.advance(0).position.x;
    const x1 = s.advance(1 / 120).position.x;
    // Half a step at the 0.25 m/s of the springs, away from Hochwacht towards -x.
    assert.ok(Math.abs(x1 - x0 + 0.25 / 120) < 1e-5, String(x1 - x0));
  });

  it("whoever touches the controls flies", () => {
    const s = new FlightSession();
    s.setAutopilot(true);
    s.setInput("touch", { ...NO_INPUT, right: 0.5 });
    assert.equal(s.autopilot, false);
    s.setPointing(FlightPointing.Dock);
    s.setInput("touch", { ...NO_INPUT, right: 0.5 }); // sliding keeps the direction
    assert.equal(s.pointing, FlightPointing.Dock);
    s.setInput("touch", { ...NO_INPUT, yaw: 0.5 });
    assert.equal(s.pointing, FlightPointing.Free);
  });

  it("turning right turns the nose right", () => {
    const s = new FlightSession();
    s.undock(); // nose along +x, up +y: right is +z
    s.setInput("keys", keyInput(new Set(["ArrowRight"])));
    wait(s, 2);
    const q = s.state.attitude;
    assert.ok(2 * (q.x * q.z - q.w * q.y) > 0.1); // z component of the turned x axis
  });
});

describe("flight input", () => {
  it("adds up sources and limits each axis", () => {
    const both = combine([keyInput(new Set(["KeyW", "ShiftLeft"])), { ...NO_INPUT, forward: 0.8, up: -0.4 }]);
    assert.deepEqual(both, { ...NO_INPUT, forward: 1, up: -0.4, main: true });
    assert.equal(keyInput(new Set(["KeyA", "KeyD"])).right, 0);
  });

  it("sticks have a dead zone and reach full deflection", () => {
    assert.equal(soften(0.1), 0);
    assert.equal(soften(-1), -1);
    assert.ok(soften(0.5) > 0 && soften(0.5) < 0.5);
  });

  it("gamepad: right trigger forward, a held button acts once", () => {
    const buttons = Array.from({ length: 16 }, (_, i) => ({ pressed: i === 2, value: i === 7 ? 1 : 0 }));
    const pad = { axes: [0, -1, 0.05, 0], buttons };
    assert.deepEqual({ ...padInput(pad), pitch: 0 }, { ...NO_INPUT, forward: 1, up: 1 });
    const first = padActions(pad, new Set());
    assert.deepEqual(first.actions, ["target"]);
    assert.deepEqual(padActions(pad, first.held).actions, []);
  });
});

describe("flight hints", () => {
  it("name the next control for every phase", () => {
    const s = new FlightSession();
    const now = () => hint(flightInstruments(s.state), s.pointing, s.assist, s.state.target);
    assert.equal(now().light, "undock");
    s.undock();
    wait(s, 0.1);
    assert.equal(flightInstruments(s.state).advice, FlightAdvice.BackOut);
    assert.equal(now().light, "back");
    const base = flightInstruments(s.state);
    const at = (advice: FlightAdvice, p: FlightPointing) => hint({ ...base, advice }, p, true, FlightStation.Depot).light;
    assert.equal(at(FlightAdvice.Burn, FlightPointing.Free), "target");
    assert.equal(at(FlightAdvice.Burn, FlightPointing.Target), "engine");
    assert.equal(at(FlightAdvice.Brake, FlightPointing.Target), "brake");
    assert.equal(at(FlightAdvice.Brake, FlightPointing.Brake), "engine");
    assert.equal(at(FlightAdvice.Dock, FlightPointing.Brake), "dock");
  });

  it("formats in German", () => {
    assert.equal(metres(2892.4), "2,9 km");
    assert.equal(metres(151.6), "152 m");
    assert.equal(metres(3.14), "3,1 m");
    assert.equal(pace(0.351), "0,35 m/s");
    assert.equal(pace(-0.001), "0,00 m/s");
  });
});
