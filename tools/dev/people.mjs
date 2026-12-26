// People alone, close up and from all sides, without starting the game (AP-34).
//
//   node tools/dev/people.mjs f1,m1 [face,bust,seat,side,behind,full] [--move rest] [--at 3.2] [--fine 1] [--tex 1024]
//                             [--wear 0..2: 1 suit, 2 helmet] [--size 700x700] [--cloth "#33455c"] [--mark "#ff9a3c"] [--light bridge|studio] [--files DIR] [--look x,y,z]
//                             [--pose Aim,Guard:1,Yield: what they do (PersonDoing), after the colon how far they duck]
//
// Names are the keys of tools/make_people.py. Pictures go to target/shots/people-<name>-<view>.png.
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
const [width, height] = option("size", "700x700").split("x").map(Number);
const files = path.resolve(option("files", path.join(here, "app/public/people")));
const o = {
  width, height, fine: option("fine", "1") === "1", texels: Number(option("tex", "1024")), cloth: option("cloth", "#33455c"), mark: option("mark", "#ff9a3c"),
  light: option("light", "bridge"), move: option("move", "rest"), at: Number(option("at", "1")), wear: Number(option("wear", "0")), look: option("look")?.split(",").map(Number),
};
const poses = option("pose")?.split(",") ?? [undefined];
const names = (args[0] ?? "f1,m1").split(",");
const views = (args[1] ?? "face,seat").split(",");

const page = `
import * as THREE from "three/webgpu";
import { cabinReflections } from "@/probe3d/cabin";
import { People } from "@/probe3d/people/person";
import { Things } from "@/probe3d/people/things";
import { stance } from "@/probe3d/inside/poses";
import { PersonDoing } from "@/core/sortie";
// Where the camera stands and what it looks at, m, and the angle of its view.
const VIEWS = {
  face: { from: [0.16, 0.03, 0.62], to: [0, -0.015, 0], fov: 26, head: true }, eye: { from: [0.05, 0.02, 0.3], to: [0.02, 0, 0], fov: 20, head: true },
  profile: { from: [0.62, 0, 0.1], to: [0, -0.02, 0], fov: 26, head: true }, bust: { from: [0.45, 0.1, 1.2], to: [0, -0.22, 0], fov: 32, head: true },
  seat: { from: [1.1, 1.35, 1.7], to: [0, 0.75, 0.1], fov: 36 }, side: { from: [2.2, 1.0, 0.2], to: [0, 0.7, 0.15], fov: 36 },
  behind: { from: [-0.8, 1.6, -1.5], to: [0, 0.9, 0.1], fov: 36 }, full: { from: [0.9, 1.2, 2.9], to: [0, 0.88, 0], fov: 36 }, hands: { from: [0.35, 1.15, 0.95], to: [0, 0.75, 0.42], fov: 30 },
};
window.start = async (o) => {
  const gl = new THREE.WebGPURenderer({ antialias: true });
  gl.setPixelRatio(1);
  gl.setSize(o.width, o.height, false);
  gl.shadowMap.enabled = true;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.append(gl.domElement);
  await gl.init();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(o.light === "studio" ? "#39404a" : "#0c1016");
  scene.environment = cabinReflections(gl).texture;
  scene.environmentIntensity = o.light === "studio" ? 0.9 : 0.55;
  const key = new THREE.SpotLight(o.light === "studio" ? "#fff2e2" : "#dfeaff", o.light === "studio" ? 26 : 16, 9, 0.6, 0.6);
  key.position.set(1.6, 2.7, 1.9);
  key.target.position.set(0, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.004;
  const rim = new THREE.PointLight("#5ab0ff", o.light === "studio" ? 3 : 6, 6);
  rim.position.set(-1.5, 1.7, -1.1);
  const glow = new THREE.PointLight("#7fd0ff", o.light === "studio" ? 0 : 0.7, 3);
  glow.position.set(0, 0.9, 0.9);
  scene.add(key, key.target, rim, glow);
  const people = new People(o.texels);
  let person;
  const things = new Things();
  const held = { gun: things.make("gun"), cup: things.make("cup") };
  window.pose = (pose) => {
    const [doing, low = "0"] = pose.split(":");
    const { holds, ...act } = stance({ doing: PersonDoing[doing], sex: person.sex, pitch: 0, low: Number(low), loading: false, speed: 0, time: o.at });
    person.take(holds && held[holds]);
    person.play(doing === "Sit" ? "rest" : o.move === "rest" ? "stand" : o.move, 0, 0);
    person.update(0.8, act);
    person.wear(o.wear);
  };
  window.person = async (name) => {
    person?.group.removeFromParent();
    person = await people.person(name, { cloth: o.cloth, mark: o.mark }, { fine: o.fine, texels: o.texels });
    scene.add(person.group);
    let tris = 0;
    person.group.traverse((x) => { if (x.isMesh) tris += x.geometry.index.count / 3; });
    person.play(o.move, 0, 0);
    if (o.wear) await people.equip(person, o.fine);
    person.update(o.at, o.look ? { look: { at: o.look, share: 1 } } : {});
    person.wear(o.wear);
    return { name, tris, eyes: person.rig.eyes().map((x) => +x.toFixed(3)), hips: person.rig.joint("Pelvis").map((x) => +x.toFixed(3)), hand: person.rig.joint("L Hand").map((x) => +x.toFixed(3)), length: person.length(o.move) };
  };
  window.look = async (view) => {
    const v = VIEWS[view];
    const cam = new THREE.PerspectiveCamera(v.fov, o.width / o.height, 0.02, 30);
    const base = new THREE.Vector3(...(v.head ? person.rig.eyes() : [0, 0, 0]));
    cam.position.set(...v.from).add(base);
    cam.lookAt(new THREE.Vector3(...v.to).add(base));
    gl.render(scene, cam);
  };
};
`;
const { build } = createRequire(path.join(here, "app/package.json"))("esbuild");
const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: path.join(here, "app"), loader: "js" }, bundle: true, write: false, format: "iife", target: "es2022",
  alias: { "@": path.join(here, "app/src") }, logLevel: "error",
});
const server = http.createServer((q, r) => {
  if (q.url.startsWith("/people/")) return fs.createReadStream(path.join(files, path.basename(q.url))).on("error", () => r.writeHead(404).end()).pipe(r);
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
  tab.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 400)));
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.evaluate((x) => window.start(x), o);
  for (const name of names) {
    console.log(JSON.stringify(await tab.evaluate((n) => window.person(n), name)));
    for (const pose of poses) for (const view of views) {
      if (pose) await tab.evaluate((p) => window.pose(p), pose);
      await tab.evaluate((v) => window.look(v), view);
      await tab.waitForTimeout(200);
      await tab.evaluate((v) => window.look(v), view);
      const file = path.join(shots, `people-${name}-${pose ? `${pose.replace(":", "")}-` : ""}${view}.png`);
      await tab.screenshot({ path: file });
      console.log(file);
    }
  }
} finally {
  await browser.close();
  server.close();
}
