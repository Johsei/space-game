// Several phones with the app from app/dist and the real server on this machine, for the scripts
// next to this file. Everything the app sends to the published server ends at the one here.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { launch, phone, serve, shots } from "./browser.mjs";

const PORT = 8790;
/** How long to wait for something on a page, ms. Two flights that load at once on a small machine
 *  without a graphics chip need a minute. */
export const PATIENCE = 90_000;
/** Nobody at the sticks. */
export const REST = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false, drift: false,
  decoy: false, fire: false, missile: false,
};

export const check = (ok, what) => {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok  ${what} (${(performance.now() / 1000).toFixed(0)} s)`);
};

/** On foot from place to place (x, z in the plan of the ship or station one is in), at the pace of the game: the
 *  server walks along. Over a sill the next place counts from there. */
export const walk = (page, way) => page.evaluate(async (way) => {
  const home = () => JSON.stringify([S.now.foot.atHome, S.now.foot.places[0].station, S.now.foot.places[0].ship]);
  for (const [x, z] of way) {
    const from = home();
    const end = performance.now() + 90_000;
    for (;;) {
      const { at, turnedRad } = S.now.foot;
      const [dx, dz] = [x - at.x, z - at.z];
      if (home() !== from || Math.hypot(dx, dz) < 0.5) break;
      if (performance.now() > end) throw new Error(`stuck on foot at ${JSON.stringify(at)} in ${from} on the way to ${x}, ${z}`);
      const yaw = Math.atan2(-dz, dx) - turnedRad;
      Object.assign(S.walk, { ahead: Math.min(1, Math.hypot(dx, dz)), aside: 0, facingRad: yaw });
      if (R.stroll) R.stroll.yaw = yaw;
      await new Promise((r) => setTimeout(r, 30));
    }
  }
  Object.assign(S.walk, { ahead: 0, aside: 0 });
}, way);

/** `name` begins the names of the pictures; `pictures`: whether there are any. */
export async function start({ width, height, graphics, name, pictures }) {
  const dir = path.resolve(import.meta.dirname, "../../server");
  const wrangler = spawn(process.execPath, [path.join(dir, "node_modules/wrangler/bin/wrangler.js"), "dev", "--port", String(PORT),
    // Nothing is known of earlier runs
    "--persist-to", fs.mkdtempSync(path.join(os.tmpdir(), "space-game-"))],
    { cwd: dir, stdio: "ignore", detached: true });
  const stop = () => process.kill(-wrangler.pid);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => (stop(), process.exit(1)));
  for (let i = 0; ; i++) {
    if (await fetch(`http://localhost:${PORT}/health`).then((r) => r.ok, () => false)) break;
    if (i > 80) throw new Error("the server does not start");
    await new Promise((r) => setTimeout(r, 250));
  }
  const { origin, close } = await serve();
  const browser = await launch();
  const errors = [];

  /** A phone with nothing saved yet; `cut` breaks its connection. */
  async function device() {
    let open = true;
    // Without a net the browser complains, and rightly so.
    const page = await phone(browser, { width, height, graphics, onError: (t) => (open || !t.includes("ERR_FAILED")) && errors.push(t) });
    page.setDefaultNavigationTimeout(PATIENCE);
    await page.addInitScript(() => void (window.crowded = true)); // for `paint`
    const lines = new Set();
    await page.routeWebSocket(/\/(room|universe)\//, (ws) => {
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
    await page.route(/\/(trial\/\d+|universe\/\w+)$/, async (route) => {
      if (!open) return route.abort();
      const { pathname } = new URL(route.request().url());
      const { authorization } = route.request().headers();
      const r = await fetch(`http://localhost:${PORT}${pathname}`, { method: route.request().method(), body: route.request().postData() ?? undefined, headers: authorization ? { authorization } : {} });
      await route.fulfill({ status: r.status, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: await r.text() });
    });
    return {
      page,
      tap: (id) => page.getByTestId(id).click(),
      has: (id, text) => page.getByTestId(id).filter({ hasText: text }).first().waitFor({ timeout: PATIENCE }),
      until: (what, arg) => page.waitForFunction(what, arg, { timeout: PATIENCE, polling: 100 }),
      shot: (what) => pictures && page.screenshot({ path: path.join(shots, `${name}-${what}.png`), timeout: PATIENCE }),
      cut: (on) => {
        open = !on;
        if (on) for (const l of lines) l.close();
      },
    };
  }

  /** Runs a test and ends everything after it. */
  async function run(test) {
    try {
      await test();
      check(errors.length === 0, `no errors in the pages ${errors.join("\n")}`);
    } catch (e) {
      console.log(e.stack ?? e.message, errors.join("\n"));
      for (const context of browser.contexts()) {
        // How it stands at that moment
        console.log(await context.pages()[0]?.evaluate(() => JSON.stringify({
          url: location.pathname, phase: S.now.phase, sheltered: S.now.sheltered, speed: S.view.speedMPerS, hull: S.view.hull, targets: S.now.targets, line: S.line,
          ships: S.now.ships.map((x) => Math.round(Math.hypot(x.position.x - S.view.position.x, x.position.y - S.view.position.y, x.position.z - S.view.position.z))),
          carillon: Math.round(Math.hypot(...Object.values(S.now.carillon))), missiles: S.view.missiles.length,
        }), 0).catch((x) => `${x} at ${context.pages()[0].url()}`));
      }
      process.exitCode = 1;
    } finally {
      await browser.close();
      close();
      stop();
    }
  }
  return { origin, device, run };
}
