import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { combatKeys, soften } from "../src/combat/keys";
import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { gearLine, sketch, stimLine } from "../src/combat/damage";
import { CrewGear, HelmMode } from "../src/core/combat";
import { CONTROLS, DEFAULT_SETUP, rulesOf, withControl } from "../src/flight/setup";
import { RoomSkill } from "../src/core/room";
import { factsOf, LessonStep, PersonRole, replayTrial, SortieAttack, SortieClearance, SortieMark, SortiePhase, SortiePointing, shipFacts, ShipModel, SortieStart, SortieStation, SortieWarning, trialScene, VesselKind } from "../src/core/sortie";
import { hailed, markOf, stationKey } from "../src/flight/contacts";
import { surroundings } from "../src/flight/flight";
import { SortieSession } from "../src/flight/sortie";
import { boardingNews } from "../src/flight/walk";
import { waveLine, waveNews } from "../src/online/words";
import { coach, LESSONS } from "../src/flight/lesson";
import { alarm, clearance, dockHint, duration, metres, pace, shipFactsLine, stopwatch, VESSEL_KIND } from "../src/flight/words";
import { CORE } from "./core-file";

before(() => initCore(CORE));

/** Lets time pass in uneven pictures, as a phone would. */
function wait(s: SortieSession, seconds: number, until: () => boolean = () => false) {
  for (let t = 0, i = 0; t < seconds && !until(); i++) {
    const dt = i % 3 ? 0.016 : 0.019;
    s.advance(dt);
    t += dt;
  }
}

