// The start page and two phones in one universe (AP-35), with the real server on this machine:
// both see each other, one goes and comes back to the ship as it was, also on another device.
// The CI runs this (`--quick`: without maps, other devices and a broken net); by hand it also takes pictures. Needs fresh `npx expo export -p web` in app/
// and tools/dev/wasm.sh.
//
//   node tools/dev/universe.mjs [--size 390x700] [--shots] [--quick]
import { dark, draw, grab, still } from "./browser.mjs";
import { check, PATIENCE, REST, start } from "./phones.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--size");
const [width, height] = (at < 0 ? "390x700" : args[at + 1]).split("x").map(Number);
const quick = args.includes("--quick");
const { origin, device, run } = await start({ width, height, graphics: "low", pictures: args.includes("--shots"), name: "universe" });

const text = (d, id) => d.page.getByTestId(id).first().innerText();
/** Name and ship for somebody new. */
async function join(d, name, ship) {
  await d.page.getByTestId("newcomer").waitFor({ timeout: PATIENCE });
  await d.page.getByTestId("player-name").fill(name);
  await d.tap(`ship-${ship}`);
  await d.tap("newcomer-go");
  await d.has("ship-class", ship);
  await d.has("presence", /online|flieg/);
}
/** Goes on board and holds the flight for the test, without pictures. */
async function board(d, door) {
  await dark(d.page);
  await d.tap(door);
  await d.page.getByTestId("flight-menu").waitFor({ timeout: PATIENCE });
  await grab(d.page);
  await draw(d.page, false);
}
const ship = (d) => d.page.evaluate(() => ({ model: S.now.model, fuel: S.view.fuel, hull: S.view.hull, docked: S.docked, high: S.now.heightM }));

