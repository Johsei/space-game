// What stays in memory although nobody needs it any more (docs/LEISTUNG.md). Goes some way and back again, over and over,
// and compares what is alive: textures and buffers of the graphics chip (counted at WebGPU itself), objects of the scripts
// (snapshots of the heap), elements of the page. Something new to be seen makes memory grow once, a leak grows on: so the
// rounds have two halves, and only what grows in both counts. The report says where it was made and who still holds it.
// Nothing is drawn, so a round takes seconds without a graphics chip, too.
//
//   node tools/dev/leaks.mjs [--level high] [--ways map,bridge] [--rounds 4] [--check] [--all]
//
// `--rounds`: in each half. `--all`: also what grew in ways that are fine.
// `--check` ends with 1 if something leaks (the nightly run). Needs `npx expo export -p web` in app/; names are readable with
// `DIST=dist-names` and an export with `--no-minify --output-dir dist-names`.
import { launch, phone, reach, serve } from "./browser.mjs";
import { instrument, live, quick } from "./cost.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const level = option("level", "high");
const rounds = Number(option("rounds", "4"));
const checks = args.includes("--check");
/** The first rounds fill what is kept on purpose: caches, compiled shaders, rooms that are built when somebody goes there. */
const WARM = 2;
/** What a round may add in bytes: hash tables of the browser grow in steps. */
const NOISE = { chip: 1000, scripts: 30_000 };
/** Things that belong to the browser, not to the page. */
const BROWSER = /^(hidden|synthetic|code|object shape|number)|^\S+ (system \/|blink::|Performance|LayoutShift|TaskAttribution|\(system)/;
const ELEMENT = /^native (<|(HTML|SVG)\w*Element$|#?[Tt]ext)/;
const LISTENER = /^native \w*EventListener/;

const tap = async (page, id) => {
  // Behind the menu, unless it is on the screen.
  if (!await page.getByTestId(id).count()) await page.getByTestId("flight-menu").click();
  await page.getByTestId(id).first().click();
};
const until = (page, f, arg) => page.waitForFunction(f, arg, { timeout: 60_000 });
/** Begins from the start page, and nothing of it reaches the chip. */
async function begin(page, start) {
  await page.getByTestId(start).click();
  await until(page, () => document.querySelector("[data-testid=flight-menu]"));
  await page.waitForTimeout(500);
  await reach(page);
  // Civil ships come and go by themselves, and every new one takes memory.
  await page.evaluate(() => (R.traffic.draw = () => {}));
}
const frames = (page, n = 20) => page.evaluate(async (n) => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r));
}, n);
/** Flies on at once, `s` seconds with 20 pictures each. */
const fly = async (page, s) => {
  await reach(page);
  await live(page, 20 * s, 1 / 20);
  await page.evaluate(() => {
    R.last = performance.now();
    R.raf = requestAnimationFrame(R.loop);
  });
};

