// The way in. No game rules here: they live in the Rust core (E-041).
import { Board, trial } from "./board";
import { ROOM } from "./core";
import { Room } from "./room";

export { Board, Room };

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  BOARDS: DurableObjectNamespace<Board>;
}

/** Codes that can be read out loud: no 0/O, 1/I. */
export const CODE = /^[A-HJ-NP-Z2-9]{4,8}$/;

export default {
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const [, what, code] = new URL(request.url).pathname.split("/");
    if (what === "health") return Response.json({ ok: true, version: ROOM.version }, { headers: { "Access-Control-Allow-Origin": "*" } });
    if (what === "room" && CODE.test(code ?? "")) {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket expected", { status: 426 });
      // The hint counts only for the first call to a room: the players are in Europe.
      return env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: "weur" }).fetch(request);
    }
    if (what === "trial" && /^\d{5}$/.test(code ?? "")) return trial(request, Number(code), env.BOARDS, ROOM.version);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
