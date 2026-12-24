// Two phones in one room, with the real server on this machine (AP-27). The CI runs this; by
// hand it also takes pictures. Needs fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
//
//   node tools/dev/room.mjs [--size 390x700] [--shots] [--beautiful]
import { spawn } from "node:child_process";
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
  console.log(`ok  ${what}`);
};

const dir = path.resolve(import.meta.dirname, "../../server");
const wrangler = spawn(process.execPath, [path.join(dir, "node_modules/wrangler/bin/wrangler.js"), "dev", "--port", String(PORT)],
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
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, boost: false, brake: false, drift: false,
  decoy: false, fire: false,
};

/** A phone whose connection to the published server ends at the one here; `cut` breaks it. */
async function device() {
  const page = await phone(browser, { width, height, graphics, onError: (t) => errors.push(t) });
  const lines = new Set();
  let open = true;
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

/** Turns the camera towards the first of the other ships. */
const look = (page, zoom = 1) => pictures && page.evaluate((zoom) => {
  const [p, q] = [S.now.ships[0].position, S.view.position];
  const d = [p.x - q.x, p.y - q.y, p.z - q.z];
  const on = (v) => d[0] * v.x + d[1] * v.y + d[2] * v.z;
  const right = R.dir.clone().cross(R.up);
  R.look = { yaw: Math.atan2(-on(right), on(R.dir)), pitch: Math.atan2(on(R.up), Math.hypot(on(R.dir), on(right))), zoom };
}, zoom).then(() => page.waitForTimeout(500)).then(() => drawn(page));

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
  await b.shot("invited");
  await b.tap("room-join");
  await b.has("room-table", "Ada");
  await a.has("room-table", "Ben");
  check(true, "both are in the table of the other");
  await a.shot("lobby");
  for (const x of [a, b]) {
    await x.tap("room-start");
    await x.page.getByTestId("flight-menu").waitFor();
    await grab(x.page);
  }
  await b.until(() => S.now.ships.length === 1 && S.nameOf(S.now.ships[0].id) === "Ada");
  const far = () => b.page.evaluate(() => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); });
  const start = await far();
  check(start < 700, `they start close to each other (${start.toFixed(0)} m)`);
  await look(b.page, 0.5);
  await b.shot("near");
  await a.page.evaluate((x) => S.setInput("tool", { ...x, boost: true }), REST);
  await b.until((d) => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.abs(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - d) > 60; }, start);
  check(true, "Ben sees Ada fly away");
  await look(b.page);
  await b.shot("seen");
  // Ada's connection breaks: Ben is told, Ada sees it and comes back by herself to the same ship.
  const id = await a.page.evaluate(() => S.room.me);
  a.cut(true);
  await a.has("flight-alarm", "Verbindung weg");
  await b.until(() => S.room.entries.some((e) => S.nameOf(e.id) === "Ada" && e.pilot === 1));
  check(true, "a broken connection shows on both sides");
  await a.shot("lost");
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
  check(errors.length === 0, `no errors in the pages ${errors.join("\n")}`);
} catch (e) {
  console.log(e.message, errors.join("\n"));
  for (const context of browser.contexts()) {
    // How it stands at that moment
    console.log(await context.pages()[0].evaluate(() => JSON.stringify({
      phase: S.now.phase, sheltered: S.now.sheltered, speed: S.view.speedMPerS, hull: S.view.hull, targets: S.now.targets, line: S.line,
      ships: S.now.ships.map((x) => Math.round(Math.hypot(x.position.x - S.view.position.x, x.position.y - S.view.position.y, x.position.z - S.view.position.z))),
      hochwacht: Math.round(Math.hypot(...Object.values(S.now.hochwacht))), missiles: S.view.missiles.length,
    }), 0).catch(String));
  }
  process.exitCode = 1;
} finally {
  await browser.close();
  close();
  process.kill(-wrangler.pid);
}
