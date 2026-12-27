// What the flight costs, scene by scene, in numbers that do not hang on this machine (docs/LEISTUNG.md). Needs a fresh
// `npx expo export -p web` in app/; with `DIST=dist-names` and `--no-minify --output-dir dist-names` functions have names.
//
//   node tools/dev/perf.mjs [--level high] [--scenes free,port] [--save name] [--against name] [--check] [--full]
//
//   --save x      keeps the numbers in target/perf/x.json, `--against x` shows what has changed since
//   --check       ends with 1 where a number is above its limit in tools/dev/perf-limits.json
//   --full        also the whole report of every scene: passes, functions, garbage, textures
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { report, totals } from "./cost.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const flag = (name) => args.includes(`--${name}`);
const level = option("level", "high");
const here = path.resolve(import.meta.dirname, "../..");
const out = path.join(here, "target/perf");

/** How to get there, for `flight.mjs`. Counted is at the same second of the flight each time: others fly past meanwhile. */
const SCENES = {
  free: ["undock", "run:20", "drawn", "until:100"],
  port: ["dock", "run:1", "drawn", "until:100"],
  // Without anybody at the helm the ship does not live through the counting.
  fight: ["fight", "order:{\"autopilot\":true}", "run:6", "drawn"],
  bridge: ["--setup", '{"view":"bridge"}', "tap:ship-Heron", "undock", "run:4", "drawn", "until:100"],
  hall: ["stay", "stroll:0,0", "ride:up", "stroll:-160,0;-30,0", "eyes:0", "drawn"],
};
const chosen = option("scenes", Object.keys(SCENES).join()).split(",");
const [save, against] = [option("save"), option("against")];

const MB = (b) => b / 1e6;
/** Name, how to show it, and how much of it is still the same: scripts take a little longer or shorter every time. */
const COLUMNS = [
  ["passes", "passes", (t) => t.passes, 0], ["draws", "draws", (t) => t.draws, 0], ["corners", "k corners", (t) => t.corners / 1000, 0],
  ["movedB", "MB moved", (t) => MB(t.movedB), 1], ["texturesB", "MB textures", (t) => MB(t.texturesB), 0], ["buffersB", "MB buffers", (t) => MB(t.buffersB), 1],
  ["picturesB", "MB pictures", (t) => MB(t.picturesB), 0], ["scriptsB", "MB scripts", (t) => MB(t.scriptsB), 0],
  ["uploads", "uploads", (t) => t.uploads, 0], ["uploadsB", "kB uploads", (t) => t.uploadsB / 1000, 0], ["pipelines", "pipelines", (t) => t.pipelines, 0],
  ["garbageB", "kB garbage", (t) => t.garbageB / 1000, 0], ["ms", "ms scripts", (t) => t.ms, 1], ["slowMs", "ms slow", (t) => t.slowMs, 1],
];

const found = {};
for (const scene of chosen) {
  const file = path.join(out, `${scene}-${level}.json`);
  fs.rmSync(file, { force: true });
  const r = spawnSync("node", [path.join(import.meta.dirname, "flight.mjs"), "--name", `perf-${scene}`, "--graphics", level, "--size", "390x844", "--dpr", "3",
    ...SCENES[scene], `shot:${level}`, `cost:${scene}-${level}`], { encoding: "utf8", timeout: 600_000 });
  if (!fs.existsSync(file)) {
    console.log(`FAILED ${scene}\n${r.stdout}\n${r.stderr}`);
    process.exitCode = 1;
    continue;
  }
  if (r.stdout.includes("PAGE ERROR")) console.log(r.stdout.split("\n").filter((l) => l.includes("PAGE ERROR")).join("\n"));
  const c = JSON.parse(fs.readFileSync(file, "utf8"));
  if (flag("full")) console.log(`== ${scene}\n${report(c)}\n`);
  found[scene] = totals(c);
}

const old = against && JSON.parse(fs.readFileSync(path.join(out, `${against}.json`), "utf8"))[level];
const limits = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "perf-limits.json"), "utf8"))[level] ?? {};
console.log([level.padEnd(12), ...Object.keys(found).map((s) => s.padStart(old ? 18 : 10))].join(""));
for (const [key, name, of, digits] of COLUMNS) {
  const cells = Object.entries(found).map(([scene, t]) => {
    const now = of(t);
    const was = old?.[scene] && of(old[scene]);
    const over = limits[scene]?.[key] !== undefined && t[key] > limits[scene][key];
    if (over && flag("check")) process.exitCode = 1;
    const change = was ? ` ${now === was ? "=" : `${now > was ? "+" : ""}${Math.round((100 * (now - was)) / was)}%`}` : "";
    return `${over ? "! " : ""}${now.toFixed(digits)}${change}`.padStart(old ? 18 : 10);
  });
  console.log([name.padEnd(12), ...cells].join(""));
}
if (process.exitCode) console.log("Lines with ! are above their limit (tools/dev/perf-limits.json).");
if (save) {
  const file = path.join(out, `${save}.json`);
  const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  fs.writeFileSync(file, JSON.stringify({ ...all, [level]: { ...all[level], ...found } }, null, 1));
}
