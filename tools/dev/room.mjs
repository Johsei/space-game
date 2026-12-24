// Two phones in one room, then the docking task with its board (AP-30), with the real server on
// this machine (AP-27). The CI runs this; by
// hand it also takes pictures. Needs fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
//
//   node tools/dev/room.mjs [--size 390x700] [--shots] [--beautiful]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { drawn, grab, launch, phone, serve, shots } from "./browser.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--size");
const [width, height] = (at < 0 ? "390x700" : args[at + 1]).split("x").map(Number);
/** Quick by default: the lines are the test, the pictures are for people. */
const graphics = args.includes("--beautiful") ? "high" : "low";
const pictures = args.includes("--shots");
const PORT = 8790;
const check = (ok, what) => {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok  ${what} (${(performance.now() / 1000).toFixed(0)} s)`);
};

const dir = path.resolve(import.meta.dirname, "../../server");
const wrangler = spawn(process.execPath, [path.join(dir, "node_modules/wrangler/bin/wrangler.js"), "dev", "--port", String(PORT),
  // An empty board every time
  "--persist-to", fs.mkdtempSync(path.join(os.tmpdir(), "space-game-"))],
  { cwd: dir, stdio: "ignore", detached: true });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (process.kill(-wrangler.pid), process.exit(1)));
for (let i = 0; ; i++) {
  if (await fetch(`http://localhost:${PORT}/health`).then((r) => r.ok, () => false)) break;
  if (i > 80) throw new Error("the server does not start");
  await new Promise((r) => setTimeout(r, 250));
}
const { origin, close } = await serve();
const browser = await launch();
const errors = [];
/** Nobody at the sticks. */
const REST = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false, drift: false,
  decoy: false, fire: false,
};

/** A phone whose connection to the published server ends at the one here; `cut` breaks it. */
async function device() {
  let open = true;
  // Without a net the browser complains, and rightly so.
  const page = await phone(browser, { width, height, graphics, onError: (t) => (open || !t.includes("ERR_FAILED")) && errors.push(t) });
  const lines = new Set();
  await page.routeWebSocket(/\/room\//, (ws) => {
    if (!open) {
      ws.close();
      return;
    }
    const s = new WebSocket(`ws://localhost:${PORT}${new URL(ws.url()).pathname}`);
    s.binaryType = "arraybuffer";
    const wait = [];
    lines.add(ws);
    s.onopen = () => wait.splice(0).forEach((m) => s.send(m));
    ws.onMessage((m) => (s.readyState === 1 ? s.send(m) : wait.push(m)));
    s.onmessage = (e) => ws.send(Buffer.from(e.data));
    ws.onClose(() => s.close());
    s.onclose = () => {
      lines.delete(ws);
      ws.close().catch(() => {});
    };
  });
  await page.route(/\/trial\/\d+$/, async (route) => {
    if (!open) return route.abort();
    const { pathname } = new URL(route.request().url());
    const r = await fetch(`http://localhost:${PORT}${pathname}`, { method: "POST", body: route.request().postData() });
    await route.fulfill({ status: r.status, headers: { "Access-Control-Allow-Origin": "*" }, body: await r.text() });
  });
  return {
    page,
    tap: (id) => page.getByTestId(id).click(),
    has: (id, text) => page.getByTestId(id).filter({ hasText: text }).first().waitFor({ timeout: 45_000 }),
    until: (what, arg) => page.waitForFunction(what, arg, { timeout: 45_000, polling: 100 }),
    shot: (name) => pictures && page.screenshot({ path: path.join(shots, `room-${name}.png`) }),
    cut: (on) => {
      open = !on;
      if (on) for (const l of lines) l.close();
    },
  };
}

/** Whether the page draws. Without a graphics chip a picture takes a second, and the flight waits for
 *  it; between the pictures the flight alone goes on, as fast as on a phone. */
const draw = (page, on) => page.evaluate((on) => {
  if (!R.pipeline) return;
  R.paint ??= R.pipeline.render.bind(R.pipeline);
  R.pipeline.render = on ? R.paint : () => {};
}, on);

/** Turns the camera towards the first of the other ships. */
const look = (page, zoom = 1) => pictures && page.evaluate((zoom) => {
  const [p, q] = [S.now.ships[0].position, S.view.position];
  const d = [p.x - q.x, p.y - q.y, p.z - q.z];
  const on = (v) => d[0] * v.x + d[1] * v.y + d[2] * v.z;
  const right = R.dir.clone().cross(R.up);
  R.gaze = { yaw: Math.atan2(-on(right), on(R.dir)), pitch: Math.atan2(on(R.up), Math.hypot(on(R.dir), on(right))), zoom };
}, zoom).then(() => draw(page, true)).then(() => page.waitForTimeout(500)).then(() => drawn(page));