await run(async () => {
  const [a, b] = [await device(), await device()];
  await a.page.goto(origin);
  await a.page.getByTestId("newcomer").waitFor({ timeout: PATIENCE });
  await a.shot("first");
  await join(a, "Ada", "Heron");
  await a.has("ship-where", "Carillon");
  await a.shot("start");
  await still(a.page);
  check(true, "a new ship waits at Carillon, and the server knows it");
  const code = await text(a, "universe-code");
  await b.page.goto(`${origin}/?universum=${code}`);
  await b.has("newcomer", code);
  await b.shot("invited");
  await join(b, "Ben", "Kestrel");
  await b.has("universe-crowd", "Ada");
  await still(b.page);
  check(!b.page.url().includes("universum="), "Ben has come with the invitation and sees Ada's ship");

  await board(a, "board-chase");
  const before = await ship(a);
  check(before.docked && before.model === 1 && before.fuel > 0.999, "Ada is on board, docked, with a full tank");
  // Both are on board before anybody flies: while one page loads the other may stand still for seconds
  // here, and then the server lets the ship's computer take over.
  await board(b, "board-bridge");
  await a.tap("universe-undock");
  await a.until(() => S.running);
  await a.page.evaluate((x) => S.setInput("tool", { ...x, forward: -1 }), REST);
  await b.until(() => S.now.ships.length === 1 && S.now.ships[0].model === 1);
  const far = () => b.page.evaluate(() => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); });
  const near = await far();
  await b.until((d) => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > d + 40; }, near);
  check(true, "Ben sees from his bridge how Ada leaves the station");
  await a.until(() => S.view.fuel < 0.999);
  await a.page.evaluate((x) => S.setInput("tool", x), REST);
  // Whoever wants to fight says so in the menu, and everybody sees it; then they think better of it.
  await a.tap("flight-menu");
  await a.tap("flight-armed");
  await a.until(() => S.now.armed && S.armed);
  await b.until(() => S.now.ships[0].armed);
  await a.shot("armed");
  await a.tap("flight-menu");
  await a.tap("flight-armed");
  await b.until(() => !S.now.ships[0].armed);
  check(true, "Ada can unlock her weapons and lock them again, and Ben knows of it");
  if (!quick) {
    await b.tap("flight-menu");
    await b.tap("flight-map");
    await b.has("chart-scale", /Ringe/);
    // Beside each other the two ships are one point at first: come closer until each has its name.
    const ada = b.page.getByTestId("flight-chart").getByText("Ada", { exact: true });
    await b.page.mouse.move(width / 2, height / 2);
    for (let i = 0; i < 40 && !(await ada.isVisible()); i++) {
      await b.page.mouse.wheel(0, -240);
      await b.page.waitForTimeout(400);
    }
    if (!(await ada.isVisible())) throw new Error("Ada has no name on Ben's map");
    check(true, "and on the map of his ship, which is still docked");
    await b.shot("chart");
    await b.tap("flight-map-close");
  }
  // Letting go brakes the ship, which takes fuel: what counts is the tank once it is still.
  await a.until(() => { const was = S.lastFuel; S.lastFuel = S.view.fuel; S.calm = was - S.view.fuel < 1e-6 ? (S.calm ?? 0) + 1 : 0; return S.calm > 40; });
  const left = await ship(a);
  // Now it has to be quick: from here the ship's computer docks a ship that nobody flies within a minute.
  await a.tap("flight-menu");
  await a.tap("flight-back");
  await a.has("ship-state", "Tank");
  check(!(await text(a, "ship-where")).includes("Carillon"), `off board: the start page shows the ship on its orbit, "${await text(a, "ship-where")}"`);
  await a.shot("back");
  if (!quick) {
    // The map of the universe: the ship on its orbit, on the plane one has chosen.
    await a.tap("open-map");
    await a.tap("plane-orbit");
    await a.has("chart-scale", /Umlaufbahn · Ringe alle/);
    await a.tap("chart-list");
    await a.tap("shelf-bodies");
    await a.tap("focus-earth");
    await a.has("about-earth", "Durchmesser");
    await a.page.waitForTimeout(2500);
    await a.shot("map");
    // The line with the scale is under the directory.
    await a.tap("directory-close");
    await a.has("chart-scale", /Ringe alle .*000 km/);
    check(true, "the map shows her orbit with a plane to measure by");
    await a.tap("map-back");
    await a.has("ship-class", "Heron");
  }
  // A new page knows nothing but what is stored, and asks the server. Meanwhile the computer steers, which
  // takes a little fuel, more on a slow machine.
  if (!quick) await a.page.reload();
  await a.has("ship-class", "Heron");
  await a.has("presence", /1 fliegt/);
  await board(a, "board-chase");
  const again = await ship(a);
  check(!again.docked && again.model === left.model && again.fuel <= left.fuel + 1e-3 && again.fuel > left.fuel - 0.02 && again.hull === left.hull && Math.abs(again.high - left.high) < 5000,
    `Ada finds her ship as she left it (tank ${(100 * left.fuel).toFixed(2)} and ${(100 * again.fuel).toFixed(2)} %)`);
  if (quick) return;
  await a.tap("flight-menu");
  await a.tap("flight-back");

  // The ship on another device: with the link, without the key staying in the address.
  await a.tap("universe-more");
  await a.tap("ship-move");
  const key = await a.page.evaluate(() => JSON.parse(localStorage.getItem("spacegame.player.v1")).key);
  const c = await device();
  await c.page.goto(`${origin}/?universum=${code}#schiff=${key}`);
  await c.page.getByTestId("ship-taken").waitFor({ timeout: PATIENCE });
  await c.has("ship-class", "Heron");
  check(!c.page.url().includes(key), "the ship is on another device, and its key not in the address");
  await c.shot("taken");
  // On a device that has a ship already the link asks first.
  await c.page.goto(`${origin}/?universum=${code}#schiff=${"ab".repeat(16)}`);
  await c.page.getByTestId("ship-arrives").waitFor({ timeout: PATIENCE });
  await c.tap("ship-stay");
  await c.has("ship-class", "Heron");
  check((await c.page.evaluate(() => localStorage.getItem("spacegame.player.v1"))).includes(key), "a link with another ship does not take this one away");

  // For testing the map brings the ship to another station, without anybody on board.
  await c.tap("open-map");
  await c.tap("chart-list");
  await c.tap("travel-tidewater");
  await c.page.getByTestId("travel-carillon").waitFor({ timeout: PATIENCE });
  await c.page.waitForFunction(() => !document.querySelector("[data-testid=travel-tidewater]"), undefined, { timeout: PATIENCE });
  await c.page.waitForTimeout(1500);
  await c.shot("travelled");
  await c.tap("directory-close");
  await c.tap("map-back");
  await c.has("ship-where", /Tidewater/);
  check(true, "the map has brought her ship to the Moon");

  // Without the net the page goes on with what it knows.
  c.cut(true);
  await c.page.reload();
  await c.has("presence", "offline");
  await c.has("ship-class", "Heron");
  check(true, "without the net the start page shows the last state");
});
