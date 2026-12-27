// Pictures of the map and of the small picture on the start page (`app/src/scene3d`), without a server: a new ship at
// Carillon. Needs `npx expo export -p web` in app/.
//
//   node tools/dev/map.mjs [--size 390x844] [--dpr 2] [--name map] [--at "tidewater 0"] [steps]
//
// `--at`: the ship lies at this port, as in `Member::encode` (net/src/book.rs).
//
// Steps, one after the other: `tap:testID`, `wait:ms`, `shot:name`, `film:testID,8,300` (taps it and takes that many pictures of what is behind `open-map`, ms of the
// game apart), `zoom:-400` (wheel),
// `drag:200,40` (px), `say:expression` (in the page). Pictures: target/shots/<name>-<shot>.png. Without steps: the start page, the
// move to the orbit and back, and the map.
import { launch, phone, serve, shots } from "./browser.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x844").split("x").map(Number);
const dpr = Number(option("dpr", "2"));
const name = option("name", "map");
const port = option("at", "");
const steps = args.length ? args : ["shot:near", "film:picture-orbit,10,450", "wait:3000", "shot:orbit", "tap:open-map", "wait:6000", "shot:map"];

const { origin, close } = await serve();
const browser = await launch();
const page = await phone(browser, { width, height, dpr, onError: (t) => t.includes("ERR_FAILED") || console.log("PAGE ERROR", t) });
await page.addInitScript(() => {
  const real = performance.now.bind(performance);
  performance.now = () => window.held ?? real();
  // Without a graphics chip pictures would pile up, and screenshots wait for all of them: the next one begins when the last is done.
  const ask = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => ask((t) => {
    f(t);
    for (const { gl } of window.pictures?.() ?? []) {
      const c = gl?.getContext?.();
      c?.readPixels?.(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, new Uint8Array(4));
    }
  });
});
// The published server is not for tests.
await page.route((url) => url.origin !== origin && url.protocol.startsWith("http"), (r) => r.abort());
await page.routeWebSocket(/.*/, (ws) => ws.close());
await page.goto(origin);
await page.getByTestId("ship-Heron").click({ timeout: 60_000 });
await page.getByTestId("player-name").fill("Ada");
await page.getByTestId("newcomer-go").click();
await page.getByTestId("ship-where").waitFor({ timeout: 60_000 });
if (port) {
  await page.evaluate((at) => {
    const key = "spacegame.universe.v1";
    localStorage.setItem(key, localStorage.getItem(key).replace(/docked \w+ \d+/, `docked ${at}`));
  }, port);
  await page.reload();
  await page.getByTestId("ship-where").waitFor({ timeout: 60_000 });
}
await page.waitForTimeout(9000);
const shot = async (n) => {
  // While it draws, this machine has no time for anything else.
  await page.evaluate(() => pictures().forEach((p) => p.setRunning(false)));
  await page.screenshot({ path: `${shots}/${name}-${n}.png` });
  await page.evaluate(() => pictures().forEach((p) => p.setRunning(true)));
};
const does = {
  tap: (id) => page.getByTestId(id).first().click(),
  wait: (ms) => page.waitForTimeout(Number(ms)),
  shot,
  // Taking a picture lasts seconds here, so the clock of the page stands still meanwhile.
  film: async (what) => {
    const [id, n, ms] = what.split(",");
    await page.evaluate(() => { window.held = performance.now(); });
    await page.getByTestId(id).first().click();
    for (let i = 0; i <= Number(n); i++) {
      await page.evaluate(async (ms) => {
        window.held += ms;
        for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r));
      }, i ? Number(ms) : 40);
      await page.getByTestId("open-map").screenshot({ path: `${shots}/${name}-film${i}.png` });
    }
    await page.evaluate(() => { window.held = undefined; });
  },
  zoom: async (by) => {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, Number(by));
  },
  drag: async (by) => {
    const [x, y] = by.split(",").map(Number);
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(width / 2 + (x * i) / 8, height / 2 + (y * i) / 8);
    await page.mouse.up();
  },
  say: async (what) => console.log(JSON.stringify(await page.evaluate(what))),
};
for (const step of steps) {
  const [, what, rest] = step.match(/^(\w+):(.*)$/s);
  await does[what](rest);
}
await browser.close();
close();
