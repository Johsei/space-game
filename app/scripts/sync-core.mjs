// Copies the WASM package of the core (bindings/sim-ffi/js/generated, built with
// `npm run build` there) into the app: the TypeScript bindings to src/core/generated/, the
// module to public/sim_ffi.wasm (served as a static file next to the web export). The server gets
// the same package into src/generated/, so that both sides speak the same version (E-043).
// All targets are generated and not checked in.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const from = fileURLToPath(new URL("../../bindings/sim-ffi/js/generated/", import.meta.url));
const ts = fileURLToPath(new URL("../src/core/generated/", import.meta.url));
const pub = fileURLToPath(new URL("../public/", import.meta.url));

if (!existsSync(`${from}sim_ffi.wasm`)) {
  console.error(
    `No WASM package in ${from}.\nBuild it first: cd bindings/sim-ffi/js && npm ci && npm run build`,
  );
  process.exit(1);
}
rmSync(ts, { recursive: true, force: true });
mkdirSync(ts, { recursive: true });
mkdirSync(pub, { recursive: true });
for (const f of readdirSync(from)) {
  if (f.endsWith(".ts")) copyFileSync(`${from}${f}`, `${ts}${f}`);
}
copyFileSync(`${from}sim_ffi.wasm`, `${pub}sim_ffi.wasm`);
console.log(`Core synced: ${readdirSync(ts).join(", ")} and public/sim_ffi.wasm`);

const server = fileURLToPath(new URL("../../server/src/generated/", import.meta.url));
rmSync(server, { recursive: true, force: true });
mkdirSync(server, { recursive: true });
for (const f of readdirSync(from)) copyFileSync(`${from}${f}`, `${server}${f}`);
