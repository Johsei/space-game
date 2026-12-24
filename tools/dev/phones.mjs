// Several phones with the app from app/dist and the real server on this machine, for the scripts
// next to this file. Everything the app sends to the published server ends at the one here.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { launch, phone, serve, shots } from "./browser.mjs";

const PORT = 8790;
/** Nobody at the sticks. */
export const REST = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false, drift: false,
  decoy: false, fire: false,
};

export const check = (ok, what) => {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok  ${what} (${(performance.now() / 1000).toFixed(0)} s)`);
};

/** Whether the page draws. Without a graphics chip a picture takes a second, and the flight waits for
 *  it; between the pictures the flight alone goes on, as fast as on a phone. */
export const draw = (page, on) => page.evaluate((on) => {
  if (!R.pipeline) return;
  // All of them at once: the bridge has a picture of its own, made when somebody first goes there.
  const all = Object.getPrototypeOf(R.pipeline);
  all.paint ??= all.render;
  all.render = on ? all.paint : () => {};
}, on);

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
      const r = await fetch(`http://localhost:${PORT}${pathname}`, { method: route.request().method(), body: route.request().postData() ?? undefined });
      await route.fulfill({ status: r.status, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: await r.text() });
    });
    return {
      page,
      tap: (id) => page.getByTestId(id).click(),
      has: (id, text) => page.getByTestId(id).filter({ hasText: text }).first().waitFor({ timeout: 45_000 }),
      until: (what, arg) => page.waitForFunction(what, arg, { timeout: 45_000, polling: 100 }),
      shot: (what) => pictures && page.screenshot({ path: path.join(shots, `${name}-${what}.png`) }),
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
      console.log(e.message, errors.join("\n"));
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