/** Where each way starts, and one round of it. */
const WAYS = {
  // Nothing but time, at a hundred times its pace: the ground below changes with every round.
  time: { start: "flight-start", round: async (page) => {
    await quick(page);
    await fly(page, 10);
  } },
  map: { start: "flight-start", round: async (page) => {
    await tap(page, "flight-map");
    await page.getByTestId("flight-chart").waitFor();
    await until(page, () => R.resting);
    await frames(page);
    await tap(page, "flight-map-close");
    await until(page, () => !R.resting);
    await frames(page);
  } },
  bridge: { start: "flight-start", round: async (page) => {
    await tap(page, "flight-bridge");
    await until(page, () => R.inner);
    await frames(page, 40);
    await tap(page, "flight-bridge");
    await until(page, () => !R.inner);
    await frames(page);
  } },
  foot: { start: "flight-stay", round: async (page) => {
    if (await page.getByTestId("walk-stand").count()) await tap(page, "walk-stand");
    await until(page, () => S.onFoot);
    await frames(page, 40);
    await tap(page, await page.getByTestId("walk-sit").count() ? "walk-sit" : "walk-helm");
    await until(page, () => !S.onFoot);
    await frames(page);
  } },
  // Shots come into the room one is in, and somebody mends the walls (AP-91).
  holes: { start: "flight-stay", round: async (page) => {
    if (!await page.evaluate(() => window.holes)) {
      if (await page.getByTestId("walk-stand").count()) await tap(page, "walk-stand");
      await until(page, () => S.onFoot && R.bridge);
      await page.evaluate(() => {
        const update = R.bridge.update.bind(R.bridge);
        const { id } = S.view;
        window.holes = { all: [], version: 0 };
        R.bridge.update = (...a) => {
          Object.assign(a.at(-1), { worn: [{ id, version: holes.version, part: 0 }], scars: () => holes.all });
          update(...a);
        };
      });
    }
    for (const n of [2, 4, 0]) {
      await page.evaluate((n) => {
        holes.all = Array.from({ length: n }, (_, i) => ({ mark: 2, at: { x: 0, y: 0, z: 0 }, way: { x: 0, y: 0, z: 1 }, size: 0.2 + 0.2 * i, ageS: 0,
          inside: { at: { x: 1.2 - 0.7 * i, y: 23.9, z: -1.5 }, out: { x: 0, y: 0, z: -1 }, deep: 1 } }));
        holes.version++;
      }, n);
      await frames(page);
    }
  } },
  // Shots, missiles, explosions, wrecks. Whoever is lost begins anew. No waves: there each round has other ships in it.
  fight: { start: "flight-start", round: async (page) => {
    if (!await reach(page) || !await page.evaluate(() => S.running)) {
      await page.getByTestId("flight-start").click();
      await page.getByTestId("flight-menu").waitFor();
      await reach(page);
    }
    // More at once than ever after: models are taken from a store, and that only grows until it has enough.
    await page.evaluate(() => {
      for (let i = window.stocked ? 1 : 5; i > 0; i--) (S.call(0), S.call(1));
      window.stocked = true;
    });
    await fly(page, 25);
  } },
  ships: { start: undefined, round: async (page) => {
    for (const ship of ["Heron", "Albatross", "Kestrel"]) {
      await page.getByTestId(`ship-${ship}`).click();
      await frames(page, 30);
    }
  } },
  turned: { start: "flight-start", round: async (page) => {
    for (const [width, height] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await frames(page, 15);
    }
  } },
  bow: { start: "flight-start-dock", round: async (page) => {
    await page.getByTestId("bow-close").click();
    await frames(page);
    await page.getByTestId("bow-open").click();
    await frames(page);
  } },
  level: { start: "flight-start", round: async (page) => {
    for (const q of ["low", level]) {
      await tap(page, "helm-menu-open");
      await page.getByTestId(`graphics-${q}`).click();
      await page.getByTestId("helm-menu-close").click();
      await page.waitForTimeout(700);
      await until(page, () => document.querySelector("[data-testid=flight-menu]"));
      await page.waitForFunction((q) => pictures().some((r) => r.opt?.quality === q && r.recent?.length > 3), q, { timeout: 60_000 });
      await reach(page);
    }
  } },
  left: { start: "flight-start", round: async (page) => {
    await tap(page, "flight-back");
    await page.getByTestId("open-flight").click();
    await page.waitForTimeout(700);
    await page.waitForFunction(() => pictures().some((r) => r.opt?.session && r.recent?.length > 3), null, { timeout: 60_000 });
    await reach(page);
  } },
};

/** Everything alive, after the collector has been there. */
async function look(page, cdp) {
  // The test must not hold what it looks for.
  await page.evaluate(() => {
    for (const k of ["R", "S", "M", "held"]) delete window[k];
  });
  for (let i = 0; i < 3; i++) {
    await cdp.send("HeapProfiler.collectGarbage");
    await page.waitForTimeout(150);
  }
  const chip = await page.evaluate(() => ledger.held());
  const parts = [];
  const add = ({ chunk }) => parts.push(chunk);
  cdp.on("HeapProfiler.addHeapSnapshotChunk", add);
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
  cdp.off("HeapProfiler.addHeapSnapshotChunk", add);
  await reach(page);
  return { chip, heap: read(JSON.parse(parts.join(""))) };
}