try {
  const [a, b] = [await device(), await device()];
  // The first opens a room, the second comes with the link.
  await a.page.goto(`${origin}/raum`);
  await a.page.getByTestId("room-name").fill("Ada");
  await a.tap("room-bots-0");
  await a.shot("open");
  await a.tap("room-create");
  await a.has("room-code", /^[A-HJ-NP-Z2-9]{6}$/);
  const code = await a.page.getByTestId("room-code").innerText();
  check(a.page.url().endsWith(`/raum?code=${code}`), "the address of the page is the invitation");
  await b.page.goto(`${origin}/raum?code=${code}`);
  await b.page.getByTestId("room-name").fill("Ben");
  await b.tap("ship-Heron");
  await b.shot("invited");
  await b.tap("room-join");
  await b.has("room-table", "Ada");
  await a.has("room-table", "Ben");
  check(true, "both are in the table of the other");
  // Ada takes another ship while she is still docked; Ben brought his.
  await a.tap("ship-Albatross");
  await a.has("ship-facts", "214 m");
  await a.shot("lobby");
  for (const x of [a, b]) {
    await x.tap("room-start");
    await x.page.getByTestId("flight-menu").waitFor();
    await grab(x.page);
    await draw(x.page, false);
  }
  await b.until(() => S.now.ships.length === 1 && S.nameOf(S.now.ships[0].id) === "Ada");
  const far = () => b.page.evaluate(() => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); });
  await b.until(() => S.now.model === 1 && S.now.ships[0].model === 2 && S.now.traffic.length > 8 && S.running);
  check(true, "Ben flies a Heron and sees Ada in an Albatross, with traffic around both");
  const start = await far();
  check(start < 700, `they start close to each other (${start.toFixed(0)} m)`);
  await look(b.page, 0.5);
  await b.shot("near");
  await draw(b.page, false);
  // Backwards: the station is right ahead.
  await a.page.evaluate((x) => S.setInput("tool", { ...x, forward: -1 }), REST);
  await b.until((d) => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.abs(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - d) > 30; }, start);
  check(true, "Ben sees Ada fly away");
  await look(b.page);
  await b.shot("seen");
  await b.tap("flight-bridge");
  await b.until(() => R.bridge?.now?.model === 1 && R.bridge.now.crew.members.length === R.bridge.now.room.crew.length);
  check(true, "Ben sits on the bridge of his Heron, with his crew");
  if (pictures) await drawn(b.page);
  await b.shot("bridge");
  await b.tap("flight-bridge");
  await draw(b.page, false);
  // Ada's connection breaks: Ben is told, Ada sees it and comes back by herself to the same ship.
  const id = await a.page.evaluate(() => S.room.me);
  a.cut(true);
  await a.has("flight-alarm", "Verbindung weg");
  await b.until(() => S.room.entries.some((e) => S.nameOf(e.id) === "Ada" && e.pilot === 1));
  check(true, "a broken connection shows on both sides");
  if (pictures) await draw(a.page, true);
  await a.shot("lost");
  await draw(a.page, false);
  a.cut(false);
  await a.until((me) => S.line === "on" && S.room.me === me, id);
  await b.until(() => S.room.entries.every((e) => e.pilot === 0));
  check(true, "Ada is back in her ship");
  // The menu with the table, and leaving.
  await b.tap("flight-menu");
  await b.tap("flight-room");
  await b.shot("panel");
  await b.tap("panel-close");
  await b.tap("flight-menu");
  await b.tap("flight-back");
  await b.page.getByTestId("room-join").waitFor();
  check(true, "Ben leaves the room");
  // The docking task: flown with the docking computer, handed in by itself, on the board.
  await a.page.close();
  await b.page.goto(`${origin}/aufgabe`);
  await b.page.getByTestId("trial-name").fill("Ben");
  await b.has("trial-board", "Der erste Platz ist frei");
  await b.shot("trial");
  await b.tap("trial-start");
  await b.page.getByTestId("flight-menu").waitFor();
  await grab(b.page);
  await b.page.getByTestId("flight-berth").click();
  // Without a net the time waits on the phone.
  b.cut(true);
  const half = await b.page.evaluate((x) => {
    const limit = (v) => Math.max(-1, Math.min(1, v));
    const fly = (until) => {
      for (let i = 0; i < 6000 && S.running && !until(); i++) {
        const { distanceM: d, rightM, upM } = S.now.approach;
        const line = Math.hypot(rightM, upM) < 1 + 0.05 * d;
        S.setInput("tool", { ...x, right: limit(rightM * 0.03), up: limit(upM * 0.03), forward: line ? 1 : limit(0.004 * (d - 150)) });
        S.advance(0.05);
      }
    };
    fly(() => S.now.approach.distanceM < 60);
    window.finish = () => fly(() => false);
    return S.now.approach.distanceM;
  }, REST);
  check(half < 61, "Ben is before the port");
  if (pictures) await drawn(b.page);
  await b.shot("trial-flight");
  await b.page.evaluate(() => window.finish());
  await b.has("trial-problem", "nicht erreichbar");
  b.cut(false);
  await b.page.waitForTimeout(2100);
  await b.tap("trial-again");
  await b.has("trial-board", "Ben");
  const time = await b.page.getByTestId("trial-time").innerText();
  await b.has("trial-board", time);
  check(/^[1-4]:\d\d,\d\d$/.test(time), `the server has flown it again: ${time}`);
  await b.shot("trial-board");
  check(errors.length === 0, `no errors in the pages ${errors.join("\n")}`);
} catch (e) {
  console.log(e.message, errors.join("\n"));
  for (const context of browser.contexts()) {
    // How it stands at that moment
    console.log(await context.pages()[0]?.evaluate(() => JSON.stringify({
      phase: S.now.phase, sheltered: S.now.sheltered, speed: S.view.speedMPerS, hull: S.view.hull, targets: S.now.targets, line: S.line,
      ships: S.now.ships.map((x) => Math.round(Math.hypot(x.position.x - S.view.position.x, x.position.y - S.view.position.y, x.position.z - S.view.position.z))),
      carillon: Math.round(Math.hypot(...Object.values(S.now.carillon))), missiles: S.view.missiles.length,
    }), 0).catch(String));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  close();
  process.kill(-wrangler.pid);
}
