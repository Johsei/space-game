// Where the picture stands still for a moment (docs/LEISTUNG.md): plays what can happen in a flight for the first time and
// lists every picture that has to get something ready first. New shaders are the worst, a phone compiles each of them for
// a tenth of a second and longer while the picture stands; then big uploads, new textures, long scripts. A chip that is
// only imitated compiles in no time, so a hitch does not show here by looking, only by counting.
//
//   node tools/dev/hitch.mjs [--level high] [--ways lost-Heron,map] [--check] [--all]
//
// `--all`: every picture with something new, also the small ones. `--check` ends with 1 if anything compiles shaders in
// flight (the nightly run). `WEBGL=1` as on phones without WebGPU: there shaders, scripts and nothing else are counted. Needs `npx expo export -p web` in app/.
import { launch, phone, reach, serve } from "./browser.mjs";
import { instrument, live, quick } from "./cost.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const level = option("level", "high");
const all = args.includes("--all");
/** What a picture may bring to the chip, bytes, and how long its scripts may take here, ms: a phone needs about five times as long. */
const BIG = { uploadB: 1_000_000, ms: 25 };

const until = (page, f, arg) => page.waitForFunction(f, arg, { timeout: 60_000 });
const tap = async (page, id) => {
  if (!await page.getByTestId(id).count()) await page.getByTestId("flight-menu").click();
  await page.getByTestId(id).first().click();
};
/** Shot at until the first hits have come; the end then comes in pictures. False if the first one was the last. */
const wounded = (page) => page.evaluate(() => {
  S.guns = false;
  for (let i = 0; i < 40_000 && S.running && S.view.hull > 0.75; i++) S.advance(0.05);
  return S.running;
});
/** Whoever has shot down all attackers gets new ones. */
const isLost = (page) => page.evaluate(() => {
  if (S.running && S.now.targets.length === 0 && S.now.timeS - (window.called ?? -99) > 20) {
    window.called = S.now.timeS;
    (S.call(0), S.call(1));
  }
  return S.view.hull <= 0;
});
const lost = (ship, view) => ({ ship, start: "flight-start-fight", setup: view && { view }, act: wounded, s: 240, end: isLost });

/** `go(x, z)` in the page: a step towards there on foot; true once one is there. */
const walks = (page) => page.evaluate(() => {
  window.go = (x, z) => {
    const { at, turnedRad } = S.now.foot;
    const way = Math.hypot(x - at.x, z - at.z);
    const yaw = Math.atan2(at.z - z, x - at.x) - turnedRad;
    Object.assign(S.walk, { ahead: way < 0.25 ? 0 : Math.min(1, way), aside: 0, facingRad: yaw });
    R.stroll.yaw = yaw;
    return way < 0.25;
  };
});

