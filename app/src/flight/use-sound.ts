// The sound of a flight: it may only start from a tap.
import { useEffect, useRef, useState } from "react";

import { CombatSound } from "@/combat/sound";
import type { CombatEvent } from "@/core/combat";

import type { Flight } from "./flight";

export interface FlightSound {
  on: boolean;
  /** Call this in the handler of a tap. */
  wake(): void;
  toggle(): void;
  update(session: Flight, events: readonly CombatEvent[]): void;
}

export function useFlightSound(visible: boolean): FlightSound {
  const audio = useRef<CombatSound>(undefined);
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!visible || typeof window === "undefined") return;
    const touched = () => audio.current?.resume();
    window.addEventListener("pointerup", touched);
    window.addEventListener("keydown", touched);
    return () => {
      window.removeEventListener("pointerup", touched);
      window.removeEventListener("keydown", touched);
      audio.current?.dispose();
      audio.current = undefined;
    };
  }, [visible]);
  return {
    on,
    wake() {
      try {
        audio.current ??= new CombatSound();
      } catch {
        // No sound here; the flight works without.
      }
    },
    toggle() {
      setOn(!on);
      audio.current?.setOn(!on);
    },
    update: (session, events) => {
      const sound = audio.current;
      if (!sound) return;
      sound.update(session.view, events, session.running && session.warp === 1);
      sound.boarders(session.running && session.warp === 1 ? session.boarders : undefined);
      const { foot, boats } = session.now;
      const here = foot.ride?.on ?? foot.places[0]?.ship;
      sound.onFoot(foot, session.shots, session.running && boats.some((b) => !b.flying && b.on === here && b.burnt > 0 && b.burnt < 1));
    },
  };
}
