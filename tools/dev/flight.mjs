// Pictures of the flight without a phone. Needs a fresh `npx expo export -p web` in app/ (`DIST=x` takes app/x instead).
//
//   node tools/dev/flight.mjs [--size 390x700] [--name x] [--graphics high] [--ship heron] [--setup 'json of HelmSetup'] [--dpr 3] step step …
//
// Steps:  undock | dock | fight        start (docked, before the port, under attack)
//         stay                         out of the seat while docked (AP-41)
//         lesson                       guided first flight: goes there by link, does what it says to the end
//                                      (pictures of every part on the way)
//         sneak | sneak:Alarm          the stealth practice at this level (AP-50); picture of its card on the way
//         run:12                       12 s of flight at once, without drawing
//         pass:12                      the same docked and on foot, where the clock of the flight stands still
//         until:90                     the same up to this second of the flight, however long the steps before took
//         frames:20                    a second of flight with everything that moves, but no picture of it
//         lose                         guns off until the ship is shot down (after `fight`)
//         hold:{"right":1,"yaw":0.5}   sticks and lever, until the next hold
//         prey                         the flight in which one boards ships (E-064), before anybody has come
//         stormed                      runs on until an opponent's pod is 250 m away (after `fight`); not in every flight one comes
//         stormed:held                 … until one has taken hold of the hull
//         when:S.prey                  runs on until this holds, for two minutes at most
//         storm:21,0;25,0              to these places like `stroll`, and shoots at everybody of the other side on the way
//         touch                        two real thumbs: a stick whose end of touch the browser swallows must come
//                                      free, and "Stopp" must bring the ship to rest until a stick is touched
//         gas                          jets of the side engines must not darken what is behind them (needs --graphics high)
//         bridge                       everybody is aboard, and through the windows, and only there, one sees the
//                                      outside (start with --setup '{"view":"bridge"}')
//         slow                         without a graphics chip the best picture crawls: the app has to find out before the
//                                      first flight and choose a level one can fly with, once and for all (--graphics auto)
//         map                          a long press on the hologram opens the map: contacts, planes, zoom from the ship
//                                      out to the planets, and the flight goes on under it
//         marks                        what is written beside a contact, tapped with a real finger, the same one on the
//                                      map, and the words when it is time to brake
//         lever                        stop with a real finger: the lever moves along and glows, and a finger on it ends stop
//         chip                         the graphics chip drops the picture, as phones short of memory do: the app has
//                                      to build it again and to fly on
//         near:Morning Line 2          camera beside this civil vessel; without a name back to the ship; "picked": the chosen one
//         scars:24,3                   the own ship has this many scars, 3 s old (E-078); the same ones each time
//         struck:0,1,82,425,0,40      scars on part 1 of station 0, 82 m from its axis and 425 m high, camera 40 m before number 0;
//                                     station -1: the civil vessel 1 of the list, at x and y of its hull
//         gash:3,0,23.9,-1.5,0,0,-1,0.6   on board: shots 3 s ago that came in at 0,23.9,-1.5 of the plan, out of the room along
//                                     0,0,-1, 0.6 m wide; more of them by seven numbers each
//         bare                         only the picture, without buttons and writing
//         spot:0,14                    camera 14 m before this scar of the own ship, in the order of `scars`
//         look:{"yaw":1.2,"zoom":0.6}  camera
//         stroll:25,0;27,0             on foot (after `tap:walk-stand`): to these places x,z in the plan of core/src/inside.rs
//         eyes:180,-10                 where to look on foot: degrees to the left of the nose or port, and up
//         watch:me,3,90,0.2            on foot, the camera 3 m beside the player (degrees round them from the nose or port to
//                                      the left, and how far above their middle, m); `walker` is whoever walks about nearest,
//                                      `does1` whoever talks (PersonDoing), a number the person with this id; without anything back to the own eyes
//         ride:down | ride:up          the lift, up to its next stop
//         order:{"autopilot":true}     orders to the ship's computer (SortieOrders)
//         tap:flight-map               a button by its testID; opens the menu if it is in there
//         wait:800                     ms of real drawing
//         size:760x350                 turns or resizes the screen
//         drawn                        waits until nothing is missing in the picture any more
//         shot | shot:name             picture to target/shots/, listed at the end
//         film:name,4,10               4 s of flight in exact steps of 1/60 s, 10 pictures a second: how something moves can
//                                      only be judged from these, not from single pictures (E-065)
//         cost:name                    what a picture costs here, in numbers (docs/LEISTUNG.md); the picture is black after it
//         say:S.now.heightM            prints an expression; S = SortieSession, R = renderer
//
// Example: node tools/dev/flight.mjs fight run:5 'hold:{"up":1}' 'look:{"yaw":1}' wait:700 shot
// The container has no GPU: a picture takes half a second, so never run two of these at once.
import fs from "node:fs";
import path from "node:path";

import { draw, drawn, grab, launch, phone, reach, serve, shots } from "./browser.mjs";
import { cost, instrument, report } from "./cost.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x700").split("x").map(Number);
const name = option("name", "flight");
const setup = option("setup");
const craft = option("ship");
const graphics = option("graphics");
const dpr = Number(option("dpr", "1"));

const { origin, close } = await serve();
const browser = await launch();
let failed = false;
const page = await phone(browser, { width, height, graphics, dpr, onError: (t) => {
  failed = true;
  console.log("PAGE ERROR", t);
} });

const counted = args.some((a) => a.startsWith("cost"));
if (counted) await instrument(page);

