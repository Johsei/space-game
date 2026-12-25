import { DurableObject } from "cloudflare:workers";
import { upTo } from "./body";

const DAY = 86_400_000;
/** Reports that are kept; the oldest makes room, unless all of them are from today. */
const KEPT = 100;
const SHOWN = 20;
/** Longest report as text. */
const LONGEST = 24_000;
const PAUSE = 2000;

/**
 * What test flights have measured on real phones (AP-44, docs/LEISTUNG.md), for whoever works on the speed of the
 * pictures. Anybody can send something here and anybody can read it.
 */
export class Lab extends DurableObject {
  private readonly sql = this.ctx.storage.sql;
  private last = 0;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    this.sql.exec("CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL)");
  }

  /** The newest first. */
  list(n: number): { at: number; report: unknown }[] {
    return this.sql.exec<{ at: number; body: string }>("SELECT at, body FROM reports ORDER BY id DESC LIMIT ?", Math.min(KEPT, Math.max(1, n)))
      .toArray().map(({ at, body }) => ({ at, report: JSON.parse(body) as unknown }));
  }

  take(body: string): "taken" | "again" | "full" {
    const now = Date.now();
    if (now - this.last < PAUSE) return "again";
    const oldest = this.sql.exec<{ at: number }>("SELECT at FROM reports ORDER BY id DESC LIMIT 1 OFFSET ?", KEPT - 1).toArray()[0];
    if (oldest && now - oldest.at < DAY) return "full";
    this.last = now;
    const { id } = this.sql.exec<{ id: number }>("INSERT INTO reports (at, body) VALUES (?, ?) RETURNING id", now, body).one();
    this.sql.exec("DELETE FROM reports WHERE id <= ?", id - KEPT);
    return "taken";
  }
}

/** Numbers and short names without a space, however they are nested. Nothing else gets in: what is kept here is read by
 *  people and by agents, and must not be able to say anything to them. */
export function plain(x: unknown, depth = 0): boolean {
  if (typeof x === "number" || typeof x === "boolean" || x === null) return true;
  if (typeof x === "string") return NAME.test(x);
  if (typeof x !== "object" || depth > 5) return false;
  return Array.isArray(x) ? x.every((y) => plain(y, depth + 1))
    : Object.entries(x as object).every(([k, y]) => NAME.test(k) && plain(y, depth + 1));
}
const NAME = /^[A-Za-z0-9._-]{1,24}$/;

/** Answers `/lab`: GET for the latest reports (`?n=`), POST to add one. */
export async function lab(request: Request, labs: DurableObjectNamespace<Lab>): Promise<Response> {
  const say = (body: object, status = 200) => Response.json(body, { status, headers: { "Access-Control-Allow-Origin": "*" } });
  const it = labs.get(labs.idFromName("lab"), { locationHint: "weur" });
  if (request.method === "GET") return say({ reports: await it.list(Number(new URL(request.url).searchParams.get("n")) || SHOWN) });
  if (request.method !== "POST") return say({ error: "method" }, 405);
  const body = await upTo(LONGEST, request);
  if (body === undefined) return say({ error: "too long" }, 413);
  let report: unknown;
  try {
    report = JSON.parse(body);
  } catch {
    return say({ error: "not understood" }, 400);
  }
  if (typeof report !== "object" || report === null || Array.isArray(report) || !plain(report)) return say({ error: "not understood" }, 400);
  const result = await it.take(JSON.stringify(report));
  return result === "taken" ? say({ ok: true }) : say({ error: result }, result === "again" ? 429 : 507);
}
