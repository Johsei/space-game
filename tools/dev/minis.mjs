// The sheet of small pictures for the map's directory (app/src/flight/minis.ts), from the models and maps of the game.
// After a model has changed; it writes the file named there, which belongs into the repository:
//
//   node tools/dev/minis.mjs
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

import { launch } from "./browser.mjs";

const app = path.resolve(import.meta.dirname, "../../app");

const page = `
import * as THREE from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as models from "@/probe3d/models";
import { buildHeron } from "@/probe3d/heron";
import { buildAlbatross } from "@/probe3d/albatross";
import { buildCarillon } from "@/probe3d/carillon";
import { buildTidewater } from "@/probe3d/tidewater";
import * as vessels from "@/probe3d/vessels";
import { initCore } from "@/core";
import { sortieScene, VesselKind } from "@/core/sortie";
import { MINIS, SHEET } from "@/flight/minis";
const SHIP = [[-0.62, 0.35, -0.85], [-0.55, 0.8, 0]];
const TALL = [[0.5, 0.25, 0.9], [0.22, 1, 0]];
const vessel = (k) => [(m) => vessels.buildVessel(m, k), ...SHIP];
const CRAFT = {
  kestrel: [(m) => models.buildShip(m, "Kestrel"), ...SHIP], heron: [(m) => buildHeron(m, "Heron"), ...SHIP], albatross: [(m) => buildAlbatross(m, "Albatross"), ...SHIP],
  ferry: vessel(VesselKind.Ferry), hauler: vessel(VesselKind.Hauler), tanker: vessel(VesselKind.Tanker), tug: vessel(VesselKind.Tug),
  freighter: vessel(VesselKind.Freighter), pod: vessel(VesselKind.Pod), patrol: vessel(VesselKind.Patrol),
  carillon: [(m) => buildCarillon(m).group, ...TALL], highwatch: [(m) => models.buildStation(m).group, [0.6, 0.55, 0.8], [0.2, 1, 0]],
  longshore: [(m) => models.buildLongshore(m), [0.5, 0.3, 0.9], [0.5, 1, 0]], tidewater: [(m) => buildTidewater(m, sortieScene().yard).group, [0.7, 0.35, 0.75], [0.6, 1, 0]],
  drone: [(m) => models.buildDrone(m), ...SHIP],
};
// Map, or two colours and how coarse they are mixed; a third number stretches them along the equator.
const BODIES = {
  mercury: "mercury.jpg", moon: "moon.jpg", mars: "mars.jpg", jupiter: "jupiter.jpg", saturn: "saturn.jpg", uranus: "uranus.jpg", neptune: "neptune.jpg", io: "io.jpg",
  ganymede: "ganymede.jpg", triton: "triton.jpg", earth: "earth-day-4k.jpg",
  venus: ["#d2b578", "#f6e9c6", 5, 5], europa: ["#9a7156", "#ece6da", 14, 3], callisto: ["#3d362f", "#a0968a", 30, 1], titan: ["#b98a45", "#dcae62", 3, 8], titania: ["#756e67", "#c6bfb7", 24, 1],
};
// Africa and Europe in front
const EAST = -Math.PI / 2 - 0.3;
const random = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function mixed([a, b, fine, long]) {
  const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 512 });
  const g = c.getContext("2d");
  g.fillStyle = a;
  g.fillRect(0, 0, 1024, 512);
  for (let n = 0; n < 90 * fine; n++) {
    const r = (20 + 150 * random()) / Math.sqrt(fine);
    const [x, y] = [1024 * random(), 512 * random()];
    for (const shift of [-1024, 0, 1024]) {
      const h = g.createRadialGradient(0, 0, 0, 0, 0, r);
      const color = random() < 0.62 ? b : a;
      h.addColorStop(0, color + "55");
      h.addColorStop(1, color + "00");
      g.setTransform(long, 0, 0, 1, x + shift, y);
      g.fillStyle = h;
      g.fillRect(-r, -r, 2 * r, 2 * r);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
window.start = async () => {
  const [minis, sheet] = [MINIS, SHEET];
  await initCore();
  const size = 2 * sheet.edge;
  const gl = new THREE.WebGPURenderer({ antialias: true, alpha: true });
  gl.setPixelRatio(1);
  gl.setSize(size, size, false);
  gl.setClearColor(0x000000, 0);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  await gl.init();
  const scene = new THREE.Scene();
  const env = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight("#fff6ea", 3.6);
  scene.add(sun, sun.target);
  const { materials } = models.buildMaterials(256);
  const load = async (file) => {
    const t = await new THREE.TextureLoader().loadAsync("/textures/" + file);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const out = Object.assign(document.createElement("canvas"), { width: sheet.across * sheet.edge, height: sheet.down * sheet.edge });
  const g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  const cam = new THREE.OrthographicCamera();
  for (const [i, name] of minis.entries()) {
    const cell = [(i % sheet.across) * sheet.edge, Math.floor(i / sheet.across) * sheet.edge, sheet.edge, sheet.edge];
    if (name === "sun") {
      const [x, y] = [cell[0] + sheet.edge / 2, cell[1] + sheet.edge / 2];
      const glow = g.createRadialGradient(x, y, 0, x, y, sheet.edge / 2);
      for (const [at, c] of [[0, "#ffffff"], [0.5, "#fff6d8"], [0.6, "#ffd777"], [0.66, "rgba(255,180,70,0.5)"], [1, "rgba(255,140,40,0)"]]) glow.addColorStop(at, c);
      g.fillStyle = glow;
      g.fillRect(...cell);
      continue;
    }
    const group = new THREE.Group();
    let [from, up, half] = [new THREE.Vector3(0, 0.25, 1).normalize(), new THREE.Vector3(0.25, 1, 0), 1.06];
    const light = new THREE.Vector3(-0.75, 0.45, 0.75);
    const mid = new THREE.Vector3();
    if (CRAFT[name]) {
      const [build, a, b] = CRAFT[name];
      [from, up] = [new THREE.Vector3(...a).normalize(), new THREE.Vector3(...b)];
      group.add(build(materials));
      scene.environment = env;
      scene.environmentIntensity = 0.9;
    } else {
      const look = BODIES[name];
      const map = typeof look === "string" ? await load(look) : mixed(look);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshStandardMaterial({ map, roughness: 1 }));
      ball.rotation.y = name === "earth" ? EAST : 2.2;
      // Seas are almost black from the side; from above there is the blue of the air over them.
      if (name === "earth") Object.assign(ball.material, { emissive: new THREE.Color("#8fb4ff"), emissiveMap: map, emissiveIntensity: 1.1 });
      group.add(ball);
      if (name === "earth") {
        const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.004, 96, 64), new THREE.MeshStandardMaterial({ alphaMap: await load("earth-clouds-4k.jpg"), transparent: true, roughness: 1 }));
        clouds.rotation.y = EAST;
        group.add(clouds);
      }
      if (name === "saturn") {
        from.set(0, 0.42, 1).normalize();
        half = 2.4;
        for (const [a, b, c, o] of [[1.24, 1.52, "#8c7d62", 0.5], [1.53, 1.95, "#e6d5ac", 1], [2.03, 2.27, "#cbb98f", 0.9]]) {
          const ring = new THREE.Mesh(new THREE.RingGeometry(a, b, 128), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, side: THREE.DoubleSide }));
          ring.rotation.x = Math.PI / 2;
          group.add(ring);
        }
      }
      scene.environment = null;
    }
    scene.add(group);
    group.updateMatrixWorld(true);
    cam.up.copy(up);
    cam.position.copy(from).multiplyScalar(5000);
    cam.lookAt(mid);
    cam.updateMatrixWorld();
    if (CRAFT[name]) {
      const [c, w] = [new THREE.Vector3(), new THREE.Box2()];
      group.traverse((x) => {
        const p = x.isMesh && x.geometry.getAttribute("position");
        for (let k = 0; p && k < p.count; k += 5) {
          c.fromBufferAttribute(p, k).applyMatrix4(x.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
          w.expandByPoint(new THREE.Vector2(c.x, c.y));
        }
      });
      const [m, s] = [w.getCenter(new THREE.Vector2()), w.getSize(new THREE.Vector2())];
      cam.position.add(new THREE.Vector3(m.x, m.y, 0).applyQuaternion(cam.quaternion));
      cam.updateMatrixWorld();
      half = 0.52 * Math.max(s.x, s.y);
    }
    Object.assign(cam, { left: -half, right: half, top: half, bottom: -half, near: 10, far: 10000 });
    cam.updateProjectionMatrix();
    sun.position.copy(light.applyQuaternion(cam.quaternion)).multiplyScalar(3000);
    for (let n = 0; n < 2; n++) {
      gl.render(scene, cam);
      await new Promise((r) => setTimeout(r, 60));
    }
    gl.render(scene, cam);
    g.drawImage(gl.domElement, ...cell);
    group.removeFromParent();
  }
  return { url: out.toDataURL("image/webp", 0.9), file: SHEET.file };
};
`;
const { build } = createRequire(path.join(app, "package.json"))("esbuild");
const { outputFiles } = await build({
  stdin: { contents: page, resolveDir: app, loader: "js" }, bundle: true, write: false, format: "iife", target: "es2022", alias: { "@": path.join(app, "src") }, logLevel: "error",
});
const server = http.createServer((q, r) => {
  if (q.url.startsWith("/textures/")) return fs.createReadStream(path.join(app, "public/textures", path.basename(q.url))).pipe(r);
  if (q.url.endsWith(".wasm")) {
    r.setHeader("content-type", "application/wasm");
    return fs.createReadStream(path.join(app, "public", path.basename(q.url))).pipe(r);
  }
  r.setHeader("content-type", q.url === "/x.js" ? "text/javascript" : "text/html");
  r.end(q.url === "/x.js" ? outputFiles[0].text : "<body><script src=/x.js></script>");
}).listen(0);
await new Promise((done) => server.once("listening", done));
const browser = await launch();
try {
  const tab = await browser.newPage();
  tab.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await tab.goto(`http://localhost:${server.address().port}/`);
  const { url, file: name } = await tab.evaluate(() => window.start());
  const file = path.join(app, "public", name);
  fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
  console.log(file, `${Math.round(fs.statSync(file).size / 1024)} kB`);
} finally {
  await browser.close();
  server.close();
}
