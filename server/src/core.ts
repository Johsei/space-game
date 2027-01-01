// The Rust core as WebAssembly, the same package as in the app (npm run sync-core).
import { roomScene, uniffiInitAsync } from "./generated/index";
import wasm from "./generated/sim_ffi.wasm";

export { cleanName, longestTape, replayTrial, RoomHost, toldTo, type RoomHostLike as Host } from "./generated/index";

// Compiled ahead by Cloudflare; opening it costs a few milliseconds once per instance.
await uniffiInitAsync(wasm);

/** Fixed numbers of the rooms. */
export const ROOM = roomScene();
