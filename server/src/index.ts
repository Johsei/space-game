// The way in. No game rules here: they live in the Rust core (E-041).
import { Board, trial } from "./board";
import { ROOM } from "./core";
import { Lab, lab } from "./lab";
import { Room } from "./room";
import { Universe } from "./universe";

export { Board, Lab, Room, Universe };

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  BOARDS: DurableObjectNamespace<Board>;
  LABS: DurableObjectNamespace<Lab>;
  UNIVERSES: DurableObjectNamespace<Universe>;
}

/** Codes that can be read out loud: no 0/O, 1/I. */
export const CODE = /^[A-HJ-NP-Z2-9]{4,8}$/;
/** Whoever has the code of a universe gets in, so it must be long enough that nobody guesses it. */
export const UNIVERSE = /^[A-HJ-NP-Z2-9]{8}$/;

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const [, what, code] = new URL(request.url).pathname.split("/");
    if (what === "health") return Response.json({ ok: true, version: ROOM.version }, { headers: { "Access-Control-Allow-Origin": "*" } });
    const world = what === "room" && CODE.test(code ?? "") ? env.ROOMS
      : what === "universe" && UNIVERSE.test(code ?? "") ? env.UNIVERSES : undefined;
    // A browser asks first whether it may send the key. That need not wake anybody.
    if (world === env.UNIVERSES && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "86400" } });
    }
    if (world) {
      if (world === env.ROOMS && request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket expected", { status: 426 });
      // The hint counts only for the first call to a world: the players are in Europe.
      return world.get(world.idFromName(code), { locationHint: "weur" }).fetch(request);
    }
    if (what === "trial" && /^\d{5}$/.test(code ?? "")) return trial(request, Number(code), env.BOARDS, ROOM.version);
    if (what === "lab" && code === undefined) return lab(request, env.LABS);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
