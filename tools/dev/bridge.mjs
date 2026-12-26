// The room of a bridge alone, without starting the game: for building and furnishing (AP-33).
//
//   node tools/dev/bridge.mjs heron,albatross [seat,left,right,back,down] [--size 390x700] [--graphics medium] [--time 4]
//                             [--from x,y,z --to x,y,z --fov 50] [--alert 1] [--wear 0..2] [--out BITS] [--sun x,y,z] [--name NAME]
//
// `seat` is what the player sees, with their displays; the outside is a plain blue. Pictures go to
// target/shots/bridge-<ship>-<view>.png. Axes of the room: x starboard, y up, z aft.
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
const triple = (t) => t?.split(",").map(Number);
const [width, height] = option("size", "760x350").split("x").map(Number);
const o = {
  width, height, graphics: option("graphics", "medium"), time: Number(option("time", "4")), alert: option("alert") === "1", wear: Number(option("wear", "0")), out: Number(option("out", "0")), sun: triple(option("sun", "0.5,0.5,-0.4")),
  from: triple(option("from")), to: triple(option("to", "0,1,-3")), fov: Number(option("fov", "50")),
};
const name = option("name", "bridge");
const ships = (args[0] ?? "kestrel,heron,albatross").split(",");
const views = (args[1] ?? (o.from ? "free" : "seat")).split(",");

const page = `
import * as THREE from "three/webgpu";
import { Bridge } from "@/probe3d/bridge/bridge";
const SHIPS = { kestrel: 0, heron: 1, albatross: 2 };
const VIEWS = { seat: [0, 0], left: [0.95, 0], right: [-0.95, 0], back: [Math.PI, 0.2], down: [0, -0.35] };
const DATA = {
  model: 0, ship: "Heron", speed: "42 m/s", against: "gegen Carillon", height: "402 km", push: 0.4, engine: 0.3, goal: "Carillon", distance: "8,4 km", closing: "31 m/s",
  state: "Frei", hull: 0.92, tank: 0.71, crew: 1, guns: { heat: 0.3, on: true }, tubes: 5, stock: 18, loading: 0.4, decoys: 4, most: { tubes: 6, decoys: 5 }, threatened: false, range: "5 km",
  blips: [{ kind: "station", x: 0.2, y: 0.6, above: true }, { kind: "vessel", x: -0.4, y: 0.3, above: false }, { kind: "friend", x: 0.1, y: -0.2, above: true }],
  near: [["Carillon", "Station · 8,4 km", "station"], ["Long Mary", "Frachter · 3,1 km", "vessel"], ["Wren", "Arbeitskapsel · 900 m", "vessel"]].map(([name, note, kind]) => ({ name, note, kind })),
  orbit: { low: "398 km", high: "405 km", period: "93 min", path: Array.from({ length: 60 }, (_, i) => [1.063 * Math.cos(i * 0.1047), 1.063 * Math.sin(i * 0.1047)]), ship: [1.063, 0], burns: false },
};
window.start = async (o) => {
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
  const sun = new THREE.DirectionalLight("#fff4e6", 3);
  const weather = { attitude: new THREE.Quaternion(), sun, sunAt: new THREE.Vector3(-o.sun[2], o.sun[1], o.sun[0]), up: new THREE.Vector3(0, 1, 0), earth: new THREE.Color("#7fb0ff"),
    earthPower: 0.6, thrust: new THREE.Vector3(4, 0, 0), shake: 0, hurried: false };
  window.board = async (ship) => {
    bridge.board({ model: SHIPS[ship] });
    bridge.setData({ ...DATA, ship: ship[0].toUpperCase() + ship.slice(1), model: SHIPS[ship], threatened: o.alert, dressed: o.wear, out: o.out });
    const crew = bridge.now.room.crew.length;
    for (let i = 0; i < 200 && bridge.now.crew.members.length < crew; i++) await new Promise((r) => setTimeout(r, 50));
    if (bridge.now.crew.members.length < crew) throw new Error("the crew of the " + ship + " is not complete");
    return crew + " people";
  };
  window.look = async (view, time) => {
    const [yaw, pitch] = VIEWS[view] ?? [0, 0];
    const step = () => {
      bridge.update(1 / 30, weather, yaw, pitch, 1, o.width / o.height);
      if (!o.from) return;
      const cam = bridge.camera;
      cam.position.set(...o.from);
      cam.fov = o.fov;
      cam.updateProjectionMatrix();
      cam.lookAt(...o.to);
      cam.updateMatrixWorld();
    };
    for (let t = 0; t < time; t += 1 / 30) step();
    gl.render(bridge.scene, bridge.camera);
    return [gl.info.render.triangles, gl.info.render.drawCalls];
  };
};
`;
const { build } = createRequire(path.join(here, "app/package.json"))("esbuild");
const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: path.join(here, "app"), loader: "js" }, bundle: true, write: false, format: "iife", target: "es2022",
  alias: { "@": path.join(here, "app/src") }, logLevel: "error", loader: { ".wasm": "empty" },
});
const server = http.createServer((q, r) => {
  if (q.url.startsWith("/light/")) return fs.createReadStream(path.join(here, "app/public/light", path.basename(q.url))).on("error", () => r.writeHead(404).end()).pipe(r);
  if (q.url.startsWith("/people/")) return fs.createReadStream(path.join(here, "app/public/people", path.basename(q.url))).on("error", () => r.writeHead(404).end()).pipe(r);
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
    console.log("CONSOLE", m.text().slice(0, 300));
    if (m.type() === "error") process.exitCode = 1;
  });
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.evaluate((x) => window.start(x), o);
  for (const ship of ships) {
    console.log(ship, await tab.evaluate((s) => window.board(s), ship));
    for (const view of views) {
      const cost = await tab.evaluate(([v, t]) => window.look(v, t), [view, o.time]);
      await tab.waitForTimeout(150);
      await tab.evaluate((v) => window.look(v, 0.03), view);
      const file = path.join(shots, `${name}-${ship}-${view}.png`);
      await tab.screenshot({ path: file, timeout: 90_000 });
      console.log(file, `${cost[0]} triangles, ${cost[1]} draws`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
