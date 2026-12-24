// One model alone, from all sides, without starting the game: for building ships and stations.
//
//   node tools/dev/model.mjs heron [side,top,front,back,below,three,rear] [--size 1400x700] [--zoom 1.4] [--at x,y,z] [--tex 512] [--lit 1]
//   node tools/dev/model.mjs heron,albatross,kestrel,carillon side --scale   all at the same scale
//
// Names are the keys of MODELS below. Pictures go to target/shots/model-<name>-<view>.png. The
// views use the pilot's axes: nose to the left as in CHS's sketches, top up.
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
const same = args.includes("--scale") && args.splice(args.indexOf("--scale"), 1).length > 0;
const [width, height] = option("size", "1400x700").split("x").map(Number);
const zoom = Number(option("zoom", "1"));
const at = option("at");
const tex = Number(option("tex", "512"));
const lit = Number(option("lit", "1"));
const names = (args[0] ?? "kestrel").split(",");
const views = (args[1] ?? "side,top,front,three").split(",");

const page = `
import * as THREE from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as models from "@/probe3d/models";
import * as heron from "@/probe3d/heron";
import * as albatross from "@/probe3d/albatross";
import * as carillon from "@/probe3d/carillon";
import * as vessels from "@/probe3d/vessels";
import { VesselKind } from "@/core/sortie";
const MODELS = {
  kestrel: (m) => models.buildShip(m, "Kestrel"), highwatch: (m) => models.buildStation(m).group, longshore: (m) => models.buildLongshore(m),
  heron: (m) => heron.buildHeron(m, "Heron"), albatross: (m) => albatross.buildAlbatross(m, "Albatross"),
  carillon: (m) => carillon.buildCarillon(m).group,
  ...Object.fromEntries(Object.entries({ ferry: "Morning Line 1", hauler: "Long Mary", tanker: "Three Birches", tug: "Beaver", freighter: "Halcyon", pod: "Wren", patrol: "Watch 7" })
    .map(([kind, name]) => [kind, (m) => {
      const k = VesselKind[kind[0].toUpperCase() + kind.slice(1)];
      const group = vessels.buildVessel(m, k);
      group.add(vessels.vesselName(k, name));
      return group;
    }])),
  pier: (m) => vessels.buildPier(m, 48),
  // The three ships at the docks, and side by side
  harbour: (m) => {
    const all = carillon.buildCarillon(m).group;
    for (const [i, nose, ship] of [[7, 70, heron.buildHeron(m, "Heron")], [6, 108.2, albatross.buildAlbatross(m, "Albatross")], [5, 28.2, models.buildShip(m, "Kestrel")]]) {
      ship.applyMatrix4(carillon.berth(i, nose));
      all.add(ship);
    }
    return all;
  },
  fleet: (m) => {
    const all = new THREE.Group();
    for (const [x, y, ship] of [[0, -55, albatross.buildAlbatross(m, "Albatross")], [62, -93, heron.buildHeron(m, "Heron")], [92, -128, models.buildShip(m, "Kestrel")]]) {
      ship.position.set(-x, y, 0);
      all.add(ship);
    }
    return all;
  },
};
// Where the camera looks from, and what is up in the picture, in the model's axes (nose y, top -x, right z).
const VIEWS = {
  side: [[0, 0, -1], [-1, 0, 0]], right: [[0, 0, 1], [-1, 0, 0]], top: [[-1, 0, 0], [0, 0, 1]], below: [[1, 0, 0], [0, 0, -1]],
  front: [[0, 1, 0], [-1, 0, 0]], back: [[0, -1, 0], [-1, 0, 0]], three: [[-0.45, 0.75, -0.9], [-1, 0, 0]],
  rear: [[-0.5, -0.9, -0.7], [-1, 0, 0]], under: [[0.7, 0.6, -0.8], [-1, 0, 0]],
  // For stations: the axis stands upright.
  tall: [[0.5, 0.22, 0.9], [0, 1, 0]], tallside: [[0, 0, 1], [0, 1, 0]], tallbelow: [[0.5, -0.45, 0.9], [0, 1, 0]], over: [[0, 1, 0], [0, 0, -1]],
};
window.start = async (o) => {
  const gl = new THREE.WebGPURenderer({ antialias: true });
  gl.setSize(o.width, o.height, false);
  gl.shadowMap.enabled = true;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.append(gl.domElement);
  await gl.init();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#10141d");
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55 * o.lit;
  const sun = new THREE.DirectionalLight("#fff6ea", 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  scene.add(sun, sun.target);
  const { materials } = models.buildMaterials(o.tex);
  let group;
  window.model = (name) => {
    group?.removeFromParent();
    group = MODELS[name](materials);
    scene.add(group);
    let tris = 0;
    let calls = 0;
    group.traverse((x) => { if (x.isMesh) { calls++; tris += (x.geometry.index ?? x.geometry.getAttribute("position")).count / 3; } });
    const box = new THREE.Box3().setFromObject(group);
    const s = box.getSize(new THREE.Vector3());
    return { name, tris, calls, size: s.toArray().map((x) => +x.toFixed(1)), min: box.min.toArray().map((x) => +x.toFixed(1)), max: box.max.toArray().map((x) => +x.toFixed(1)) };
  };
  window.look = (view, span, middle, zoom) => {
    const [from, up] = VIEWS[view].map((v) => new THREE.Vector3(...v).normalize());
    const box = new THREE.Box3().setFromObject(group);
    const mid = middle ? new THREE.Vector3(...middle) : box.getCenter(new THREE.Vector3());
    // Straight views without perspective, to lay them over a drawing.
    const cam = new THREE.OrthographicCamera();
    cam.position.copy(mid).addScaledVector(from, 5000);
    cam.up.copy(up);
    cam.lookAt(mid);
    cam.updateMatrixWorld();
    const c = new THREE.Vector3();
    const w = new THREE.Box2();
    group.traverse((x) => {
      const p = x.isMesh && x.geometry.getAttribute("position");
      for (let i = 0; p && i < p.count; i += 7) {
        c.fromBufferAttribute(p, i).applyMatrix4(x.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        w.expandByPoint(new THREE.Vector2(c.x, c.y));
      }
    });
    if (!middle) {
      const m = w.getCenter(new THREE.Vector2());
      cam.position.add(new THREE.Vector3(m.x, m.y, 0).applyQuaternion(cam.quaternion));
      cam.updateMatrixWorld();
    }
    const s = w.getSize(new THREE.Vector2());
    const aspect = o.width / o.height;
    const half = (span ?? Math.max(s.x * 1.08, s.y * 1.08 * aspect)) / 2 / zoom;
    Object.assign(cam, { left: -half, right: half, top: half / aspect, bottom: -half / aspect, near: 10, far: 10000 });
    cam.updateProjectionMatrix();
    const reach = box.getSize(new THREE.Vector3()).length() / 2 / Math.min(zoom, 3);
    const light = new THREE.Vector3().copy(from).multiplyScalar(0.7).addScaledVector(up, 0.8).add(new THREE.Vector3().crossVectors(up, from).multiplyScalar(-0.55));
    sun.target.position.copy(mid);
    sun.position.copy(mid).addScaledVector(light.normalize(), 3000);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 100, far: 6000 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = 3 * reach / 2048;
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
  await tab.goto(`http://localhost:${server.address().port}/`);
  await tab.evaluate((o) => window.start(o), { width, height, tex, lit });
  let span;
  for (const name of names) {
    const info = await tab.evaluate((n) => window.model(n), name);
    console.log(JSON.stringify(info));
    if (same) span = Math.max(span ?? 0, ...info.size) * 1.05;
  }
  for (const name of names) {
    if (names.length > 1) await tab.evaluate((n) => window.model(n), name);
    for (const view of views) {
      await tab.evaluate(([v, s, m, z]) => window.look(v, s, m, z), [view, span, at?.split(",").map(Number), zoom]);
      await tab.waitForTimeout(300);
      await tab.evaluate(([v, s, m, z]) => window.look(v, s, m, z), [view, span, at?.split(",").map(Number), zoom]);
      const file = path.join(shots, `model-${name}-${view}.png`);
      await tab.screenshot({ path: file });
      console.log(file);
    }
  }
} finally {
  await browser.close();
  server.close();
}