/** Rows of a snapshot by the names of its fields, and the shortest way from the page to each of them. What is only held
 *  weakly or by the tools of the test has no way: it does not count. */
function read({ snapshot: { meta }, nodes, edges, strings }) {
  const width = meta.node_fields.length;
  const at = Object.fromEntries(meta.node_fields.map((f, i) => [f, i]));
  const types = meta.node_types[0];
  const name = (n) => `${types[nodes[n + at.type]]} ${strings[nodes[n + at.name]].slice(0, 80)}`;
  const step = meta.edge_fields.length;
  const kinds = meta.edge_types[0];
  const weak = kinds.indexOf("weak");
  const count = nodes.length / width;
  const first = new Uint32Array(count + 1);
  for (let i = 0, e = 0; i < count; i++) {
    e += nodes[i * width + at.edge_count] * step;
    first[i + 1] = e;
  }
  const from = new Int32Array(count).fill(-1);
  const by = new Int32Array(count);
  const queue = new Uint32Array(count);
  from[0] = 0;
  for (let q = 0, end = 1; q < end; q++) {
    const n = queue[q];
    for (let e = first[n]; e < first[n + 1]; e += step) {
      const to = edges[e + 2] / width;
      if (edges[e] === weak || from[to] >= 0) continue;
      if (kinds[edges[e]] !== "element" && kinds[edges[e]] !== "hidden" && strings[edges[e + 1]].includes("DevTools")) continue;
      from[to] = n;
      by[to] = e;
      queue[end++] = to;
    }
  }
  const holder = (target) => {
    const way = [];
    for (let n = target / width; n > 0; n = from[n]) {
      const e = by[n];
      const kind = kinds[edges[e]];
      const label = kind === "element" || kind === "hidden" ? `[${edges[e + 1]}]` : `.${strings[edges[e + 1]]}`;
      way.unshift(`${label} (${strings[nodes[n * width + at.name]].slice(0, 40)})`);
    }
    return way.slice(-16).join(" ");
  };
  const rows = [];
  let bytes = 0;
  for (let n = 0; n < nodes.length; n += width) {
    if (from[n / width] < 0) continue;
    bytes += nodes[n + at.self_size];
    let key = name(n);
    if (BROWSER.test(key)) continue;
    if (key.includes("string ")) key = "string";
    rows.push({ n, key, id: nodes[n + at.id], bytes: nodes[n + at.self_size] });
  }
  return { rows, bytes, holder };
}

/** What of the scripts has become more, by the name of its class. */
function more(before, after) {
  const ids = new Set(before.rows.map((r) => r.id));
  const groups = new Map();
  for (const [rows, sign] of [[before.rows, -1], [after.rows, 1]]) {
    for (const r of rows) {
      const g = groups.get(r.key) ?? { key: r.key, more: 0, bytes: 0, fresh: [] };
      g.more += sign;
      g.bytes += sign * r.bytes;
      if (sign > 0 && !ids.has(r.id)) g.fresh.push(r.n);
      groups.set(r.key, g);
    }
  }
  return groups;
}

/** The same for the graphics chip, by the place where it was made. */
function made(before, after) {
  const groups = new Map();
  for (const [list, sign] of [[before, -1], [after, 1]]) {
    for (const h of list) {
      // Names count on when a picture is built anew.
      const name = `${h.kind} ${(h.name || "?").replace(/\d+/g, "#")} ${h.what}`;
      const key = `${name}\n${h.stack ?? ""}`;
      const g = groups.get(key) ?? { key: name, stack: h.stack ?? "", more: 0, bytes: 0 };
      g.more += sign;
      g.bytes += sign * h.bytes;
      groups.set(key, g);
    }
  }
  return groups;
}

