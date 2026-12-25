// Two phones in one room, then the docking task with its board (AP-30), with the real server on
// this machine (AP-27). The CI runs this; by
// hand it also takes pictures. Needs fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
//
//   node tools/dev/room.mjs [--size 390x700] [--shots] [--beautiful] [--visit]
//
// --visit: Ben also walks on into Ada's ship up to her bridge, two minutes more.
import { draw, drawn, grab } from "./browser.mjs";
import { check, REST, start, walk } from "./phones.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--size");
const [width, height] = (at < 0 ? "390x700" : args[at + 1]).split("x").map(Number);
/** Quick by default: the lines are the test, the pictures are for people. */
const graphics = args.includes("--beautiful") ? "high" : "low";
const pictures = args.includes("--shots");
const { origin, device, run } = await start({ width, height, graphics, pictures, name: "room" });

/** Turns the camera towards the first of the other ships. */
const look = (page, zoom = 1) => pictures && page.evaluate((zoom) => {
  const [p, q] = [S.now.ships[0].position, S.view.position];
  const d = [p.x - q.x, p.y - q.y, p.z - q.z];
  const on = (v) => d[0] * v.x + d[1] * v.y + d[2] * v.z;
  const right = R.dir.clone().cross(R.up);
  R.gaze = { yaw: Math.atan2(-on(right), on(R.dir)), pitch: Math.atan2(on(R.up), Math.hypot(on(R.dir), on(right))), zoom };
}, zoom).then(() => draw(page, true)).then(() => page.waitForTimeout(500)).then(() => drawn(page));

await run(async () => {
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
  // Both leave their seats and meet in the hall of the station (AP-41).
  for (const x of [a, b]) {
    await x.tap("room-stay");
    await x.page.getByTestId("walk-controls").waitFor();
    await grab(x.page);
    await draw(x.page, false);
  }
  await Promise.all([[a, [[45, 0], [44, 0]]], [b, [[20, 0], [19, 0]]]].map(async ([x, way]) => {
    await walk(x.page, way);
    await x.page.evaluate(() => S.ride(false));
    await x.until(() => S.now.foot.riding);
    await x.until(() => !S.now.foot.riding);
  }));
  // From the tower of the Albatross it is two decks down.
  await a.page.evaluate(() => S.ride(false));
  await a.until(() => S.now.foot.at.y < 0 && !S.now.foot.riding);
  /** Through the lock into the hall, to a place on the own side of the globe. */
  const out = async (x, port) => {
    await walk(x.page, port);
    const { x: px, z: pz } = await x.page.evaluate(() => S.now.foot.at);
    const far = Math.hypot(px, pz);
    await walk(x.page, [...[165, 90, 32, 11].map((r) => [px * r / far, pz * r / far])]);
  };
  await Promise.all([out(a, [[60, 0], [106, 0], [110, 0]]), out(b, [[32, 0], [43, 0], [68, 0], [72, 0]])]);
  check(true, "both have walked through the locks into the station");
  const meets = (x, id) => x.until((id) => S.now.foot.people.some((p) => !p.local && p.id === id), id);
  await Promise.all([meets(b, await a.page.evaluate(() => S.room.me)), meets(a, await b.page.evaluate(() => S.room.me))]);
  check(true, "each sees the other one there");
  if (pictures) {
    await b.page.evaluate(() => {
      const [p, q] = [S.now.foot.people.find((p) => !p.local).at, S.now.foot.at];
      R.stroll.yaw = Math.atan2(-(p.z - q.z), p.x - q.x) - S.now.foot.turnedRad;
    });
    await draw(b.page, true);
    await b.page.waitForTimeout(4000);
    await b.shot("met");
    await draw(b.page, false);
  }
  if (args.includes("--visit")) {
    const ship = await b.page.evaluate(() => S.now.foot.places.find((p) => p.model === 2));
    const [c, s] = [Math.cos(ship.angleRad), Math.sin(ship.angleRad)];
    const there = (x) => [ship.at.x + x * c, ship.at.z - x * s];
    const lock = there(108.2);
    const far = Math.hypot(...lock);
    // Around the globe, and into the arm where the Albatross lies
    const { x: bx, z: bz } = await b.page.evaluate(() => S.now.foot.at);
    const [from, to] = [Math.atan2(bz, bx), Math.atan2(lock[1], lock[0])];
    const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    await walk(b.page, [...[0.2, 0.4, 0.6, 0.8, 1].map((t) => [14 * Math.cos(from + turn * t), 14 * Math.sin(from + turn * t)]),
      ...[32, 90, 165].map((r) => [lock[0] * r / far, lock[1] * r / far]), there(104)]);
    check(await b.page.evaluate(() => S.now.foot.places[0].model === 2), "Ben is aboard Ada's ship");
    await a.page.evaluate(() => S.toHelm());
    await walk(b.page, [[82, 0], [77, 0], [60, 0], [44, 0]]);
    for (const y of [5, 20]) {
      await b.page.evaluate(() => S.ride(true));
      await b.until((y) => S.now.foot.at.y > y && !S.now.foot.riding, y);
    }
    await walk(b.page, [[48.4, 0], [48.6, 2.6]]);
    await b.page.evaluate(() => { const [p, q] = [S.now.foot.people.find((p) => p.seated).at, S.now.foot.at]; R.stroll.yaw = Math.atan2(-(p.z - q.z), p.x - q.x) - S.now.foot.turnedRad; });
    if (pictures) {
      await draw(b.page, true);
      await b.page.waitForTimeout(6000);
      await b.shot("visit");
      await draw(b.page, false);
    }
    check(await b.page.evaluate(() => S.now.foot.people.some((p) => p.seated)), "Ada is at her helm, and Ben stands beside her");
  }
  for (const x of [a, b]) {
    if (await x.page.evaluate(() => S.onFoot)) await x.tap("walk-helm");
    await x.tap("room-cast-off");
    await x.page.getByTestId("combat-thrust").waitFor();
  }
  await b.until(() => S.now.ships.length === 1 && S.nameOf(S.now.ships[0].id) === "Ada");
  const far = () => b.page.evaluate(() => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); });
  await b.until(() => S.now.model === 1 && S.now.ships[0].model === 2 && S.now.traffic.length > 8 && S.running);
  check(true, "Ben flies a Heron and sees Ada in an Albatross, with traffic around both");
  const near = await far();
  check(near < 700, `they start close to each other (${near.toFixed(0)} m)`);
  await look(b.page, 0.5);
  await b.shot("near");
  await draw(b.page, false);
  // Backwards: the station is right ahead.
  await a.page.evaluate((x) => S.setInput("tool", { ...x, forward: -1 }), REST);
  await b.until((d) => { const [p, q] = [S.now.ships[0].position, S.view.position]; return Math.abs(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - d) > 30; }, near);
  check(true, "Ben sees Ada fly away");
  await look(b.page);
  await b.shot("seen");
  await draw(b.page, false);
  await b.tap("flight-bridge");
  await b.until(() => R.bridge?.now?.model === 1 && R.bridge.now.crew.members.length === R.bridge.now.room.crew.length);
  check(true, "Ben sits on the bridge of his Heron, with his crew");
  if (pictures) await draw(b.page, true).then(() => drawn(b.page));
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
});