/** The ship, how the flight begins, what happens, and how many seconds of pictures belong to it (`end`: 4 s after that is true). */
const WAYS = {
  "lost-Kestrel": lost("Kestrel"),
  "lost-Heron": lost("Heron"),
  "lost-Albatross": lost("Albatross"),
  "lost-bridge": lost("Heron", "bridge"),
  // Over to another ship in a pod, through its hull, and its crew shoots (E-064).
  boarding: { ship: "Kestrel", query: "?start=entern", start: "flight-start-fight", act: async (page) => {
    await page.evaluate(() => {
      for (let i = 0; i < 300 && !S.prey; i++) S.advance(1 / 60);
    });
    await page.getByTestId("board-pod").click();
  }, s: 60, end: (page) => page.evaluate(() => {
    if (S.now.foot.onFoe) (window.inside ??= S.now.timeS, S.grip("fire", Math.floor(S.now.timeS * 3) % 2 === 0));
    return S.now.timeS - (window.inside ?? Infinity) > 12 || (window.inside && S.now.foot.seated);
  }) },
  fight: { ship: "Kestrel", start: "flight-start-fight", act: (page) => page.evaluate(() => (S.call(0), S.call(1))), s: 40 },
  // Shots that end at a station and at a civil vessel, seen from close by (E-078).
  struck: { ship: "Kestrel", start: "flight-start-fight", act: (page) => page.evaluate(() => {
    const scar = (x, y, mark, size) => ({ mark, at: { x, y, z: 0 }, way: { x: -1, y: 0, z: 0 }, size, ageS: 1 });
    const hull = { mark: 2, at: { x: 3, y: 2, z: 0 }, way: { x: 0, y: -1, z: 0 }, size: 1.7, ageS: 1 };
    const { number } = S.now.traffic[0];
    const worn = [{ id: 0xe0000000, version: 1, station: 0, part: 0 }, { id: 0xe0000001, version: 1, station: 0, part: 1 }, { id: 0xe0000011, version: 1, station: 1, part: 1 },
      { id: 0xf0000000, version: 1, part: 0, vessel: number }];
    const at = { 0xe0000000: [78, 520], 0xe0000001: [320, 330], 0xe0000011: [178, 0] };
    const [draw, move] = [R.worn.draw.bind(R.worn), R.moveCamera.bind(R)];
    R.worn.draw = (_, __, ...rest) => draw(worn, (id) => (at[id] ? [scar(...at[id], 2, 1.7), scar(at[id][0], at[id][1] + 4, 0, 0.14)] : [hull]), ...rest);
    let n = 0;
    R.moveCamera = (...a) => {
      move(...a);
      const known = R.worn.all.get(worn[Math.floor(n++ / 30) % worn.length].id);
      const mark = known?.scars.all[0];
      if (!mark) return;
      const { matrixWorld } = known.plated.body;
      const spot = R.dir.clone().fromArray(mark.at).applyMatrix4(matrixWorld);
      R.camera.position.copy(spot).addScaledVector(R.dir.clone().fromArray(mark.out).transformDirection(matrixWorld), 60);
      R.camera.lookAt(spot);
      R.camera.updateMatrixWorld();
    };
  }), s: 6 },
  // Attackers of every class arrive, shoot and fall apart: the waves up to the fourth, with the ship's own pilot at the helm.
  waves: { ship: "Heron", start: "flight-start-fight", act: (page) => page.evaluate(() => S.order({ autopilot: true })), s: 260, dt: 1 / 15,
    end: (page) => page.evaluate(() => S.waves.held >= 4 || !S.running) },
  // Out of the light of the Sun and back, at a hundred times the pace.
  night: { ship: "Kestrel", start: "flight-start", act: quick, s: 60, end: (page) => page.evaluate(() => {
    if (R.sun.intensity === 0) window.wasDark = true;
    return window.wasDark && R.sun.intensity > 0;
  }) },
  bridge: { ship: "Heron", start: "flight-start", act: (page) => tap(page, "flight-bridge"), s: 3 },
  up: { ship: "Kestrel", start: "flight-stay", act: async (page) => {
    if (await page.getByTestId("walk-stand").count()) await tap(page, "walk-stand");
  }, s: 3 },
  // Shots that come into the room one is in (AP-91): half a second apart, each cuts the walls anew.
  gash: { ship: "Kestrel", start: "flight-stay", act: async (page) => {
    await walks(page);
    await until(page, () => R.bridge);
    await page.evaluate(() => {
      S.getUp();
      const all = [];
      const update = R.bridge.update.bind(R.bridge);
      let n = 0;
      R.bridge.update = (...a) => {
        if (n++ % 30 === 29 && all.length < 8) {
          const i = all.length;
          all.push({ mark: i % 2, at: { x: 0, y: 0, z: 0 }, way: { x: 0, y: 0, z: 1 }, size: [0.5, 0.14, 0.9, 0.08][i % 4], ageS: 0,
            inside: { at: { x: 1.2 - 0.35 * i, y: 23.4 + 0.3 * (i % 4), z: -1.5 }, out: { x: 0, y: 0, z: -1 }, deep: 1 + 0.1 * i } });
        }
        Object.assign(a.at(-1), { worn: [{ id: S.view.id, version: all.length, part: 0 }], scars: () => all });
        update(...a);
      };
      R.stroll.yaw = 1.7;
      S.walk.facingRad = 1.7;
    });
  }, s: 6 },
  dock: { ship: "Kestrel", start: "flight-start-dock", act: () => {}, s: 30 },
  // Whoever else comes and goes at a big station, in three minutes.
  traffic: { ship: "Kestrel", start: "flight-start-dock", act: (page) => page.evaluate(() => S.setInput("tool", {
    yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: true, stop: false, boost: false, brake: false, drift: false, decoy: false, fire: false, missile: false,
  })), s: 30, dt: 0.2 },
  // By capsule into the cylinder of Tidewater, through the park, over the country and back to the lift (AP-69).
  park: { ship: "Kestrel", start: "flight-stay", act: async (page) => {
    await walks(page);
    await page.evaluate(() => {
      const pass = (s) => { for (let i = 0; i < s * 20; i++) S.advance(0.05); };
      S.toHelm();
      S.travel(3);
      pass(1);
      S.stay();
      S.getUp();
      const to = (x, z) => { for (let i = 0; i < 4000 && !go(x, z); i++) S.advance(1 / 60); };
      to(0, 0);
      for (let i = 0; i < 4; i++) (S.ride(true), pass(8));
      to(75, -150);
      S.getIn(25);
      if (!S.now.foot.trip) throw new Error(`no cabin at ${JSON.stringify(S.now.foot.at)}`);
    });
    // The jump here, and what is made ready on the way
    await live(page, 40, 1 / 12);
  }, s: 110, dt: 1 / 12, end: (page) => page.evaluate(() => {
    const { foot } = S.now;
    if (foot.trip || foot.seated) return false;
    window.goals ??= [[20, 2], [60, 30], [160, 60], [163, -190]];
    if (goals.length && go(...goals[0])) goals.shift();
    return goals.length === 0;
  }) },
  // Up in the lift of a ship and down its ladder (AP-67).
  decks: { ship: "Heron", start: "flight-stay", act: async (page) => {
    await walks(page);
    await page.evaluate(() => S.getUp());
  }, s: 60, end: (page) => page.evaluate(() => {
    const { foot } = S.now;
    window.plan ??= [() => go(-1.5, 0), () => go(0.2, -1.36), () => go(1.55, -1.36), () => S.ride(true) ?? true, () => go(0.2, -1.36), () => go(0, 0), () => S.ride(false) ?? true, () => go(-1.5, 0)];
    if (foot.seated || foot.riding) return false;
    if (plan.length && plan[0]()) plan.shift();
    return plan.length === 0;
  }) },
  // The map is made ready while one flies: when it opens nothing may be missing (AP-58).
  map: { ship: "Kestrel", start: "flight-start", act: async (page) => {
    await page.getByTestId("flight-chart-ahead").waitFor({ state: "attached" });
    await reach(page, "flight-chart-ahead");
    await until(page, () => M.crafts && M.earth.settled);
    await page.evaluate(() => void (window.linked.length = 0, window.maps = true));
    await tap(page, "flight-map");
    await page.getByTestId("flight-chart").waitFor();
    await tap(page, "flight-map-close");
    await until(page, () => !R.resting);
  }, s: 1 },
};