/** What has grown in both halves, a round, the biggest first. */
const steady = (one, two) => [...two].flatMap(([key, b]) => {
  const a = one.get(key);
  if (!a) return [];
  return [{ ...b, more: Math.min(a.more, b.more) / rounds, bytes: Math.min(a.bytes, b.bytes) / rounds }];
}).filter((g) => g.more > 0 || g.bytes > 0).sort((a, b) => b.bytes - a.bytes);

const { origin, close } = await serve();
const browser = await launch();
const kB = (b) => `${(b / 1000).toFixed(0)} kB`;
let bad = false;
const ways = option("ways", Object.keys(WAYS).join()).split(",");
/** What was still loading at the last look seems to have stayed: only who is found twice leaks. */
const suspects = new Set();
for (let turn = 0; turn < ways.length; turn++) {
  const name = ways[turn];
  const way = WAYS[name];
  const page = await phone(browser, { width: 390, height: 844, graphics: level, onError: (t) => {
    bad = true;
    console.log("PAGE ERROR", t);
  } });
  try {
    await instrument(page, { stacks: true });
    // Neither the levels nor the resolution change by themselves, and nothing is drawn.
    await page.addInitScript(() => {
      window.ledger && (window.ledger.mute = true);
    });
    await page.goto(`${origin}/flug`);
    await page.getByTestId("flight-start").waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => pictures().some((r) => r.recent?.length > 3), null, { timeout: 60_000 });
    if (way.start) await begin(page, way.start);
    await reach(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("HeapProfiler.enable");
    for (let i = 0; i < WARM; i++) await way.round(page);
    const looks = [await look(page, cdp)];
    const from = performance.now();
    for (let half = 0; half < 2; half++) {
      for (let i = 0; i < rounds; i++) await way.round(page);
      looks.push(await look(page, cdp));
    }
    const took = (performance.now() - from) / 2 / rounds / 1000;
    const [a, b, c] = looks;
    const sum = (list) => list.reduce((n, g) => n + g.bytes, 0);
    // One round may have found nothing new to make.
    const chip = steady(made(a.chip, b.chip), made(b.chip, c.chip)).filter((g) => g.more >= 0.8 && g.bytes >= NOISE.chip);
    const scripts = steady(more(a.heap, b.heap), more(b.heap, c.heap));
    const many = (of) => scripts.filter((g) => of.test(g.key)).reduce((n, g) => n + g.more, 0);
    const [elements, listeners] = [many(ELEMENT), many(LISTENER)];
    const leaks = chip.length > 0 || sum(scripts) > NOISE.scripts || elements >= 1 || listeners >= 1;
    const again = leaks && !suspects.has(name);
    if (again) {
      suspects.add(name);
      ways.push(name);
    }
    bad ||= leaks && !again;
    console.log(`${again ? "look again" : leaks ? "LEAK" : "ok  "} ${name.padEnd(7)} each round: chip ${kB(sum(chip))}, scripts ${kB(sum(scripts))}, elements ${elements}, listeners ${listeners} `
      + `(in all chip ${looks.map((l) => kB(sum(l.chip))).join(", ")}, scripts ${looks.map((l) => kB(l.heap.bytes)).join(", ")}; ${took.toFixed(1)} s)`);
    if (leaks || args.includes("--all")) {
      for (const g of chip.slice(0, 8)) {
        console.log(`     chip: ${g.more} × ${g.key} ${kB(g.bytes)}\n${g.stack.split("\n").slice(0, 9).map((l) => `            ${l.trim().replace(/https?:\S+\//, "")}`).join("\n")}`);
      }
      for (const g of scripts.filter((g) => g.more >= 1).slice(0, 10)) {
        console.log(`     scripts: ${g.more} × ${g.key} ${kB(g.bytes)}\n            ${g.fresh.length ? c.heap.holder(g.fresh[Math.floor(g.fresh.length / 2)]) : "?"}`);
      }
    }
    await cdp.detach();
  } catch (e) {
    bad = true;
    console.log(`FAILED ${name}: ${e.message.slice(0, 400)}`);
  }
  await page.context().close();
}
await browser.close();
close();
if (checks && bad) process.exitCode = 1;
