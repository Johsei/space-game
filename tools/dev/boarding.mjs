// Two phones in one room, with the real server on this machine: Ada boards Ben's ship, he gets up and defends it (E-064).
// Needs fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
//
//   node tools/dev/boarding.mjs [--size 390x700] [--shots] [--beautiful] 
import { draw, drawn, grab } from "./browser.mjs";
import { check, REST, start } from "./phones.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--size");
const [width, height] = (at < 0 ? "390x700" : args[at + 1]).split("x").map(Number);
const pictures = args.includes("--shots");
const { origin, device, run } = await start({ width, height, graphics: args.includes("--beautiful") ? "high" : "low", pictures, name: "boarding" });

const shot = async (x, what) => {
  if (!pictures) return;
  await draw(x.page, true);
  await drawn(x.page);
  await x.shot(what);
  await draw(x.page, false);
};
const id = (x) => x.page.evaluate(() => S.room.me);
/** Turns to somebody and shoots until they are out; the crew does so as well, and may be faster. */
const shoot = (x, foe) => x.page.evaluate(async (foe) => {
  const end = performance.now() + 60_000;
  const who = () => S.now.foot.people.find((p) => p.id === foe && p.role === 0);
  while (who()?.health > 0 && performance.now() < end) {
    const [p, { at, turnedRad, rounds }] = [who().at, S.now.foot];
    const [dx, dz] = [p.x - at.x, p.z - at.z];
    Object.assign(R.stroll, { yaw: Math.atan2(-dz, dx) - turnedRad, pitch: Math.atan2(p.y + 1.2 - at.y - 1.6, Math.hypot(dx, dz)) });
    Object.assign(S.walk, { facingRad: R.stroll.yaw, pitchRad: R.stroll.pitch });
    S.grip("load", rounds === 0);
    S.grip("fire", true);
    await new Promise((r) => setTimeout(r, 120));
    S.grip("fire", false);
    await new Promise((r) => setTimeout(r, 120));
  }
  return who()?.health;
}, foe);

await run(async () => {
  const [a, b] = [await device(), await device()];
  await a.page.goto(`${origin}/raum`);
  await a.page.getByTestId("room-name").fill("Ada");
  await a.tap("room-bots-0");
  await a.tap("room-create");
  await a.has("room-code", /^[A-HJ-NP-Z2-9]{6}$/);
  const code = await a.page.getByTestId("room-code").innerText();
  await b.page.goto(`${origin}/raum?code=${code}`);
  await b.page.getByTestId("room-name").fill("Ben");
  await b.tap("room-join");
  await b.has("room-table", "Ada");
  for (const x of [a, b]) {
    await x.tap("room-start");
    await x.page.getByTestId("combat-thrust").waitFor();
    await grab(x.page);
    await draw(x.page, false);
  }
  const [ada, ben] = [await id(a), await id(b)];
  // The guns are for other tests: they get some of the suits, and a slow machine tells the server too late to hold fire.
  for (const x of [a, b]) await x.page.evaluate(() => void (S.guns = false));
  // Out of the zone of the station, both down along its axis: backwards they would part
  for (const x of [a, b]) await x.page.evaluate((o) => S.setInput("tool", { ...o, up: -1 }), REST);
  for (const x of [a, b]) {
    await x.until(() => !S.now.sheltered);
    await x.page.evaluate((o) => S.setInput("tool", { ...o, halt: true }), REST);
  }
  await a.until((ben) => S.now.ships.some((s) => s.id === ben && s.canBoard), ben);
  check(true, "outside of the zone of the station Ada can board Ben's ship");
  await shot(a, "ready");
  await a.page.getByTestId("board-suit").waitFor({ timeout: 90_000 });
  await a.tap("board-suit");
  await a.until(() => S.now.foot.ride);
  await shot(a, "ride");
  await b.has("flight-alarm", "Enterer");
  check(true, "Ben is warned while they burn through his hull");
  // At once: the crew needs only seconds for somebody who is alone.
  // His ship may still brake with more than anybody can stand up in (E-067).
  await b.until(() => S.now.foot.canStand);
  await b.tap("walk-stand");
  await b.until(() => !S.now.foot.seated);
  const hit = b.until((ada) => S.now.foot.people.some((p) => p.id === ada && p.foe && p.health < 1), ada);
  await a.until((ben) => !S.now.foot.ride && (S.now.foot.places[0].ship === ben || S.now.foot.outS > 0), ben);
  check(true, "Ada is aboard Ben's ship");
  await b.until((ada) => S.now.foot.people.some((p) => p.id === ada && p.foe), ada);
  await shot(b, "home");
  // Alone against the crew, and she does not move.
  await hit;
  check(true, "Ben sees that she is hit");
  await shoot(b, ada);
  await a.until(() => S.now.foot.atHome && S.now.foot.seated && S.now.foot.outS <= 0);
  check(true, "Ada is back at her own helm");
});