describe("one flight", () => {
  it("undocks, and the autopilot docks at Highwatch", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    assert.ok(s.docked && !s.running);
    s.undock();
    assert.ok(s.running);
    s.order({ autopilot: true });
    wait(s, 600, () => !s.running);
    assert.equal(s.now.phase, SortiePhase.Docked);
    assert.equal(s.now.dockedAt, SortieStation.Highwatch);
    assert.equal(s.now.goal, SortieStation.Longshore, "the next one");
    assert.equal(s.orders.autopilot, false);
    assert.ok(s.now.bumpMPerS < 0.7 && s.view.fuel === 1);
  });

  it("lets go of the nose for good once the player steers", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    const idle = IDLE;
    s.order({ pointing: SortiePointing.Ahead });
    s.setInput("touch", { ...idle, throttle: 1 });
    assert.equal(s.orders.pointing, SortiePointing.Ahead, "the lever does not turn");
    s.setInput("touch", { ...idle, throttle: 1, yaw: 0.6 });
    s.setInput("touch", { ...idle, throttle: 1 });
    assert.equal(s.orders.pointing, SortiePointing.Free);
  });

  it("lets the player get up in the berth, walk and take the helm again", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    assert.ok(!s.manned && !s.mayWalk);
    s.stay();
    wait(s, 0.1);
    assert.ok(s.manned && s.onFoot && s.docked);
    const from = s.now.foot.at;
    s.walk.ahead = 1;
    wait(s, 0.5);
    s.walk.ahead = 0;
    wait(s, 1);
    const { x, z } = s.now.foot.at;
    const gone = Math.hypot(x - from.x, z - from.z);
    assert.ok(gone > 0.1 && gone < 4.2, `${gone} m`);
    s.toHelm();
    wait(s, 0.1);
    assert.ok(!s.onFoot && s.docked);
    s.undock();
    assert.ok(s.running);
  });

  it("does the same whatever the frame rate", () => {
    // Both on the same day, or Earth and Moon stand a little farther on.
    const { now } = Date;
    const day = now();
    Date.now = () => day;
    const fly = (dt: number) => {
      const s = new SortieSession(3, SortieStart.Approach);
      s.setInput("keys", combatKeys(new Set(["KeyT", "ArrowLeft"]), true));
      while (Math.round(s.now.timeS * 60) < 240) s.advance(dt);
      return s.now;
    };
    assert.deepEqual(fly(1 / 60), fly(1 / 120));
    Date.now = now;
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

  it("stop brings the ship to rest, takes over from the computer and ends with a new touch", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    s.order({ autopilot: true });
    s.warp = 4;
    const tap = () => {
      s.setInput("touch", { ...IDLE, stop: true });
      s.setInput("touch", IDLE);
    };
    tap();
    assert.ok(s.stopping && !s.orders.autopilot && s.warp === 1);
    tap();
    assert.ok(!s.stopping, "the button switches it off again");
    // Away from the station first: it stands right before it.
    s.order({ pointing: SortiePointing.Out });
    wait(s, 10);
    s.setInput("touch", { ...IDLE, throttle: 0.5 });
    wait(s, 4);
    assert.ok(s.view.speedMPerS > 90);
    // The lever is still up, and a thumb still steers: both do not count until touched anew.
    s.setInput("touch", { ...IDLE, throttle: 0.5, yaw: 0.4 });
    s.setInput("touch", { ...IDLE, throttle: 0.5, yaw: 0.4, stop: true });
    s.setInput("touch", { ...IDLE, throttle: 0, yaw: 0.6 });
    wait(s, 40);
    assert.ok(s.stopping && s.view.speedMPerS < 0.01, String(s.view.speedMPerS));
    s.setInput("touch", { ...IDLE, yaw: 0.6, up: 1 });
    assert.ok(!s.stopping, "the other thumb takes over");
    tap();
    s.order({ autopilot: true });
    assert.ok(!s.stopping);
  });

  it("a hand on the lever takes over from stop, wherever the lever stands", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    s.order({ pointing: SortiePointing.Out });
    wait(s, 10);
    s.setInput("touch", { ...IDLE, throttle: 0.5 });
    wait(s, 4);
    assert.ok(Math.abs(s.view.lever - 0.5) < 1e-6, "the lever stands where the hand has put it");
    s.setInput("touch", IDLE);
    s.setInput("touch", { ...IDLE, stop: true });
    s.setInput("touch", IDLE);
    // The ship turns round first, then its engine brakes, and the lever tells.
    let most = 0;
    for (let i = 0; i < 100 && most === 0; i++) {
      wait(s, 0.2);
      most = s.view.lever;
    }
    assert.ok(s.stopping && most > 0.05, String(most));
    let told = 0;
    s.onChange = () => { told += 1; };
    s.takeOver();
    assert.ok(!s.stopping && told === 1);
    wait(s, 0.5);
    assert.equal(s.view.lever, 0, "the hand holds it at off");
    assert.ok(s.view.speedMPerS > 20, "and nothing brakes any more");
    s.takeOver();
    assert.equal(told, 1, "nothing to take over");
    s.order({ autopilot: true });
    s.takeOver();
    assert.ok(!s.orders.autopilot);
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
    s.call(SortieAttack.Drones);
    wait(s, 60, () => s.now.targets.length > 0 || !s.running);
    s.armed = false;
    s.setInput("keys", { ...IDLE, missile: true });
    s.setInput("keys", IDLE);
    assert.equal(s.view.tubesLeft, factsOf(s.now.model).tubes.length);
    if (!s.running) return;
    s.armed = true;
    s.mark(s.now.targets[0]);
    s.fire();
    assert.equal(s.view.tubesLeft, factsOf(s.now.model).tubes.length - 1);
    assert.equal(s.marked.size, 0);
    assert.equal(s.view.own.length, 1);
  });

  it("guns and nose go to the chosen enemy, wherever it is", () => {
    const s = new SortieSession(5, SortieStart.Raid);
    s.call(SortieAttack.Drones);
    wait(s, 60, () => s.view.drones.length > 1);
    // Not the one the guns would take by themselves
    const other = s.view.drones.find((d) => d.id !== s.view.aim!.id)!;
    s.mark(other.id);
    s.advance(0.05);
    assert.equal(s.view.aim!.id, other.id);
    s.align();
    wait(s, 6, () => !s.running);
    const [now, here] = [s.view.drones.find((d) => d.id === other.id), s.view.position];
    if (!s.running || !now) return;
    const [x, y, z] = [now.position.x - here.x, now.position.y - here.y, now.position.z - here.z];
    const { x: a, y: b, z: c, w } = s.view.attitude;
    // The ship's nose in the world: the first column of its turn
    const along = x * (1 - 2 * (b * b + c * c)) + y * 2 * (a * b + w * c) + z * 2 * (a * c - w * b);
    assert.ok(along / Math.hypot(x, y, z) > 0.97, String(along / Math.hypot(x, y, z)));
    // The missile goes there, too, and the guns keep their target.
    s.fire();
    s.advance(0.05);
    assert.equal(s.view.aim!.id, other.id);
  });
});

