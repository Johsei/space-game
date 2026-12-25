import { DurableObject } from "cloudflare:workers";
import { upTo } from "./body";
import { cleanName, longestTape, replayTrial } from "./core";

/** What a player sends after docking. */
interface Flown {
  /** Secret of the device; only its hash is kept. */
  key: string;
  name: string;
  /** The rules the flight was calculated with. */
  version: number;
  /** Everything the player did, base64. */
  tape: string;
}

const DAY = 86_400_000;
/** Places in the answer. */
const SHOWN = 20;
/** Most players on a board: enough for a day, and nobody can fill the storage. */
const MOST = 5000;
/** Pause between two flights of the same player, ms. */
const PAUSE = 2000;

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

/**
 * The board of one docking task (E-046). A time is never taken on trust: the core flies the
 * player's tape again and says how long it took. Forgotten after some days.
 */
export class Board extends DurableObject {
  private readonly sql = this.ctx.storage.sql;
  private readonly last = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql.exec("CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, name TEXT NOT NULL, steps INTEGER NOT NULL, at INTEGER NOT NULL)");
    // Names are kept no longer than anybody looks at them.
    void ctx.blockConcurrencyWhile(async () => {
      if (await ctx.storage.getAlarm() === null) await ctx.storage.setAlarm(Date.now() + 8 * DAY);
    });
  }

  /** The best times, and how many have flown. */
  list(me?: string) {
    const entries = this.sql.exec<{ id: string; name: string; steps: number }>(
      "SELECT id, name, steps FROM runs ORDER BY steps, at LIMIT ?", SHOWN).toArray();
    const { count } = this.sql.exec<{ count: number }>("SELECT count(*) AS count FROM runs").one();
    const own = me === undefined ? undefined
      : this.sql.exec<{ steps: number; at: number }>("SELECT steps, at FROM runs WHERE id = ?", me).toArray()[0];
    const place = own && 1 + this.sql.exec<{ n: number }>(
      "SELECT count(*) AS n FROM runs WHERE steps < ? OR (steps = ? AND at < ?)", own.steps, own.steps, own.at).one().n;
    return { count, entries: entries.map((e) => ({ name: e.name, steps: e.steps, me: e.id === me })), own: own && { steps: own.steps, place } };
  }

  /** Takes a flight if it can be flown again. */
  async enter(day: number, flown: Flown): Promise<{ steps: number } | "again" | "wrong" | "full"> {
    const id = await identity(flown.key);
    const now = Date.now();
    if (now - (this.last.get(id) ?? 0) < PAUSE) return "again";
    this.last.set(id, now);
    let tape: ArrayBuffer;
    try {
      tape = Uint8Array.from(atob(flown.tape), (c) => c.charCodeAt(0)).buffer;
    } catch {
      return "wrong";
    }
    const steps = replayTrial(day, tape);
    if (steps === undefined) return "wrong";
    const { count } = this.sql.exec<{ count: number }>("SELECT count(*) AS count FROM runs WHERE id <> ?", id).one();
    if (count >= MOST) return "full";
    this.sql.exec(
      `INSERT INTO runs VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET name = ?2,
       at = iif(?3 < steps, ?4, at), steps = min(steps, ?3)`, id, cleanName(flown.name), steps, now);
    return { steps };
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

/** What a player is called in the storage: does not lead back to the secret. */
async function identity(key: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`trial ${key}`))).slice(0, 32);
}

/** Today's task and yesterday's, for whoever flies at midnight. */
export const open = (day: number): boolean => {
  const today = Math.floor(Date.now() / DAY);
  return day === today || day === today - 1;
};

const sane = (x: unknown): x is Flown => {
  const f = x as Flown | null;
  return typeof f?.key === "string" && f.key.length >= 8 && f.key.length <= 40 && typeof f.name === "string"
    && typeof f.version === "number" && typeof f.tape === "string";
};

/** Answers `/trial/<day>`: GET or POST, both with the key of the player in the body or not at all. */
export async function trial(request: Request, day: number, boards: DurableObjectNamespace<Board>, version: number): Promise<Response> {
  const say = (body: object, status = 200) => Response.json(body, { status, headers: { "Access-Control-Allow-Origin": "*" } });
  if (!open(day)) return say({ error: "over" }, 404);
  const board = boards.get(boards.idFromName(String(day)), { locationHint: "weur" });
  if (request.method === "GET") return say(await board.list());
  if (request.method !== "POST") return say({ error: "method" }, 405);
  // As text/plain, so that the browser does not ask twice.
  const longest = Math.ceil(longestTape() * 4 / 3) + 1000;
  const body = await upTo(longest, request);
  if (body === undefined) return say({ error: "too long" }, 413);
  let flown: unknown;
  try {
    flown = JSON.parse(body);
  } catch {
    return say({ error: "not understood" }, 400);
  }
  if (!sane(flown)) return say({ error: "not understood" }, 400);
  const me = await identity(flown.key);
  // Only asking how it stands
  if (flown.tape === "") return say(await board.list(me));
  if (flown.version !== version) return say({ error: "version" }, 409);
  const result = await board.enter(day, flown);
  if (typeof result === "string") return say({ error: result }, result === "again" ? 429 : result === "full" ? 507 : 422);
  return say({ ...(await board.list(me)), flown: result.steps });
}