const STARTS = { undock: "flight-start", dock: "flight-start-dock", fight: "flight-start-fight", stay: "flight-stay" };
const pictures = [];
const shoot = async (what) => {
  const file = path.join(shots, `${name}-${what}.png`);
  // The browser takes a picture only between two of the app's, and those take seconds here: flight and
  // map stand still for it. A map that is told to rest would give its picture away.
  await page.evaluate(() => {
    if (globalThis.R) cancelAnimationFrame(R.raf);
    window.held = window.pictures().filter((r) => r.setPlane);
    held = held.filter((m) => m.running);
    held.forEach((m) => cancelAnimationFrame(m.raf));
  });
  await page.screenshot({ path: file, timeout: 90_000 });
  await page.evaluate(() => {
    if (globalThis.R) R.raf = requestAnimationFrame(R.loop);
    held.forEach((m) => { m.raf = requestAnimationFrame(m.loop); });
  });
  pictures.push(file);
};
// Phones sometimes swallow the end of a touch. First of all listeners, so that nobody hears of it.
await page.addInitScript(() => {
  for (const over of ["pointerup", "pointercancel", "lostpointercapture"]) {
    window.addEventListener(over, (e) => window.swallow && e.stopImmediatePropagation(), true);
  }
});
/** Two real thumbs, as the browser reports them. */
async function touch() {
  const cdp = await page.context().newCDPSession(page);
  const at = async (id) => {
    const b = await page.getByTestId(id).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const send = async (type, points) => {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await page.waitForTimeout(150);
  };
  const now = () => page.evaluate(() => {
    const c = S.controls(false);
    return { yaw: c.yaw, right: c.right, stop: c.stop };
  });
  const expect = async (what, ok) => {
    const c = await now();
    if (!ok(c)) throw new Error(`${what}: ${JSON.stringify(c)}`);
  };
  // Everything the browser lets a finger mark. Resting on a button once marked half the screen.
  await page.keyboard.press("Control+a");
  const marked = await page.evaluate(() => getSelection().toString().trim());
  if (marked) throw new Error(`text can be marked: ${marked}`);
  // An iPhone once said the page was not high at all, and the lever was gone.
  const lever = () => page.getByTestId("helm-throttle").boundingBox();
  const { height } = await lever();
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, "height", { configurable: true, get: () => 0 });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(300);
  if ((await lever()).height !== height || height < 100) throw new Error(`the lever is ${(await lever()).height} high instead of ${height}`);
  const steer = { ...await at("combat-steer"), id: 1 };
  const thrust = { ...await at("combat-thrust"), id: 2 };
  const pushed = { ...steer, x: steer.x + 35 };
  const aside = { ...thrust, x: thrust.x - 35 };
  await send("touchStart", [steer]);
  await send("touchMove", [pushed]);
  await send("touchStart", [pushed, aside]);
  await expect("both thumbs steer", (c) => c.yaw > 0.5 && c.right < -0.5);
  // One thumb goes, the other stays; nobody hears that it went.
  await page.evaluate(() => { window.swallow = true; });
  await send("touchEnd", [pushed]);
  await expect("the stick comes free", (c) => c.yaw === 0 && c.right < -0.5);
  await send("touchEnd", []);
  await expect("the other one too", (c) => c.yaw === 0 && c.right === 0);
  await page.evaluate(() => { window.swallow = false; });
  await send("touchStart", [steer]);
  await send("touchMove", [pushed]);
  await expect("and can be used again", (c) => c.yaw > 0.5);
  const stop = { ...await at("helm-stop"), id: 2 };
  await send("touchStart", [pushed, stop]);
  await send("touchEnd", [stop]);
  await expect("stop wins over a thumb that was there before", (c) => c.stop && c.yaw === 0);
  await send("touchEnd", []);
  await page.evaluate(() => { for (let i = 0; i < 600; i++) S.advance(0.05); });
  const speed = await page.evaluate(() => S.view.speedMPerS);
  if (speed > 0.01) throw new Error(`still moving after stop: ${speed} m/s`);
  await shoot("stop");

  // A menu that is higher than its place: scrolling switches nothing, tapping does.
  const chosen = () => page.evaluate(() => ["free", "follow", "cruise", "assist"].find((m) => document.querySelector(`[data-testid=mode-${m}]`)?.ariaPressed === "true"));
  const open = async () => {
    if (!await page.getByTestId("mode-assist").count()) await page.getByTestId("flight-menu").click();
    await page.getByTestId("mode-assist").scrollIntoViewIfNeeded();
  };
  await open();
  const before = await chosen();
  const finger = { ...await at("mode-assist"), id: 3 };
  await send("touchStart", [finger]);
  for (const y of [15, 30, 60]) await send("touchMove", [{ ...finger, y: finger.y - y }]);
  await send("touchEnd", []);
  if (await chosen() !== before) throw new Error(`scrolling the menu has switched to ${await chosen()}`);
  await open();
  const tap = { ...await at("mode-assist"), id: 4 };
  await send("touchStart", [tap]);
  await send("touchEnd", []);
  if (await chosen() !== "assist") throw new Error("a tap in the menu does nothing");
  await page.getByTestId("flight-menu-close").click();
  // The assistant has a lever, too, and whoever takes it flies by hand again.
  await shoot("assist");
  const grip = { ...await at("helm-throttle"), id: 5 };
  await send("touchStart", [grip]);
  await send("touchEnd", []);
  if (await page.evaluate(() => S.controls(false).throttle) < 0.2) throw new Error("the lever does not take over from the assistant");
  await open();
  if (await chosen() !== before) throw new Error(`after the lever: ${await chosen()}`);
  await send("touchStart", [steer]);
  await send("touchMove", [pushed]);
  await expect("a new touch takes over", (c) => !c.stop && c.yaw > 0.5);
  await send("touchEnd", []);
}
/** On a phone in a room with others a picture took seconds, and nothing was done about it (24.12.2026). */
async function slow() {
  // Before the first flight the app has tried out what this device can do (AP-58): without a graphics chip not much.
  const look = () => page.evaluate(() => ({
    level: R.opt.quality, time: S.now.timeS, running: S.running, kept: Object.keys(localStorage).map((k) => localStorage.getItem(k)).find((v) => v?.includes("graphicsLimit")),
  }));
  const first = await look();
  if (first.level !== "low") throw new Error(`begins at ${first.level}, found ${first.kept}`);
  await page.waitForTimeout(12_000);
  const then = await look();
  if (then.level !== first.level) throw new Error(`the level has changed in flight, to ${then.level}`);
  if (!then.running || then.time <= first.time) throw new Error("the flight does not go on");
  console.log(`too slow: starts at ${first.level} and stays there`);
}
/** How long a touch lasts must not hang on how long a picture takes. */
const quick = () => page.evaluate(async () => {
  for (let n = 0, last = performance.now(); n < 6;) {
    const now = await new Promise((r) => requestAnimationFrame(() => r(performance.now())));
    n = now - last < 60 ? n + 1 : 0;
    last = now;
  }
});
/** The map over the flight, with real fingers. */
async function chart() {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const say = (ok, what) => {
    if (!ok) throw new Error(`map: ${what}`);
    console.log(`ok  ${what}`);
  };
  const b = await page.getByTestId("scope-zoom").boundingBox();
  const spot = [b.x + b.width / 2, b.y + b.height / 2];
  const zoom = () => page.evaluate(() => R.scopeSpot()?.zoom);
  const before = await zoom();
  await draw(page, false);
  await quick();
  await send("touchStart", [spot]);
  await send("touchEnd", []);
  await page.waitForFunction((z) => R.scopeSpot()?.zoom !== z, before, { timeout: 20_000 });
  say(!await page.getByTestId("flight-chart").count(), "a short tap on the hologram changes its scale");
  await send("touchStart", [spot]);
  await page.getByTestId("flight-chart").waitFor({ timeout: 20_000 });
  await send("touchEnd", []);
  say(true, "a long one opens the map");
  await page.getByTestId("chart-scale").filter({ hasText: "Ringe" }).waitFor({ timeout: 60_000 });
  await grab(page, "chart-scale");
  await page.waitForFunction(() => globalThis.M?.shown.length > 0 && R.resting, null, { timeout: 60_000 });
  const look = () => page.evaluate(() => ({
    km: M.eye.position.length(), focus: M.focus, shown: M.shown.map((s) => s.key), time: S.now.timeS, scale: document.querySelector("[data-testid=chart-scale]")?.textContent ?? "",
  }));
  /** Until the camera has arrived (`flight` in scene3d/renderer.ts). */
  const calm = () => page.waitForFunction(() => !M.flight, null, { timeout: 30_000 });
  await calm();
  const first = await look();
  await shoot("map");
  say(first.focus === "own" && ["carillon", "own"].every((k) => first.shown.includes(k)) && first.shown.some((k) => k.startsWith("craft:")),
    `ship, stations and contacts are there: ${first.shown.join(", ")}`);
  say(/Umlaufbahn · Ringe alle .*(m|km) · Pfeile: Weg in \d+ s/.test(first.scale), first.scale);
  // Two fingers apart, and together again
  const [x, y] = [width / 2, height / 2];
  const pinch = async (from, to) => {
    await send("touchStart", [[x - from, y], [x + from, y]]);
    for (let i = 1; i <= 6; i++) await send("touchMove", [[x - from - ((to - from) * i) / 6, y], [x + from + ((to - from) * i) / 6, y]]);
    await send("touchEnd", []);
    await page.waitForTimeout(400);
  };
  await pinch(100, 40);
  const wide = await look();
  say(wide.km > 1.5 * first.km, `two fingers zoom: ${first.km.toFixed(1)} to ${wide.km.toFixed(1)} km`);
  await pinch(40, 100);
  say((await look()).km < 0.7 * wide.km, "and back");
  await page.getByTestId("focus-own").click();
  await calm();
  // A station: what the ship knows of it, and make it the goal
  const at = await page.evaluate(() => M.shown.find((s) => s.key === "highwatch"));
  await page.touchscreen.tap(at.x, at.y);
  await page.getByTestId("chart-contact").filter({ hasText: "Highwatch" }).waitFor({ timeout: 10_000 });
  await page.getByTestId("chart-goal").click();
  await page.waitForFunction(() => S.now.goal === 1, null, { timeout: 10_000 });
  say(true, `tapped: ${(await page.getByTestId("chart-contact").innerText()).replace(/\s+/g, " ")}`);
  await shoot("map-contact");
  await page.getByTestId("chart-drop").click();
  for (const plane of ["ship", "ecliptic"]) {
    await page.getByTestId(`plane-${plane}`).click();
    await calm();
    await page.waitForTimeout(300);
    await shoot(`map-${plane}`);
  }
  // The directory: a ship on its shelf, then the Earth
  await page.getByTestId("chart-list").click();
  await page.getByTestId("focus-tidewater").waitFor();
  await page.getByTestId("shelf-ships").click();
  await page.locator("[data-testid^=focus-vessel]").first().click();
  await page.locator("[data-testid^=about-vessel]").filter({ hasText: "Weg" }).waitFor();
  await calm();
  await shoot("map-list-ship");
  await page.getByTestId("shelf-ships").click();
  await page.getByTestId("shelf-stations").click();
  await page.getByTestId("shelf-bodies").click();
  await page.getByTestId("focus-earth").click();
  await page.getByTestId("about-earth").filter({ hasText: "Durchmesser" }).waitFor();
  await calm();
  await page.waitForTimeout(1500);
  await shoot("map-earth");
  await page.getByTestId("focus-overview").click();
  await calm();
  const far = await look();
  say(far.km > 1e8 && ["sun", "earth"].every((k) => far.shown.includes(k)) && far.shown.length > 3, `out to the planets: ${far.shown.join(", ")}`);
  await shoot("map-planets");
  say(far.time > first.time + 1, "the flight goes on under the map");
  await page.getByTestId("focus-own").click();
  await page.getByTestId("directory-close").click();
  await page.getByTestId("map-helm").click();
  await page.getByTestId("helm-throttle").waitFor();
  await calm();
  await shoot("map-helm");
  await page.getByTestId("flight-map-close").click();
  await draw(page, true);
  await page.waitForFunction(() => !R.resting && !document.querySelector("[data-testid=flight-chart]"), null, { timeout: 20_000 });
  await drawn(page);
  say(await page.evaluate(() => S.running && S.warp === 1), "closed: the ship is there again");
  // The hologram on the bridge stands in the room, as part of the picture.
  await draw(page, false);
  await page.getByTestId("flight-bridge").click();
  await page.waitForFunction(() => R.bridge?.now && R.scopeSpot(), null, { timeout: 60_000 });
  await quick();
  const holo = await page.evaluate(() => { const { x, y } = R.scopeSpot(); return [x, y]; });
  await send("touchStart", [holo]);
  await page.getByTestId("flight-chart").waitFor({ timeout: 20_000 });
  await send("touchEnd", []);
  await page.getByTestId("flight-map-close").click();
  await draw(page, true);
  say(true, "a long press on the hologram of the bridge opens the map, too");
}
/** The flight that a button has just begun is a new one, and a slow page still shows the last. */
async function flown() {
  for (let i = 0; i < 100; i++) {
    await page.waitForTimeout(200);
    if (await reach(page) && await page.evaluate(() => S.manned)) return;
  }
  throw new Error("no flight has begun");
}
/** Counting needs a complete picture, not a fine one: that would take minutes. */
const coarse = () => page.evaluate(() => {
  R.adaptive.frame = () => false;
  R.adaptive.scale = 0.2;
  R.fit();
});
/** One picture while drawing is off otherwise. */
async function picture(what) {
  await draw(page, true);
  await drawn(page);
  await shoot(what);
  await draw(page, false);
}
/** The marks of what is in sight: a tap tells more, and they say when to brake. */
async function marks() {
  const say = (ok, what) => {
    if (!ok) throw new Error(`marks: ${what}`);
    console.log(`ok  ${what}`);
  };
  // The words of the last picture that is complete; every picture begins with clearing.
  await page.evaluate(() => {
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
    window.words = [];
    let now = [];
    R.ink.clearRect = function (...a) {
      window.words = now;
      now = [];
      return clearRect.apply(this, a);
    };
    R.ink.fillText = function (...a) {
      now.push(a[0]);
      return fillText.apply(this, a);
    };
  });
  await draw(page, false);
  await page.evaluate(() => S.pick(undefined));
  const reads = (pattern) => page.waitForFunction((p) => words.find((t) => new RegExp(p).test(t)), pattern, { timeout: 20_000 }).then((h) => h.jsonValue());
  await quick();
  // Something that no button lies over or near, the browser would give it the tap; nothing else as close to the finger
  // either. The camera turns until there is one.
  const lone = () => page.evaluate(() => R.contacts.map(({ key, mark }) => ({ key, x: mark.x, y: mark.y, inside: mark.inside }))
    .find((c, i, all) => c.inside && !R.onScope(c.x, c.y)
      && [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].every(([x, y]) => document.elementFromPoint(c.x + x, c.y + y)?.tagName === "CANVAS")
      && all.every((o, k) => k === i || Math.hypot(o.x - c.x, o.y - c.y) > 60)));
  /** Not while the camera is still on its way. */
  const free = async () => {
    for (let last, i = 0; i < 12; i++) {
      const now = await lone();
      if (now && last && now.key === last.key && Math.hypot(now.x - last.x, now.y - last.y) < 3) return now;
      if (!now && !last && i > 2) return undefined;
      last = now;
      await page.waitForTimeout(300);
    }
    return undefined;
  };
  let spot = await free();
  for (let yaw = 0.3; !spot && yaw < 6.3; yaw += 0.3) {
    await page.evaluate((yaw) => void Object.assign(R.gaze, { yaw, pitch: 0.1, zoom: 1 }), yaw);
    await page.waitForTimeout(700);
    spot = await free();
  }
  say(spot, "something lies free in the picture");
  await page.touchscreen.tap(spot.x, spot.y);
  await page.waitForFunction((key) => S.picked === key, spot.key, { timeout: 20_000 }).catch(async () => {
    const now = await page.evaluate(() => ({ picked: S.picked, contacts: R.contacts.map((c) => [c.key, Math.round(c.mark.x), Math.round(c.mark.y), c.mark.inside]) }));
    throw new Error(`marks: tapped ${JSON.stringify(spot)}, but ${JSON.stringify(now)}`);
  });
  say(true, `tapped: ${spot.key}, ${await reads("m/s$|bleibt")}`);
  await picture("marks");
  await page.getByTestId("flight-menu").click();
  await page.getByTestId("flight-map").click();
  const card = page.getByTestId("chart-contact");
  await card.waitFor({ timeout: 60_000 });
  say(true, `the map tells about the same one: ${(await card.innerText()).replace(/\s+/g, " ")}`);
  await page.getByTestId("chart-drop").click();
  await page.getByTestId("flight-map-close").click();
  await page.waitForFunction(() => S.picked === undefined, null, { timeout: 20_000 });
  // Full speed towards the goal: first it is time to brake, and then too late. While one reads, the engine is off.
  await page.evaluate(() => {
    S.pick(["carillon", "highwatch", "longshore"][S.now.goal]);
    S.order({ pointing: 6 });
    for (let i = 0; i < 400; i++) S.advance(0.05);
  });
  const run = (level) => page.evaluate((level) => {
    const end = S.now.timeS + 400;
    S.setInput("tool", { ...S.inputs.of("none"), throttle: 1 });
    while (S.running && S.now.timeS < end && S.now.passingGoal.danger < level) S.advance(0.05);
    S.setInput("tool", S.inputs.of("none"));
    return { danger: S.now.passingGoal.danger, far: S.now.approach.distanceM, fast: S.now.passingGoal.closingMPerS };
  }, level);
  const brake = await run(1);
  say(brake.danger === 1, `${await reads("Jetzt bremsen")}: ${Math.round(brake.far)} m with ${Math.round(brake.fast)} m/s`);
  await picture("marks-brake");
  const late = await run(2);
  say(late.danger === 2 && late.far < brake.far, `${await reads("Ausweichen")}: ${Math.round(late.far)} m with ${Math.round(late.fast)} m/s`);
}
/** The lever while the ship stops by itself (AP-39). */
async function lever() {
  await draw(page, false);
  await page.evaluate(() => {
    S.order({ pointing: 6 });
    for (let i = 0; i < 200; i++) S.advance(0.05);
    S.order({ pointing: 0 });
  });
  await quick();
  const at = (share) => page.getByTestId("helm-throttle").boundingBox().then((b) => ({ x: b.x + b.width / 2, y: b.y + b.height * (1 - share) }));
  const shown = () => page.getByTestId("helm-throttle").getAttribute("aria-valuenow").then(Number);
  const say = (ok, words) => {
    if (!ok) throw new Error(`lever: ${words}`);
    console.log(`lever: ${words}`);
  };
  const middle = await at(0.6);
  await page.touchscreen.tap(middle.x, middle.y);
  await page.waitForFunction(() => S.view.speedMPerS > 120, null, { timeout: 60_000 });
  const set = await shown();
  say(set > 40 && set < 80, `a finger puts it at ${set} %`);
  await picture("lever-thrust");
  await quick();
  const below = await page.getByTestId("helm-stop").boundingBox();
  say(below.y > middle.y && Math.abs(below.x + below.width / 2 - middle.x) < 4, "stop is right below it");
  await page.getByTestId("helm-stop").click();
  await page.waitForFunction(() => S.stopping && S.view.lever > 0.05, null, { timeout: 60_000 });
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=helm-throttle]").getAttribute("aria-valuenow")) > 0, null, { timeout: 20_000 });
  say(true, `it moves along while the ship brakes: ${await shown()} %`);
  await picture("lever-stop");
  await quick();
  say(await page.evaluate(() => S.stopping), "it still brakes");
  const off = await at(0.02);
  await page.touchscreen.tap(off.x, off.y);
  await page.waitForFunction(() => !S.stopping && S.view.lever === 0, null, { timeout: 20_000 });
  say(await page.evaluate(() => S.view.speedMPerS > 5), "a finger on it, even at off, ends stop");
}
/** On foot, at once: from place to place (x, z in the axes of the ship or station one is in; heading 0 is to the
 *  nose or the port). Over a sill the next place counts from there. */