describe("waves of attackers", () => {
  it("drones first, then a warship with a name; the crew counts what it has held out", () => {
    const s = SortieSession.raid(2, ShipModel.Heron, RoomSkill.Easy);
    assert.equal(waveLine(s.waves!.wave, s.waves!.pauseS), "Welle 1 in 3 s");
    s.order({ autopilot: true });
    wait(s, 240, () => s.waves!.wave === 2);
    assert.equal(s.waves!.held, 1);
    assert.equal(s.now.ships.length, 1);
    assert.ok(s.nameOf(s.now.ships[0].id).length > 2 && s.nameOf(s.view.id) === "");
    assert.equal(waveNews(2, 1), "Welle 2: ein Kriegsschiff");
  });
});

describe("boarding", () => {
  it("over in the pod, through the hull, and the words that go with it", () => {
    const s = SortieSession.prey(2, ShipModel.Heron, RoomSkill.Easy);
    wait(s, 6, () => s.prey !== undefined);
    const other = s.now.ships[0].id;
    assert.equal(s.prey, other);
    s.goOver(other, true);
    s.advance(0.05);
    assert.match(boardingNews(s)!.text, /^Enterkapsel · 1,1 km/);
    assert.ok(s.now.readyS > 20);
    wait(s, 40, () => s.now.foot.ride?.burnt !== undefined);
    assert.match(boardingNews(s)!.text, /Brennt sich/);
    wait(s, 6, () => s.now.foot.ride === undefined);
    s.advance(0.05);
    const { foot } = s.now;
    assert.deepEqual([foot.places[0].ship, foot.onFoe, foot.armed], [other, true, true]);
    // The pod burns for five seconds, and three of the crew of a Heron came along.
    assert.equal(foot.people.filter((p) => !p.foe && p.role === PersonRole.Boarder).length, 3);
    assert.ok(foot.people.some((p) => p.foe));
    // A short tap between two pictures still fires.
    wait(s, 1);
    s.grip("fire", true);
    s.grip("fire", false);
    s.advance(0.05);
    assert.equal(s.now.foot.rounds, s.body.magazine - 1);
    assert.ok(s.shots.some((x) => x.mine));
    s.toHelm();
    s.advance(0.05);
    assert.equal(s.now.foot.seated, true);
  });
});

describe("battle station", () => {
  it("the crew closes its helmets on order, and a stim lets it bear more", () => {
    const s = new SortieSession(5, SortieStart.Raid);
    const line = () => gearLine(s.now.fight, s.scene);
    assert.equal(s.now.fight.crew.gear, CrewGear.Suit);
    assert.match(line(), /von selbst/);
    s.dressCrew(CrewGear.Sealed);
    wait(s, 1);
    assert.match(line(), /Helme werden geschlossen/);
    wait(s, 3);
    assert.match(line(), /Helme zu/);
    const before = s.now.fight.crew.bearsG;
    s.dose();
    wait(s, 0.1);
    assert.ok(s.now.fight.crew.bearsG > before + 1);
    assert.equal(s.now.fight.crew.doses, 1);
    assert.match(stimLine(s.now.fight, s.scene), /^Wirkt noch 75 s/);
  });

  it("the sketch shows every part once, broken ones crossed out", () => {
    const { damage } = new SortieSession(5, SortieStart.Raid).now.fight;
    for (const f of shipFacts()) {
      const { hull, spots } = sketch(f, { ...damage, guns: 0b10, engines: 0b1 });
      assert.equal(spots.length, f.guns.length + f.tubes.length + f.jets.length + f.engines.length);
      assert.deepEqual(spots.filter((x) => x.out).map((x) => x.key), ["gun1", "engine0"]);
      for (const [x, y] of [...hull, ...spots.map((p): [number, number] => [p.x, p.y])]) assert.ok(x > 0 && x < 1 && y > 0 && y < 1);
    }
  });
});

