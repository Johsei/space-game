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
  useEffect(() => () => {
    audio.current?.dispose();
    audio.current = undefined;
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
    update: (session, events) => audio.current?.update(session.view, events, session.running && session.warp === 1),
  };
}
