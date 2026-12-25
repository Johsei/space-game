// The Earth alone as the flight draws it, from anywhere and at any time of day, without starting the game.
//
//   node tools/dev/earth.mjs "lat,lon,height[,heading,pitch,sun,from]" … [--graphics high] [--size 1400x650] [--fov 45] [--name x]
//
// Degrees and km. pitch: camera below the horizontal (default 22). sun: height above the horizontal, from: its
// direction off the heading (default 45,60). `--again`: with the second map, which is painted during the flight. Pictures go to target/shots/earth-<name>-<n>.png.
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
const [width, height] = option("size", "1400x650").split("x").map(Number);
const graphics = option("graphics", "high");
const fov = Number(option("fov", "45"));
const name = option("name", graphics);
const again = args.includes("--again");
if (again) args.splice(args.indexOf("--again"), 1);

const page = `
import * as THREE from "three/webgpu";
import { Backdrop } from "@/probe3d/backdrop";
import { qualityOf } from "@/probe3d/quality";
const RAD = Math.PI / 180;
window.start = async (o) => {
  const gl = new THREE.WebGPURenderer({ antialias: true });
  gl.setSize(o.width, o.height, false);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 0.8;
  document.body.append(gl.domElement);
  await gl.init();
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(o.fov, o.width / o.height, 0.4, 14000);
  let back;
  window.look = async ([lat, lon, km, heading = 90, pitch = 22, sun = 45, from = 60]) => {
    back?.dispose();
    scene.clear();
    back = new Backdrop("/textures", qualityOf(o.graphics).earth, (what) => console.log("missing", what));
    scene.add(back.group);
    // Flight axes: y up from the ground, -z ahead, x to the right. Ground axes: z North Pole, x longitude 0.
    const [p, l, h] = [lat, lon, heading].map((x) => x * RAD);
    const up = new THREE.Vector3(Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p));
    const north = new THREE.Vector3(-Math.sin(p) * Math.cos(l), -Math.sin(p) * Math.sin(l), Math.cos(p));
    const east = new THREE.Vector3().crossVectors(north, up);
    const ahead = north.multiplyScalar(Math.cos(h)).addScaledVector(east, Math.sin(h));
    const ground = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ahead, up), up, ahead.clone().negate()).transpose());
    const s = new THREE.Vector3(Math.cos(sun * RAD) * Math.sin(from * RAD), Math.sin(sun * RAD), -Math.cos(sun * RAD) * Math.cos(from * RAD));
    back.place = { up: new THREE.Vector3(0, 1, 0), height: km, seconds: 0, sky: { sun: s, stars: new THREE.Quaternion(), ground } };
    cam.rotation.x = -pitch * RAD;
    cam.updateMatrixWorld();
    // Until the map with all its tiles is painted
    const paint = async (from) => {
      for (let i = 0; i < 400 && !back.maps.settled; i++) {
        back.update(gl, from + i * 0.05, cam);
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    if (o.again) {
      // Comes down from high above: the second map goes strip by strip.
      back.place = { ...back.place, height: 3 * km };
      await paint(0);
      back.place = { ...back.place, height: km };
      back.update(gl, 30, cam);
    }
    await paint(30);
    const t = performance.now();
    back.update(gl, 99, cam);
    gl.render(scene, cam);
    return { settled: back.maps.settled, ms: Math.round(performance.now() - t) };
  };
};
`;
const { build } = createRequire(path.join(here, "app/package.json"))("esbuild");
const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: path.join(here, "app"), loader: "js" }, bundle: true, write: false, format: "iife", target: "es2022",
  alias: { "@": path.join(here, "app/src") }, logLevel: "error",
});
const server = http.createServer((q, r) => {
  const file = path.join(here, "app/public", path.normalize(q.url));
  if (q.url !== "/" && q.url !== "/x.js") {
    if (!fs.existsSync(file)) r.statusCode = 404;
    r.end(fs.existsSync(file) ? fs.readFileSync(file) : "");
    return;
  }
  r.setHeader("content-type", q.url === "/x.js" ? "text/javascript" : "text/html");
  r.end(q.url === "/x.js" ? outputFiles[0].text : "<body style='margin:0;background:#000'><script src=/x.js></script>");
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
  tab.on("console", (m) => (m.type() === "error" || m.type() === "log") && console.log(m.text().slice(0, 600)));
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.evaluate((o) => window.start(o), { width, height, graphics, fov, again });
  for (const [i, view] of args.entries()) {
    console.log(view, JSON.stringify(await tab.evaluate((v) => window.look(v), view.split(",").map(Number))));
    const file = path.join(shots, `earth-${name}-${i}.png`);
    await tab.screenshot({ path: file });
    console.log(file);
  }
} finally {
  await browser.close();
  server.close();
}