describe("three ships and three stations", () => {
  it("docked at Carillon the player goes over to another ship, and the old one stays there", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    assert.ok(s.mayBoard && s.now.model === ShipModel.Kestrel);
    assert.deepEqual(s.now.parked.map((p) => p.model).sort(), [ShipModel.Heron, ShipModel.Albatross]);
    s.board(ShipModel.Albatross);
    assert.equal(s.now.model, ShipModel.Albatross);
    assert.deepEqual(s.now.parked.map((p) => p.model).sort(), [ShipModel.Kestrel, ShipModel.Heron]);
    assert.equal(s.around.parked.length, 2);
    s.undock();
    s.board(ShipModel.Heron);
    assert.equal(s.now.model, ShipModel.Albatross, "not in flight");
    assert.ok(!s.mayBoard);
  });

  it("any class starts everywhere, except in school", () => {
    for (const model of [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross]) {
      for (const start of [SortieStart.Docked, SortieStart.Approach, SortieStart.Raid]) {
        assert.equal(new SortieSession(2, start, model).now.model, model);
      }
    }
    assert.equal(new SortieSession(2, SortieStart.School).now.model, ShipModel.Kestrel);
  });

  it("the stations are where the concept says: five and eight kilometres from Carillon", () => {
    const { stations } = new SortieSession(1, SortieStart.Docked).around;
    const far = (a: SortieStation, b: SortieStation) => Math.hypot(...(["x", "y", "z"] as const).map((k) => stations[a][k] - stations[b][k]));
    assert.ok(Math.abs(far(SortieStation.Carillon, SortieStation.Highwatch) - 5000) < 1);
    assert.ok(Math.abs(far(SortieStation.Highwatch, SortieStation.Longshore) - 3000) < 40);
  });

  it("vessels move while the player is still docked, smoothly and without ever ending up elsewhere", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    const names = s.now.traffic.map((v) => v.name);
    assert.equal(new Set(names).size, 12);
    const first = s.around;
    let moved = 0;
    for (let i = 0; i < 1200; i++) {
      const before = s.around;
      s.advance(1 / 40);
      s.around.traffic.forEach((p, k) => {
        const q = before.traffic[k];
        // The station's frame turns once in 93 minutes: nothing near it is fast.
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 4, `${names[k]} jumps`);
      });
    }
    s.around.traffic.forEach((p, k) => {
      const q = first.traffic[k];
      if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 5) moved++;
    });
    assert.ok(moved >= 3, `${moved} of 12 have moved in 30 s`);
    assert.ok(s.now.traffic.every((v) => VESSEL_KIND[v.kind] !== undefined && VesselKind[v.kind] !== undefined));
  });

  it("says what a class can do", () => {
    const words = shipFacts().map(shipFactsLine);
    assert.equal(words.length, 3);
    for (const w of words) assert.match(w, /^\d+ m lang · bis \d(,\d)? g Schub · dreht \d+° pro Sekunde · übersteht \d+ Lenkwaffen$/);
  });
});

