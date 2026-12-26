// The stealth practice in the app: gauge, advice and session. Who sees what is tested in the core.
import { equal, ok } from "node:assert/strict";
import { before, test } from "node:test";

import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { type Hunt, type Hunter, HunterMood, HuntLevel, ShipModel } from "../src/core/sortie";
import { FlightChart } from "../src/flight/chart";
import { DEFAULT_SETUP, rulesOf } from "../src/flight/setup";
import { SortieSession } from "../src/flight/sortie";
import { advise, foremost, gauge, report } from "../src/flight/stealth";
import { CORE } from "./core-file";

before(() => initCore(CORE));

const hunter = (id: number, distanceM: number, sightM: number, mood = HunterMood.Calm): Hunter =>
  ({ id, distanceM, sightM, mood, notice: 0, sees: distanceM < sightM, guess: undefined });
const hunt = (...hunters: Hunter[]): Hunt =>
  ({ level: HuntLevel.Calm, hunters, found: 0, doneS: undefined, wayM: 20_000, harbourM: 2500, limitMPerS: 100, brake: false });

test("a hunter stands inside the light exactly when it sees the ship", () => {
  // The one behind sees the plume from 10 km, the one ahead from 4 km only.
  const g = gauge(hunt(hunter(1, 8000, 10_000), hunter(2, 6000, 4000)));
  ok(g.hunters[0].at < g.light && g.hunters[1].at > g.light);
  equal(foremost(hunt(hunter(1, 3000, 4000), hunter(2, 9000, 4000, HunterMood.Hunting)))?.id, 2, "whoever attacks counts first");
  equal(gauge(hunt()).hunters.length, 0);
});

test("from the start to the first look of a hunter the words fit", () => {
  const s = SortieSession.sneak(3, ShipModel.Kestrel, HuntLevel.Calm);
  s.rules = rulesOf(DEFAULT_SETUP);
  s.advance(0.05);
  const says = () => advise(s, s.hunt!, DEFAULT_SETUP).title;
  equal(s.hunt!.hunters.length, 2);
  equal(says(), "Losfliegen");
  s.setInput("touch", { ...IDLE, throttle: 0.1 });
  for (let i = 0; i < 160; i++) s.advance(0.05);
  ok(s.view.speedMPerS > 35, String(s.view.speedMPerS));
  for (let i = 0; i < 600 && s.view.speedMPerS < 200; i++) s.advance(0.05);
  s.setInput("touch", IDLE);
  s.advance(0.05);
  equal(says(), "Du treibst im Dunkeln");
  // Full light in the back of everybody
  s.setInput("touch", { ...IDLE, throttle: 1 });
  for (let i = 0; i < 1200 && s.hunt!.found === 0; i++) s.advance(0.05);
  equal(s.hunt!.found, 1);
  equal(says(), "Entdeckt!");
  const { reaches } = new FlightChart(s, "day").now().near;
  equal(reaches!.length, 1 + s.hunt!.hunters.length + s.hunt!.hunters.filter((h) => h.guess && !h.sees).length);
});

test("the end tells whether anybody noticed", () => {
  equal(report({ ...hunt(), doneS: 125 }).title, "Ungesehen im Hafen");
  ok(report({ ...hunt(), doneS: 125 }).text.includes("2:05"));
  ok(report({ ...hunt(), doneS: 125, found: 2 }).text.includes("2-mal"));
});