const stroll = (way) => page.evaluate((way) => {
  const home = () => JSON.stringify([S.now.foot.atHome, S.now.foot.places[0].station, S.now.foot.places[0].ship]);
  for (const [x, z] of way) {
    const from = home();
    for (let i = 0; i < 4000 && home() === from; i++) {
      const { at, turnedRad } = S.now.foot;
      const [dx, dz] = [x - at.x, z - at.z];
      if (Math.hypot(dx, dz) < 0.35) break;
      const yaw = Math.atan2(-dz, dx) - turnedRad;
      Object.assign(S.walk, { ahead: Math.min(1, Math.hypot(dx, dz)), aside: 0, facingRad: yaw });
      R.stroll.yaw = yaw;
      S.advance(1 / 60);
    }
  }
  Object.assign(S.walk, { ahead: 0, aside: 0 });
  for (let i = 0; i < 60; i++) S.advance(1 / 60);
  const { at, atHome, places } = S.now.foot;
  return { x: +at.x.toFixed(2), y: +at.y.toFixed(2), z: +at.z.toFixed(2), atHome, station: places[0].station, places: places.length };
}, way);
const storm = (way) => page.evaluate((way) => {
  const eye = 1.5;
  let shots = 0;
  for (const [x, z] of way) {
    for (let i = 0; i < 3000 && S.now.foot.outS <= 0; i++) {
      const { at, turnedRad, people, rounds } = S.now.foot;
      const [dx, dz] = [x - at.x, z - at.z];
      if (Math.hypot(dx, dz) < 0.35) break;
      const foe = people.filter((p) => p.foe && p.health > 0 && Math.abs(p.at.y - at.y) < 1 && Math.hypot(p.at.x - at.x, p.at.z - at.z) < 9)
        .sort((a, b) => Math.hypot(a.at.x - at.x, a.at.z - at.z) - Math.hypot(b.at.x - at.x, b.at.z - at.z))[0];
      const to = foe ? [foe.at.x - at.x, foe.at.z - at.z] : [dx, dz];
      const yaw = Math.atan2(-to[1], to[0]) - turnedRad;
      const pitch = foe ? Math.atan2((foe.low ? 0.8 : 1.25) - eye, Math.hypot(...to)) : 0;
      Object.assign(R.stroll, { yaw, pitch });
      Object.assign(S.walk, { facingRad: yaw, pitchRad: pitch });
      const angle = Math.atan2(-dz, dx) - turnedRad - yaw;
      Object.assign(S.walk, { ahead: Math.cos(angle) * (foe ? 0.4 : 1), aside: -Math.sin(angle) * (foe ? 0.4 : 1) });
      S.grip("aim", !!foe);
      S.grip("load", rounds === 0);
      S.grip("fire", !!foe && i % 20 < 10);
      if (foe && i % 20 === 0) shots++;
      S.advance(1 / 60);
    }
  }
  for (const g of ["aim", "load", "fire"]) S.grip(g, false);
  Object.assign(S.walk, { ahead: 0, aside: 0 });
  const { at, health, outS, rounds, people } = S.now.foot;
  return { x: +at.x.toFixed(2), z: +at.z.toFixed(2), health, outS, rounds, shots, down: people.filter((p) => p.health <= 0).length, foes: people.filter((p) => p.foe).length };
}, way);
/** Once the picture came back only after the page had been loaded again. */
async function chip() {
  await page.evaluate(() => {
    window.before = { picture: R, time: S.now.timeS };
    R.gl.backend.device.destroy();
  });
  const end = performance.now() + 60_000;
  for (let back = false; !back;) {
    await page.waitForTimeout(300);
    if (performance.now() > end) throw new Error("the picture has not come back");
    if (!await reach(page)) continue;
    back = await page.evaluate(() => R !== before.picture && R.recent.length > 2 && S.running && S.now.timeS > before.time);
  }
  await drawn(page);
}
/** The room of the ship, with a plain colour outside that nothing inside has. */
async function bridge() {
  await page.waitForFunction(() => R.bridge?.now, null, { timeout: 60_000 });
  await page.evaluate(() => {
    R.scene.background = R.sun.color.clone().set("#ff00ff");
    R.scene.children = [];
  });
  await page.waitForFunction(() => R.bridge.now.crew.members.length === R.bridge.now.room.crew.length, null, { timeout: 30_000 });
  // At half the resolution the rim of a head is as wide as the head.
  await page.evaluate(() => {
    R.adaptive.frame = () => false;
    R.adaptive.scale = 1;
    R.fit();
  });
  await drawn(page);
  // Everybody holds still: the crew moves on with every picture.
  await page.evaluate(() => cancelAnimationFrame(R.raf));
  const [above, below, heads] = await page.evaluate(async (data) => {
    const p = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const c = new OffscreenCanvas(p.width, p.height).getContext("2d");
    c.drawImage(p, 0, 0);
    const share = (x, y, w, h) => {
      const { data: d } = c.getImageData(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i + 2] > 90 && d[i + 1] < 0.7 * Math.min(d[i], d[i + 2])) n++;
      return (4 * n) / d.length;
    };
    const { camera, now: { crew } } = R.bridge;
    const heads = crew.members.flatMap(({ person: { group, rig } }) => {
      const face = R.dir.clone().set(...rig.facing());
      const at = group.localToWorld(R.dir.clone().set(...rig.eyes()).addScaledVector(face, -0.09));
      const r = (0.05 * p.height) / (2 * Math.tan((camera.fov * Math.PI) / 360) * at.distanceTo(camera.position));
      at.project(camera);
      const [x, y] = [((at.x + 1) / 2) * p.width, ((1 - at.y) / 2) * p.height];
      return at.z < 1 && x > r && y > r && x < p.width - r && y < p.height - r ? [share(x - r, y - r, 2 * r, 2 * r)] : [];
    });
    return [share(0, 0.12 * p.height, p.width, 0.18 * p.height), share(0, 0.5 * p.height, p.width, 0.5 * p.height), heads];
  }, (await page.screenshot({ path: path.join(shots, `${name}-windows.png`), timeout: 90_000 })).toString("base64"));
  await page.evaluate(() => { R.raf = requestAnimationFrame(R.loop); });
  console.log(`outside shows in ${Math.round(100 * above)} % of the picture ahead, ${(100 * below).toFixed(1)} % of the desk, ${heads.map((x) => (100 * x).toFixed(1))} % of the heads`);
  if (above < 0.4 || below > 0.01) throw new Error("the windows are not where they should be");
  if (heads.some((x) => x > 0.01)) throw new Error("the crew is transparent");
}
/** The same moment with the gas of the own side engines and without. Gas veils a little and lights up
 *  a lot; it once took the normals of all surfaces in its cones and left them black. */
