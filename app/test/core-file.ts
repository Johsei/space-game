import { CORE_FILE } from "../src/core/generated/file";

/** The core the app ships, as a file on this machine. */
export const CORE = new URL(`../public${CORE_FILE}`, import.meta.url);
