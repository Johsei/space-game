// Copies the WASM package of the core (bindings/sim-ffi/js/generated, built with
// `npm run build` there) into the app: the TypeScript bindings to src/core/generated/, the
// module to public/sim_ffi.<hash>.wasm (served as a static file next to the web export). The hash of
// its content is in the name, because browsers keep files: with one name for all versions a new app
// got the core of the last visit and did not start (24.12.2026). The server gets
// the same package into src/generated/, so that both sides speak the same version (E-043).
// All targets are generated and not checked in.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
for (const f of readdirSync(pub)) if (/^sim_ffi.*\.wasm$/.test(f)) rmSync(`${pub}${f}`);
const hash = createHash("sha256").update(readFileSync(`${from}sim_ffi.wasm`)).digest("hex").slice(0, 16);
const file = `sim_ffi.${hash}.wasm`;
copyFileSync(`${from}sim_ffi.wasm`, `${pub}${file}`);
writeFileSync(`${ts}file.ts`, `/** Where the web app finds the core. */\nexport const CORE_FILE = "/${file}";\n`);
console.log(`Core synced: ${readdirSync(ts).join(", ")} and public/${file}`);

const server = fileURLToPath(new URL("../../server/src/generated/", import.meta.url));
rmSync(server, { recursive: true, force: true });
mkdirSync(server, { recursive: true });
for (const f of readdirSync(from)) copyFileSync(`${from}${f}`, `${server}${f}`);