async function gas() {
  if (await page.evaluate(() => R.opt.quality) !== "high") throw new Error("only the best picture has contact shadows: --graphics high");
  await page.evaluate(() => {
    S.setInput("tool", { ...S.controls(false), right: -1, up: -1, roll: 1, forward: 0 });
    for (let i = 0; i < 8; i++) { S.advance(0.05); R.time += 0.05; R.frame(0.05); }
    R.frame = () => {};
    if (!R.puffs.plumes.mesh.visible) throw new Error("no side engine blows");
  });
  await drawn(page);
  const look = async (on) => {
    await page.evaluate(async (on) => {
      R.puffs.plumes.mesh.visible = on;
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
    }, on);
    if (on) await shoot("gas");
    return (await page.screenshot({ timeout: 90_000 })).toString("base64");
  };
  const darker = await page.evaluate(async (two) => {
    const [a, b] = await Promise.all(two.map(async (data) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(picture.width, picture.height).getContext("2d");
      c.drawImage(picture, 0, 0);
      return c.getImageData(0, 0, picture.width, picture.height).data;
    }));
    let [seen, dark] = [0, 0];
    for (let i = 0; i < a.length; i += 4) {
      const [with_, without] = [a, b].map((x) => x[i] + x[i + 1] + x[i + 2]);
      if (without < 90) continue;
      seen++;
      if (with_ < 0.7 * without) dark++;
    }
    return dark / seen;
  }, [await look(true), await look(false)]);
  if (darker > 0.02) throw new Error(`gas darkens ${(100 * darker).toFixed(1)} % of what is behind it`);
  console.log(`gas darkens ${(100 * darker).toFixed(2)} %`);
}
/** The guided first flight, with real buttons wherever the words name one. */
async function lesson() {
  await page.goto(`${origin}/flug?einstieg=1&raum=ABCD23`);
  await page.getByTestId("lesson-start").click();
  await flown();
  const until = (n, input) => page.evaluate(([step, o]) => {
    const rest = { yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false,
      drift: false, decoy: false, fire: false, missile: false };
    const towards = (to) => {
      const q = S.view.attitude;
      const right = [2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y)];
      const up = [2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x)];
      const on = (v) => Math.max(-1, Math.min(1, 2 * (v[0] * to[0] + v[1] * to[1] + v[2] * to[2]) / Math.hypot(...to)));
      return { yaw: on(right), pitch: on(up) };
    };
    for (let i = 0; i < 4000; i++) {
      const { lesson: { step: now, aim }, view: v } = S;
      if (now >= step && (now !== 4 || S.now.targets.length || step === 4)) break;
      const d = v.drones[0]?.position;
      const to = aim ? [aim.x, aim.y, aim.z] : now === 4 && d ? [d.x - v.position.x, d.y - v.position.y, d.z - v.position.z] : undefined;
      if (now === 4 && S.now.targets.length) break;
      S.setInput("tool", { ...rest, ...o, ...(to && towards(to)) });
      S.advance(0.05);
    }
    S.setInput("tool", rest);
    return S.lesson.step;
  }, [n, input]);
  const told = (n) => page.getByTestId(`coach-${n}`).waitFor({ timeout: 20_000 });
  const reached = async (n, input) => {
    const step = await until(n, input);
    if (step < n && !(n === 5 && step === 4)) throw new Error(`the lesson stays at step ${step}, not ${n}`);
  };
  await reached(1, {});
  await told(2);
  await drawn(page);
  await shoot("turn");
  await reached(2, {});
  await told(3);
  await shoot("thrust");
  await reached(3, { throttle: 0.6 });
  await told(4);
  await shoot("halt");
  await page.getByTestId("helm-stop").click();
  await reached(4, {});
  await reached(5, {});
  await told(5);
  await page.waitForTimeout(500);
  await shoot("shoot");
  await page.getByTestId("flight-fire").click();
  await page.evaluate(() => { for (let i = 0; i < 2000 && S.lesson.step === 4; i++) S.advance(0.05); });
  await told(6);
  await page.getByTestId("flight-radio").click();
  await page.getByTestId("flight-ask").click();
  await page.evaluate(() => { for (let i = 0; i < 80; i++) S.advance(0.05); });
  await page.waitForTimeout(500);
  await shoot("dock");
  await page.getByTestId("coach-autopilot").click();
  await page.evaluate(() => { for (let i = 0; i < 6000 && S.running; i++) S.advance(0.05); });
  await page.getByTestId("lesson-done").waitFor({ timeout: 20_000 });
  await shoot("done");
  await page.getByTestId("lesson-room").click();
  await page.waitForURL(/raum.*ABCD23/, { timeout: 20_000 });
  await page.getByTestId("room-name").first().waitFor({ timeout: 20_000 });
}
try {
  await page.goto(`${origin}/flug`);
  if (setup || craft) {
    await page.evaluate(([helm, ship]) => localStorage.setItem("spacegame.settings.v1", JSON.stringify({ helm: JSON.parse(helm), ship })),
      [setup ?? "{}", craft && ["kestrel", "heron", "albatross"].indexOf(craft)]);
    await page.reload();
  }
  await page.getByTestId("flight-start").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1000);
  for (const step of args) {
    const [what, ...rest] = step.split(":");
    const arg = rest.join(":");
    if (STARTS[what]) {
      await page.getByTestId(STARTS[what]).click();
      await flown();
      if (counted) await coarse();
    } else if (what === "lesson") await lesson();
    else if (what === "sneak") {
      await page.goto(`${origin}/schleichfahrt`);
      await page.getByTestId("stealth-start").waitFor({ timeout: 60_000 });
      await reach(page, "stealth-start");
      await drawn(page);
      await shoot("sneak");
      await page.getByTestId("stealth-choose").click();
      await page.getByTestId(`stealth-${arg || "Calm"}`).click();
      await page.waitForTimeout(500);
      await shoot("sneak-choice");
      await page.getByTestId("stealth-start").click();
      await flown();
    }
    else if (what === "prey") {
      await page.goto(`${origin}/flug?start=entern`);
      await page.getByTestId("fight-intro").waitFor({ timeout: 60_000 });
      await shoot("prey");
      await page.getByTestId("flight-start-fight").click();
      await flown();
    } else if (what === "stormed") {
      const came = await page.evaluate((held) => {
        const near = () => S.boarders && S.now.boats.some((b) => !b.friend && (held ? !b.flying : Math.hypot(b.position.x, b.position.y, b.position.z) < 250));
        const end = S.now.timeS + 900;
        while (S.running && S.now.timeS < end && !near()) S.advance(1 / 60);
        return !!near();
      }, arg === "held");
      if (!came) throw new Error("nobody came");
    } else if (what === "when") {
      const held = await page.evaluate((e) => {
        const end = S.now.timeS + 120;
        while (S.running && S.now.timeS < end && !(0, eval)(e)) S.advance(1 / 60);
        return !!(0, eval)(e);
      }, arg);
      if (!held) throw new Error(`never: ${arg}`);
    } else if (what === "storm") console.log(`storm: ${JSON.stringify(await storm(arg.split(";").map((p) => p.split(",").map(Number))))}`);
    else if (what === "touch") await touch();
    else if (what === "gas") await gas();
    else if (what === "bridge") await bridge();
    else if (what === "slow") await slow();
    else if (what === "chip") await chip();
    else if (what === "map") await chart();
    else if (what === "marks") await marks();
    else if (what === "lever") await lever();
    else if (what === "run") {
      await page.evaluate((n) => { const end = S.now.timeS + n; while (S.running && S.now.timeS < end) S.advance(0.05); }, Number(arg));
    } else if (what === "pass") {
      await page.evaluate((n) => { for (let i = 0; i < n * 20; i++) S.advance(0.05); }, Number(arg));
    } else if (what === "until") {
      const was = await page.evaluate((end) => { const was = S.now.timeS; while (S.running && S.now.timeS < end) S.advance(0.05); return was; }, Number(arg));
      if (was > Number(arg)) console.log(`until:${arg}: it is ${was.toFixed(0)} s already`);
    } else if (what === "hold") {
      await page.evaluate((o) => S.setInput("tool", { yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false,
        boost: false, brake: false, drift: false, decoy: false, fire: false, missile: false, ...o }), JSON.parse(arg));
    } else if (what === "look") await page.evaluate((o) => void Object.assign(R.gaze, { yaw: 0, pitch: 0, zoom: 1 }, o), JSON.parse(arg));
    else if (what === "stroll") {
      const to = await stroll(arg.split(";").map((p) => p.split(",").map(Number)));
      console.log(`stroll: ${JSON.stringify(to)}`);
    } else if (what === "eyes") await page.evaluate(([yaw, pitch]) => {
      Object.assign(R.stroll, { yaw: yaw * Math.PI / 180 - S.now.foot.turnedRad, pitch: (pitch ?? 0) * Math.PI / 180 });
    }, arg.split(",").map(Number));
    else if (what === "watch") await page.evaluate(([who, far, deg, high]) => {
      R.spied = { who, far: Number(far ?? 3), rad: Number(deg ?? 90) * Math.PI / 180, high: Number(high ?? 0.2) };
      const { bridge } = R;
      if (bridge.usual) return;
      bridge.usual = bridge.around.bind(bridge);
      bridge.around = (w, dt, ...rest) => {
        const o = R.spied;
        const people = S.now.foot.people;
        const away = (p) => Math.hypot(p.at.x - w.at.x, 3 * (p.at.y - w.at.y), p.at.z - w.at.z);
        if (o.who === "walker") o.who = people.filter((p) => Math.hypot(p.velocity.x, p.velocity.z) > 0.5 && Math.abs(p.at.y - w.at.y) < 1 && away(p) < 30).sort((a, b) => away(a) - away(b))[0]?.id ?? "walker";
        const does = /^does(\d+)$/.exec(o.who);
        if (does) o.who = people.filter((p) => p.doing === Number(does[1]) && Math.abs(p.at.y - w.at.y) < 1).sort((a, b) => away(a) - away(b))[0]?.id ?? o.who;
        const at = o.who === "me" ? w.at : people.find((p) => p.id === Number(o.who))?.at;
        if (at) {
          // As they are drawn: the ground in the park is round. Softly, or the camera would hide every jerk.
          const V = R.dir, shown = bridge.interior.walkers.all.get(`folk ${o.who} false`) ?? bridge.interior.walkers.all.get(`folk ${o.who} true`);
          const now = o.who !== "me" && shown ? shown.at : V.clone().set(at.z, at.y, -at.x);
          o.at = o.at?.distanceTo(now) < 2 ? o.at.lerp(now, 1 - Math.exp(-12 * dt)) : now.clone();
          const about = (x, y, z) => {
            const off = V.clone().set(x, y, z);
            if (o.who !== "me" && shown) off.applyQuaternion(shown.turn);
            return off.add(o.at).applyMatrix4(bridge.interior.frame);
          };
          const cam = bridge.camera;
          cam.up.copy(about(0, 1, 0)).sub(about(0, 0, 0));
          cam.position.copy(about(-o.far * Math.sin(o.rad), 1 + o.high, -o.far * Math.cos(o.rad)));
          cam.lookAt(about(0, 0.95, 0));
          cam.updateMatrixWorld();
        }
        bridge.usual(w, dt, ...rest);
      };
    }, arg ? arg.split(",") : ["nobody"]);
    else if (what === "ride") await page.evaluate((up) => {
      S.ride(up);
      for (let i = 0; i < 400; i++) S.advance(0.05);
    }, arg === "up");
    else if (what === "near") {
      await page.evaluate((name) => {
        R.spied = name === "picked" ? S.picked.replace("craft:vessel-", "") : name;
        if (R.usual) return;
        R.usual = R.moveCamera.bind(R);
        R.moveCamera = (...a) => {
          R.usual(...a);
          const i = S.now.traffic.findIndex((v) => v.name === R.spied);
          if (i < 0) {
            // Shot down: still to where it was.
            if (!R.spiedFrom) return;
            R.camera.position.copy(R.spiedFrom.from);
            R.camera.lookAt(R.spiedFrom.at);
            R.camera.updateMatrixWorld();
            return;
          }
          const [at, v] = [R.dir.clone().copy(S.around.traffic[i]), S.now.traffic[i]];
          const long = [26, 48, 44, 18, 150, 7, 32][v.kind];
          R.camera.position.set(-0.75, 0.4, 0.6).multiplyScalar(1.5 * long).applyQuaternion(R.camera.quaternion.clone().set(v.attitude.x, v.attitude.y, v.attitude.z, v.attitude.w)).add(at);
          R.camera.lookAt(at);
          R.camera.updateMatrixWorld();
          R.spiedFrom = { from: R.camera.position.clone(), at: at.clone() };
        };
      }, arg);
    } else if (what === "bare") await page.addStyleTag({ content: "body * { visibility: hidden } canvas { visibility: visible } canvas ~ canvas { visibility: hidden }" });
    else if (what === "scars") await page.evaluate(([n, age]) => {
      // Around the hull from bow to stern: by turns round shot, holes, craters, dents and burns.
      const long = R.look.port * 1.5;
      const all = Array.from({ length: n }, (_, i) => {
        const [along, a] = [0.5 - (i + 0.5) / n, i * 2.4 + 1.2];
        const way = { x: 0, y: -Math.cos(a), z: -Math.sin(a) };
        const mark = [2, 0, 1, 3, 1, 0, 4][i % 7];
        return { mark, at: { x: along * long, y: 7 * Math.cos(a), z: 7 * Math.sin(a) }, way, size: [1.7, 0.14, 0.25, 2, 0.8, 0.2, 2.6][i % 7], ageS: age };
      });
      const { scars } = R;
      scars.fit(1e6, () => all);
      scars.fit = () => {};
    }, arg.split(",").map(Number));
    else if (what === "struck") await page.evaluate(([station, part, x, y, i, far]) => {
      // A few scars side by side, and the camera before one of them; a station has the axes of sim::station.
      const vessel = station < 0 ? S.now.traffic[part].number : undefined;
      const id = vessel === undefined ? 0xe0000000 + 16 * station + part : 0xf0000000 + vessel;
      const all = [[1, 1.7, 0], [0, 0.14, 5], [1, 0.8, 7.5], [0, 0.2, -4], [0, 0.14, -5.5], [2, 2.4, -11]].map(([mark, size, off]) => vessel === undefined
        ? { mark: [1, 0, 2][mark], at: { x: x * Math.cos(off / x), y: y + off / 4, z: x * Math.sin(off / x) }, way: { x: -Math.cos(off / x), y: 0, z: -Math.sin(off / x) }, size, ageS: 4 }
        : { mark: [1, 0, 2][mark], at: { x: x + off, y: y, z: off / 4 }, way: { x: 0, y: -1, z: 0 }, size, ageS: 4 });
      R.unstruck ??= [R.worn.draw.bind(R.worn), R.moveCamera.bind(R)];
      const [draw, usual] = R.unstruck;
      R.worn.draw = (_, __, ...rest) => draw([{ id, version: 1, station: vessel === undefined ? station : undefined, part, vessel }], () => all, ...rest);
      R.moveCamera = (...a) => {
        usual(...a);
        const known = R.worn.all.get(id);
        if (!known) return;
        const [V, { body }, scar] = [R.dir, known.plated, known.scars.all[i]];
        body.updateWorldMatrix(true, false);
        const at = V.clone().fromArray(scar.at).applyMatrix4(body.matrixWorld);
        const out = V.clone().fromArray(scar.out).add(V.clone().set(0.25, 0.3, 0.2)).transformDirection(body.matrixWorld);
        R.camera.position.copy(at).addScaledVector(out, far);
        R.camera.up.copy(V.clone().set(0, 1, 0).transformDirection(body.matrixWorld));
        R.camera.lookAt(at);
        R.camera.clearViewOffset();
        R.camera.updateMatrixWorld();
      };
    }, arg.split(",").map(Number));
    else if (what === "gash") await page.waitForFunction(() => R.bridge).then(() => page.evaluate(([age, ...v]) => {
      const all = [];
      for (let i = 0; i + 6 < v.length; i += 7) all.push({ mark: 2, at: { x: 0, y: 0, z: 0 }, way: { x: 0, y: 0, z: 1 }, size: v[i + 6], ageS: age, inside: { at: { x: v[i], y: v[i + 1], z: v[i + 2] }, out: { x: v[i + 3], y: v[i + 4], z: v[i + 5] }, deep: 1.5 } });
      const update = R.bridge.update.bind(R.bridge);
      R.bridge.update = (...a) => {
        Object.assign(a.at(-1), { worn: [{ id: S.view.id, version: 1e6, part: 0 }], scars: () => all });
        update(...a);
      };
    }, arg.split(",").map(Number)));
    else if (what === "spot") await page.evaluate(([i, far]) => {
      R.lookedAt = { i, far };
      if (R.usualSpot) return;
      R.usualSpot = R.moveCamera.bind(R);
      R.moveCamera = (...a) => {
        R.usualSpot(...a);
        const V = R.dir, o = R.lookedAt;
        const q = R.ship.quaternion, scar = R.scars.all[o.i];
        const at = V.clone().fromArray(scar.at).applyQuaternion(q);
        R.camera.position.fromArray(scar.out).multiplyScalar(0.9).add(V.clone().set(0.2, -0.35, 0.15)).normalize().multiplyScalar(o.far).applyQuaternion(q).add(at);
        R.camera.up.set(0, 1, 0).applyQuaternion(q);
        R.camera.lookAt(at);
        R.camera.clearViewOffset();
        R.camera.updateMatrixWorld();
      };
    }, arg.split(",").map(Number));
    else if (what === "order") await page.evaluate((o) => S.order(o), JSON.parse(arg));
    else if (what === "tap") {
      // What just became possible gets its button only with the next picture, and that takes a while here.
      if (!await page.getByTestId(arg).waitFor({ timeout: 2500 }).then(() => true, () => false)) await page.getByTestId("flight-menu").click();
      await page.getByTestId(arg).click();
    } else if (what === "frames") {
      await page.evaluate((n) => { for (let i = 0; i < n; i++) { R.time += 0.05; R.frame(0.05); } }, Number(arg));
    } else if (what === "film") {
      const [label, seconds, rate] = arg.split(",");
      const every = Math.round(60 / Number(rate));
      await page.evaluate(() => R.halt(true));
      for (let i = 0; i < Number(seconds) * Number(rate); i++) {
        await page.evaluate((n) => {
          paint(false);
          for (let k = 1; k < n; k++) R.picture(1 / 60);
          paint(true);
          R.picture(1 / 60);
        }, every);
        const file = path.join(shots, `${name}-${label}-${String(i).padStart(3, "0")}.png`);
        await page.screenshot({ path: file, timeout: 90_000 });
        pictures.push(file);
      }
      await page.evaluate(() => R.halt(false));
    } else if (what === "lose") {
      const end = await page.evaluate(() => {
        S.guns = false;
        while (S.running && S.view.hull > 0.5) S.advance(0.05);
        for (let i = 0; i < 4000 && S.running; i++) { R.time += 0.05; R.frame(0.05); }
        return S.now.phase;
      });
      if (end !== 5) throw new Error(`the ship is not lost: ${end}`);
    } else if (what === "size") {
      const [width, height] = arg.split("x").map(Number);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
    } else if (what === "drawn") await drawn(page);
    else if (what === "cost") {
      await reach(page);
      const c = await cost(page);
      fs.mkdirSync(path.join(shots, "../perf"), { recursive: true });
      fs.writeFileSync(path.join(shots, "../perf", `${arg || name}.json`), JSON.stringify(c));
      console.log(`== ${arg || name}\n${report(c)}`);
    }
    else if (what === "wait") await page.waitForTimeout(Number(arg));
    else if (what === "say") console.log(arg, "=", await page.evaluate(async (x) => JSON.stringify(await (0, eval)(x)), arg));
    else if (what === "shot") await shoot(arg || pictures.length);
    else throw new Error(`unknown step: ${step}`);
  }
} finally {
  await browser.close();
  close();
  console.log(pictures.join("\n"));
  if (failed) process.exitCode = 1;
}