describe("what is marked", () => {
  it("the request goes to the marked station, and that is where the ship may dock then", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    s.undock();
    assert.equal(s.now.goal, SortieStation.Highwatch);
    assert.equal(s.picked, undefined, "nothing is chosen after undocking");
    assert.equal(hailed(s), undefined, "so there is nobody to call");
    s.pick(stationKey(SortieStation.Longshore));
    assert.ok(s.seeks, "the ship's pilot would fly there, too");
    assert.equal(hailed(s), SortieStation.Longshore);
    s.ask(SortieStation.Longshore);
    wait(s, 1);
    assert.equal(s.now.goal, SortieStation.Longshore);
    assert.equal(clearance(s.now)?.tone, "wait");
    wait(s, 3);
    assert.equal(s.now.clearance, SortieClearance.Granted);
    assert.match(clearance(s.now)!.text, /Longshore: Andocken frei/);
    assert.equal(s.now.guided, false, "still 8 km away");
    assert.equal(hailed(s), undefined, "it has answered");
    s.pick(stationKey(SortieStation.Highwatch));
    assert.equal(s.now.goal, SortieStation.Longshore, "looking at another one does not give the permission away");
    s.pick(undefined);
    assert.equal(s.now.clearance, SortieClearance.Granted);
  });

  it("the nose finds stations and ships in sight, nothing else", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    s.undock();
    const v = s.now.traffic[0];
    assert.deepEqual(markOf(s, "carillon"), new SortieMark.Station({ station: SortieStation.Carillon }));
    assert.deepEqual(markOf(s, `craft:vessel-${v.name}`), new SortieMark.Vessel({ number: v.number }));
    for (const key of [undefined, "mars", "craft:missile-3", "craft:ship-9", "craft:vessel-Nobody"]) assert.equal(markOf(s, key), undefined, key);
  });
});