const { origin, close } = await serve();
const browser = await launch();
let bad = false;
const names = option("ways", Object.keys(WAYS).join()).split(",");
let tries = 0;
for (const name of names) {
  const way = WAYS[name];
  const page = await phone(browser, { width: 844, height: 390, graphics: level, setup: way.setup, onError: (t) => {
    bad = true;
    console.log("PAGE ERROR", t);
  } });
  try {
    await instrument(page);
    await page.addInitScript(() => {
      window.ledger && (window.ledger.mute = true);
      // Phones without WebGPU link their shaders one by one, and wait for each.
      window.linked = [];
      for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
        const draw = WebGL2RenderingContext.prototype[name];
        WebGL2RenderingContext.prototype[name] = function (...a) {
          // The picture has to be complete once before the game goes on.
          if (window.R?.gl?.backend?.gl !== this) draw.apply(this, a);
        };
      }
      const { linkProgram } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.linkProgram = function (p) {
        if (window.R?.gl?.backend?.gl === this) window.linked.push("program");
        else if (window.maps) window.linked.push("program of the map");
        linkProgram.call(this, p);
      };
    });
    await page.goto(`${origin}/flug${way.query ?? ""}`);
    await page.getByTestId(way.query ? way.start : "flight-start").waitFor({ timeout: 60_000 });
    await until(page, () => pictures().some((r) => r.recent?.length > 3));
    await page.getByTestId(`ship-${way.ship}`).click();
    await page.getByTestId(way.start).click();
    await until(page, () => document.querySelector("[data-testid=flight-menu]"));
    await reach(page);
    // Whatever is made ready at the beginning may take its time.
    await live(page, 240, 1 / 30);
    if (await way.act(page) === false && ++tries < 8) {
      names.push(name);
      continue;
    }
    await page.evaluate(() => void (ledger.take(), window.linked.length = 0));
    const rows = [];
    let over = Infinity;
    for (let i = 0; i < way.s * 30 && i < over; i++) {
      const [time] = await live(page, 1, way.dt ?? 1 / 30);
      const take = await page.evaluate(() => {
        const t = ledger.take();
        t.pipelines.push(...window.linked.splice(0));
        return t;
      });
      if (over === Infinity && way.end && await way.end(page)) over = i + 120;
      rows.push({ at: i / 30, ms: time.picture, split: time, pipelines: take.pipelines, uploadB: take.bufferB + take.textureB, copies: take.copies, end: over < Infinity });
    }
    if (way.end && over === Infinity) throw new Error(`it never came to that: ${await page.evaluate(() => `hull ${S.view.hull}, ${S.now.targets.length} attackers, ${S.now.timeS} s, ${S.running ? "flying" : "over"}`)}`);
    const news = rows.filter((r) => r.pipelines.length || r.uploadB > BIG.uploadB || r.ms > BIG.ms || (all && r.copies));
    const shaders = rows.reduce((n, r) => n + r.pipelines.length, 0);
    bad ||= shaders > 0;
    console.log(`${shaders ? "HITCH" : "ok   "} ${name.padEnd(15)} ${shaders} new shaders, longest scripts ${Math.max(...rows.map((r) => r.ms)).toFixed(0)} ms, most uploads ${(Math.max(...rows.map((r) => r.uploadB)) / 1e6).toFixed(2)} MB`);
    if (news.length > 12) console.log(`        ${news.length} pictures, the worst:`);
    for (const r of news.length > 12 ? [...news].sort((a, b) => b.ms - a.ms).slice(0, 12).sort((a, b) => a.at - b.at) : news) {
      console.log(`        ${r.at.toFixed(2)} s${r.end ? " (after)" : ""}: ${r.ms.toFixed(0)} ms (${Object.entries(r.split).filter(([k, v]) => k !== "picture" && v > 1).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ")}), ${(r.uploadB / 1e6).toFixed(2)} MB${r.copies ? `, ${r.copies} pictures` : ""}${r.pipelines.length ? `, shaders: ${r.pipelines.join(", ")}` : ""}`);
    }
  } catch (e) {
    bad = true;
    console.log(`FAILED ${name}: ${e.message.split("\n")[0]}`);
  } finally {
    await page.context().close();
  }
}
await browser.close();
close();
if (bad && args.includes("--check")) process.exitCode = 1;
