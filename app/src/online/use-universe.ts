// The universe on a page: how everything is right now, and the server asked now and then. That is
// a plain question; a page that only shows how things are must not hold a connection.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { UniverseGlance } from "@/core/room";
import type { SortieStation } from "@/core/sortie";

import { loadPlayer, universeUrl } from "./link";
import { type Open, UniverseSession } from "./session";
import { ask, at, storeUniverse, subscribeUniverse, type Universe, universe, unknownThere, withAnswer } from "./universe";

/** Between two questions while the page is open, ms. */
const AGAIN = 75_000;
/** Time to introduce a new ship to the server, ms. */
const MEET = 12_000;
/** Steps of a flight nobody looks at, s. */
const MOVE_S = 0.05;

/** `asking`: no answer yet; `off`: the server cannot be reached; `none`: it knows no such universe. */
export type Link = "asking" | "on" | "off" | "none";

/** The active universe as stored here. */
export const useStoredUniverse = (): Universe | undefined => useSyncExternalStore(subscribeUniverse, universe);

/** Goes on board and straight off again, so that the server and everybody else know of the ship. */
function introduce(u: Universe, me: UniverseGlance["ships"][number]): Promise<void> {
  return new Promise((done) => {
    const { key } = loadPlayer();
    const s = new UniverseSession(u.code, universeUrl(u.code), { key, name: me.name, model: me.model }, u.found);
    const over = () => {
      clearTimeout(late);
      s.onChange = () => {};
      s.leave();
      done();
    };
    const late = setTimeout(over, MEET);
    s.onChange = () => {
      if (s.line === "on" || s.line === "refused") over();
    };
  });
}

/** Brings the own ship to a berth of a station without going on board, for testing. `false`: the server was not reached,
 *  or the ship may not go right now, as when it is under fire. */
export function moveShip(u: Universe, station: SortieStation, open?: Open): Promise<boolean> {
  return new Promise((done) => {
    const s = new UniverseSession(u.code, universeUrl(u.code), { ...loadPlayer(), model: at(u, loadPlayer().key, Date.now() / 1000).ships.find((x) => x.own)!.model }, u.found, open);
    const there = () => s.ready && s.now.dockedAt === station;
    const over = () => {
      clearTimeout(late);
      clearInterval(clock);
      s.onChange = () => {};
      const { kept } = s;
      s.leave();
      const now = universe();
      if (kept && now?.code === u.code) storeUniverse({ ...now, own: kept, heard: Date.now() });
      done(there());
    };
    const late = setTimeout(over, MEET);
    let asked = 0;
    // Orders travel with the steps of the flight.
    const clock = setInterval(() => {
      if (s.line === "refused") return over();
      if (s.line !== "on" || !s.ready) return;
      if (there() && asked > 0) return over();
      if (asked++ % 20 === 0) s.travel(station);
      s.advance(MOVE_S);
    }, 1000 * MOVE_S);
  });
}

/** Everything in the universe the player is in, once a second, while `active`. */
export function useUniverse(active: boolean): { universe?: Universe; now?: UniverseGlance; link: Link; refresh: () => void } {
  const u = useStoredUniverse();
  const code = u?.code;
  const [link, setLink] = useState<Link>("asking");
  const [now, setNow] = useState<UniverseGlance>();
  const asking = useRef<string>(undefined);

  const refresh = useCallback(async () => {
    const before = universe();
    if (!before || asking.current === before.code) return;
    asking.current = before.code;
    const { key } = loadPlayer();
    /** The player may have gone elsewhere meanwhile. */
    const mine = () => universe()?.code === before.code;
    const take = async () => {
      const a = await ask(before.code, key);
      if (mine() && a.ships.length > 0) storeUniverse(withAnswer(universe()!, a, key, Date.now()));
      return a;
    };
    try {
      let a = await take();
      if (mine() && a.ships.length === 0 && !before.found) return setLink("none");
      if (mine() && unknownThere(a, key)) {
        await introduce(before, at(before, key, Date.now() / 1000).ships[0]);
        a = await take();
      }
      if (mine()) setLink(unknownThere(a, key) ? "off" : "on");
    } catch {
      if (mine()) setLink("off");
    } finally {
      asking.current = undefined;
    }
  }, []);

  useEffect(() => {
    setLink("asking");
    if (!active || code === undefined || typeof document === "undefined") return;
    void refresh();
    const seen = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const clock = setInterval(seen, AGAIN);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", seen);
    return () => {
      clearInterval(clock);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", seen);
    };
  }, [active, code, refresh]);

  useEffect(() => {
    if (!active) return;
    const look = () => setNow(u && at(u, loadPlayer().key, Date.now() / 1000));
    look();
    const clock = setInterval(look, 1000);
    return () => clearInterval(clock);
  }, [active, u]);

  return { universe: u, now: u && now, link, refresh: () => void refresh() };
}
