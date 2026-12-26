// Rooms of ships and stations as somebody on foot sees them (AP-41), without the game around: for building and
// furnishing. A real docked flight gives plan, port and people; then the player is put where they are to stand.
//
//   node tools/dev/inside.mjs kestrel carillon "ship 21,-1,0 0; station 100,-1,0 180; seat" [--size 390x760] [--graphics medium] [--time 2] [--figure 0] [--name NAME]
//
// A view is `ship|station x,y,z heading [pitch]`, metres and degrees in the axes of the plan (heading 0: to the nose or
// the port, growing to the left), or `seat [yaw] [pitch]`. Pictures go to target/shots/<name>-<n>.png; the outside is a plain blue.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

import { launch, shots } from "./browser.mjs";

const here = path.resolve(import.meta.dirname, "../..");
const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x760").split("x").map(Number);
const o = { width, height, graphics: option("graphics", "medium"), time: Number(option("time", "2")), figure: Number(option("figure", "0")), ship: args[0] ?? "kestrel", station: args[1] ?? "carillon" };
const name = option("name", "inside");
const views = (args[2] ?? "seat").split(";").map((v) => v.trim().split(/\s+/));

const page = `
import * as THREE from "three/webgpu";
import { initCore } from "@/core";
import { SortieStart, ShipModel, SortieStation } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import { Bridge } from "@/probe3d/bridge/bridge";
import { turnedAbout, toRoom } from "@/probe3d/inside/layout";
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const vec = ([x, y, z]) => ({ x, y, z });
window.start = async (o) => {
  await initCore("/core.wasm");
  const gl = new THREE.WebGPURenderer({ antialias: true });
  gl.setPixelRatio(1);
  gl.setSize(o.width, o.height, false);
  gl.shadowMap.enabled = true;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.append(gl.domElement);
  await gl.init();
  const bridge = new Bridge(o.graphics);
  gl.toneMappingExposure = bridge.exposure;
  bridge.scene.background = new THREE.Color("#0a1830");
  const model = ShipModel[cap(o.ship)];
  // At Highwatch really docked. Longshore gets its own people only in the game.
  const s = new SortieSession(3, o.station === "highwatch" ? SortieStart.Approach : SortieStart.Docked, model);
  s.order({ autopilot: o.station === "highwatch" });
  for (let i = 0; i < 12000 && !s.docked; i++) s.advance(0.05);
  s.getUp();
  for (let i = 0; i < 30; i++) s.advance(0.05);
  const base = s.now.foot;
  const station = { ...base.places.find((p) => p.station !== undefined), station: SortieStation[cap(o.station)] };
  if (o.station === "longshore") base.people = [];
  bridge.board({ model });
  bridge.setData(${/* the same as in bridge.mjs */ ""}{ model, ship: cap(o.ship), speed: "0 m/s", against: "gegen Carillon", height: "402 km", push: 0, engine: 0, goal: "Carillon", distance: "0 m", closing: "0", state: "Angedockt",
    hull: 1, tank: 0.7, crew: 1, tubes: 5, stock: 18, loading: 0.4, decoys: 4, most: { tubes: 6, decoys: 5 }, threatened: false, range: "5 km", blips: [], near: [] });
  const sun = new THREE.DirectionalLight("#fff4e6", 3);
  const weather = { attitude: new THREE.Quaternion(), sun, sunAt: new THREE.Vector3(0.4, 0.5, 0.5), up: new THREE.Vector3(0, 1, 0), earth: new THREE.Color("#7fb0ff"),
    earthPower: 0.6, thrust: new THREE.Vector3(), shake: 0, hurried: false };
  // Someone at p in place A is in place B at its inverse
  const back = (n, p) => turnedAbout([p[0] - n.at.x, p[1] - n.at.y, p[2] - n.at.z], -n.angleRad);
  window.look = async (v, time) => {
    const seated = v[0] === "seat";
    const [at, yaw, pitch] = seated ? [[0, 0, 0], +(v[1] ?? 0), +(v[2] ?? 0)] : [v[1].split(",").map(Number), +v[2], +(v[3] ?? 0)];
    const rad = Math.PI / 180;
    let foot = { ...base, seated, velocity: { x: 0, y: 0, z: 0 } };
    if (v[0] === "station") {
      foot = { ...foot, atHome: false, places: [{ ...station, angleRad: 0, at: { x: 0, y: 0, z: 0 } }, ...base.places.filter((p) => p.ship !== undefined).map((p) => ({ ...p, angleRad: p.angleRad - station.angleRad, at: vec(back(station, [p.at.x, p.at.y, p.at.z])) }))],
        people: base.people.map((p) => ({ ...p, at: vec(back(station, [p.at.x, p.at.y, p.at.z])), headingRad: p.headingRad - station.angleRad })) };
    }
    const step = () => bridge.update(1 / 30, weather, seated ? yaw * rad : 0, seated ? pitch * rad : 0, 1, o.width / o.height,
      { foot, at: vec(at), ship: base.places.find((p) => p.ship !== undefined)?.ship ?? 0, model, figure: o.figure, figures: () => 3, yaw: yaw * rad, pitch: pitch * rad });
    const from = performance.now();
    step();
    const first = Math.round(performance.now() - from);
    for (let t = 0; t < time; t += 1 / 30) step();
    await new Promise((r) => setTimeout(r, 900));
    for (let t = 0; t < 0.5; t += 1 / 30) step();
    gl.render(bridge.scene, bridge.camera);
    return [gl.info.render.triangles, gl.info.render.drawCalls, first, base.people.length];
  };
};
`;
const { build } = createRequire(path.join(here, "app/package.json"))("esbuild");
const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: path.join(here, "app"), loader: "js" }, bundle: true, write: false, format: "iife", target: "es2022",
  alias: { "@": path.join(here, "app/src") }, logLevel: "error", loader: { ".wasm": "empty" },
});
const core = fs.readdirSync(path.join(here, "app/public")).find((f) => /^sim_ffi\..*\.wasm$/.test(f));
const server = http.createServer((q, r) => {
  const send = (file) => fs.createReadStream(file).on("error", () => r.writeHead(404).end()).pipe(r);
  if (q.url.startsWith("/people/")) return send(path.join(here, "app/public/people", path.basename(q.url)));
  if (q.url.startsWith("/light/")) return send(path.join(here, "app/public/light", path.basename(q.url)));
  if (q.url.startsWith("/textures/")) return send(path.join(here, "app/public/textures", path.basename(q.url)));
  if (q.url === "/core.wasm") {
    r.setHeader("content-type", "application/wasm");
    return send(path.join(here, "app/public", core));
  }
  r.setHeader("content-type", q.url === "/x.js" ? "text/javascript" : "text/html");
  r.end(q.url === "/x.js" ? outputFiles[0].text : "<body style='margin:0;background:#10141d'><script src=/x.js></script>");
}).listen(0);
await new Promise((done) => server.once("listening", done));
fs.mkdirSync(shots, { recursive: true });
const browser = await launch();
try {
  const tab = await browser.newPage({ viewport: { width, height } });
  tab.on("pageerror", (e) => {
    console.log("PAGE ERROR", e.message);
    process.exitCode = 1;
  });
  tab.on("console", (m) => {
    if (!["error", "warning"].includes(m.type())) return;
    console.log("CONSOLE", m.text().slice(0, 400));
    if (m.type() === "error") process.exitCode = 1;
  });
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.evaluate((x) => window.start(x), o);
  for (const [i, view] of views.entries()) {
    const [triangles, draws, first, people] = await tab.evaluate(([v, t]) => window.look(v, t), [view, o.time]);
    const file = path.join(shots, `${name}-${i}.png`);
    await tab.screenshot({ path: file, timeout: 90_000 });
    console.log(file, view.join(" "), `${triangles} triangles, ${draws} draws, first step ${first} ms, ${people} people in sight of the core`);
  }
} finally {
  await browser.close();
  server.close();
}
