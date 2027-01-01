// One phone in the universe takes a job, flies nowhere but lets itself be moved, gets its money and spends it (AP-36b, AP-90).
// With the real server on this machine. Needs fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
//
//   node tools/dev/trade.mjs [--size 390x700] [--shots]
import { draw, grab } from "./browser.mjs";
import { check, PATIENCE, start } from "./phones.mjs";

const args = process.argv.slice(2);
const at = args.indexOf("--size");
const [width, height] = (at < 0 ? "390x700" : args[at + 1]).split("x").map(Number);
const { origin, device, run } = await start({ width, height, graphics: "low", pictures: args.includes("--shots"), name: `trade-${width}` });

await run(async () => {
  const a = await device();
  /** What is in a panel on board: the page with the account stays behind it, out of sight, with the same names. */
  const on = (panel, id) => a.page.getByTestId(`panel-${panel}`).getByTestId(id);
  const all = (start) => a.page.locator(`[data-testid^="${start}"]`);
  await a.page.goto(origin);
  await a.page.getByTestId("newcomer").waitFor({ timeout: PATIENCE });
  await a.page.getByTestId("player-name").fill("Ada");
  await a.tap("ship-Heron");
  await a.tap("newcomer-go");
  await a.has("open-account", "2.000");
  await a.page.getByTestId("open-account").scrollIntoViewIfNeeded();
  await a.shot("start");
  await a.tap("open-account");
  await a.has("account-entries", "Startguthaben");
  await a.has("job-board", "Angebote an Carillon");
  check(true, "the start page shows the account and what the station offers");
  await a.shot("account");
  await a.tap("back");

  await a.tap("board-chase");
  await a.page.getByTestId("flight-menu").waitFor({ timeout: PATIENCE });
  await a.page.getByTestId("universe-jobs").waitFor({ timeout: PATIENCE });
  await a.page.waitForTimeout(1500);
  await a.shot("berth");
  await grab(a.page);
  // Every picture takes long here.
  await draw(a.page, false);
  await a.tap("universe-jobs");
  await a.has("panel-jobs", "Angebote an Carillon");
  await a.shot("board");
  const take = a.page.getByTestId("panel-jobs").locator('[data-testid^="take-"]').first();
  const id = (await take.getAttribute("data-testid")).slice(5);
  await take.click();
  await on("jobs", `task-${id}`).waitFor({ timeout: PATIENCE });
  await on("jobs", `job-${id}`).waitFor({ state: "detached", timeout: PATIENCE });
  check(true, `taken: ${(await on("jobs", `task-${id}`).innerText()).split("\n")[0]}`);
  await a.shot("taken");
  await a.tap("panel-close");

  await a.tap("flight-menu");
  await a.has("flight-jobs", "(1)");
  await a.shot("menu");
  await a.tap("flight-map");
  await a.tap("chart-list");
  const goal = all("goal-").first();
  await goal.waitFor({ timeout: PATIENCE });
  const station = (await goal.getAttribute("data-testid")).slice(5);
  check(true, `the map knows where it goes: ${station}, "${await goal.innerText()}"`);
  await a.shot("map");
  const told = a.page.getByText(/Auftrag erledigt/).first().waitFor({ timeout: PATIENCE });
  await a.tap(`travel-${station}`);
  await told;
  check(true, "arriving delivers it, and says so");
  const close = a.page.getByTestId("flight-map-close");
  if (await close.isVisible()) await close.click();
  await a.shot("paid");
  await a.tap("flight-menu");
  await a.tap("flight-account");
  await a.has("panel-account", "Startguthaben");
  const paid = (await on("account", "account-balance").innerText()).trim();
  check(!paid.startsWith("2.000"), `paid: now ${paid.replace(/\s/g, " ")}`);
  await a.shot("entries");
  await a.tap("panel-close");
  await a.tap("universe-supply");
  await a.has("supplies", "voll");
  await a.shot("supplies");
  await a.tap("panel-close");
  await a.tap("flight-menu");
  await a.tap("flight-back");
  await a.has("open-account", paid);
  check(true, "and the start page knows, too");
});