describe("flight words", () => {
  it("the loudest danger comes first", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    const orbit = s.orbit(1);
    assert.equal(alarm(s.now, orbit), undefined);
    assert.match(alarm({ ...s.now, heat: 0.7, warning: SortieWarning.Collision }, orbit)!.text, /KOLLISION/);
    const near = alarm({ ...s.now, warning: SortieWarning.Approach }, orbit)!;
    assert.ok(near.calm && !near.bad && /^Annäherung/.test(near.text), "flying to a station is no danger");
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

describe("the guided first flight", () => {
  it("whoever does what the words say is through, in every way to fly", () => {
    for (const [control] of CONTROLS) {
      const setup = { ...DEFAULT_SETUP, control };
      const s = new SortieSession(4, SortieStart.School);
      s.rules = rulesOf(setup);
      const words = new Set<string>();
      const seen: number[] = [];
      const told = () => {
        const c = coach(s, s.lesson!, setup, false);
        if (c) {
          words.add(c.text);
          if (seen.at(-1) !== c.n) seen.push(c.n);
        }
        return c;
      };
      told();
      s.undock();
      for (let i = 0; i < 300 * 4 && s.lesson!.step !== LessonStep.Done; i++) {
        const c = told();
        const input = { ...IDLE };
        if (c?.show === "steer") {
          const aim = s.lesson!.aim ?? s.view.drones[0]?.position;
          const from = s.lesson!.aim ? { x: 0, y: 0, z: 0 } : s.view.position;
          const q = s.view.attitude;
          const right = [2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y)];
          const up = [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)];
          const d = [aim.x - from.x, aim.y - from.y, aim.z - from.z];
          const n = Math.hypot(...d);
          const on = (v: number[]) => Math.max(-1, Math.min(1, (2 * (v[0] * d[0] + v[1] * d[1] + v[2] * d[2])) / n));
          input.yaw = on(right);
          input.pitch = on(up);
        }
        if (c?.show === "lever") input.throttle = 0.6;
        if (c?.show === "thrust") Object.assign(input, c.n === 3 ? { boost: true } : { brake: true });
        if (c?.show === "stop") input.stop = !s.stopping;
        s.setInput("touch", input);
        if (c?.show === "fire") {
          assert.ok(s.armed);
          s.fire();
        }
        if (c?.show === "ask") s.ask(s.now.goal);
        if (c?.autopilot && !s.orders.autopilot) s.order({ autopilot: true });
        wait(s, 0.25);
      }
      assert.equal(s.lesson!.step, LessonStep.Done, `${control}: ${seen}`);
      assert.deepEqual(seen, [1, 2, 3, 4, 5, 6].slice(0, LESSONS));
      assert.ok(s.docked && !s.armed && words.size >= 8);
    }
  });

  it("no other flight has a lesson", () => {
    assert.equal(new SortieSession(1, SortieStart.Raid).lesson, undefined);
  });
});

describe("the docking task of the day", () => {
  /** Pushes towards the dot, then ahead, as the hints say. */
  function dock(s: SortieSession, dt: () => number) {
    const limit = (x: number) => Math.max(-1, Math.min(1, x));
    s.order({ berth: true });
    while (s.running && s.trialTime < 290) {
      const { distanceM: d, rightM, upM } = s.now.approach;
      const forward = Math.hypot(rightM, upM) < 1 + 0.05 * d ? 1 : limit(0.004 * (d - 150));
      s.setInput("touch", { ...IDLE, right: limit(rightM * 0.03), up: limit(upM * 0.03), forward });
      s.advance(dt());
    }
  }

  it("the server gets the same time from the tape, whatever the frame rate", () => {
    for (const [day, dt] of [[20_812, () => 1 / 60], [20_813, () => 1 / 23], [20_814, () => 0.005 + Math.random() * 0.06]] as const) {
      const s = SortieSession.trial(day);
      assert.equal(s.now.goal, trialScene(day).goal);
      dock(s, dt);
      assert.ok(s.docked, `day ${day}`);
      const time = s.trialTime;
      for (let i = 0; i < 100; i++) s.advance(1 / 60);
      assert.equal(s.trialTime, time, "the clock stops at the dock");
      assert.equal(replayTrial(day, s.tape()), Math.round(time * 60));
      assert.equal(replayTrial(day + 1, s.tape()), undefined);
      assert.ok(trialScene(day).parS! < time + 60);
    }
  });

  it("nobody but the player flies", () => {
    const s = SortieSession.trial(20_812);
    s.order({ autopilot: true });
    assert.equal(s.orders.autopilot, false);
    assert.ok(!s.alone);
    const before = s.now;
    s.aimFor(before.goal === SortieStation.Longshore ? SortieStation.Highwatch : SortieStation.Longshore);
    s.call(SortieAttack.Drones);
    s.assail(RoomSkill.Easy);
    assert.equal(s.waves, undefined);
    assert.deepEqual([s.now.goal, s.now.threatened, s.now.timeS], [before.goal, false, before.timeS]);
    assert.equal(new SortieSession(1, SortieStart.Docked).tape().byteLength, 0);
  });

  it("reads like a stopwatch", () => {
    assert.deepEqual([stopwatch(0), stopwatch(103.27), stopwatch(59.996), stopwatch(61.04, 1)], ["0:00,00", "1:43,27", "1:00,00", "1:01,0"]);
  });
});

it("a pod flies smoothly between two steps, and is through at once", async () => {
  await initCore(CORE);
  const s = SortieSession.prey(7, ShipModel.Kestrel, RoomSkill.Easy);
  while (!s.prey) s.advance(1 / 60);
  s.goOver(s.prey, true);
  const seen = [];
  while (!s.now.foot.onFoe && s.now.timeS < 200) {
    const a = s.now;
    s.advance(1 / 60);
    seen.push([a, s.now] as const);
  }
  const boats = seen.filter(([a, b]) => a !== b && a.boats[0]?.id === b.boats[0]?.id && a.boats.length > 0);
  assert.ok(boats.length > 60);
  // Half a step on it is halfway, as seen from the own ship.
  const rel = (v: typeof s.now, p = v.boats[0].position) => Math.hypot(p.x, p.y, p.z);
  const [a, b] = boats[30];
  const half = rel(b, surroundings(a, b, 0.5).boats[0].position);
  assert.ok(Math.abs(half - (rel(a) + rel(b)) / 2) < 0.05, `${rel(a)} ${half} ${rel(b)}`);
  const open = boats.find(([v, w]) => v.boats[0].burnt < 1 && w.boats[0].burnt >= 1)!;
  assert.equal(surroundings(open[0], open[1], 0.1).boats[0].burnt, 1);
});
