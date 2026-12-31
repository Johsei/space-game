// The sound of a flight: it may only start from a tap.
import { useEffect, useRef, useState } from "react";

import { Hearing } from "@/combat/hearing";
import { FlightSound as Loudspeaker } from "@/combat/sound";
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
  const audio = useRef<Loudspeaker>(undefined);
  const ears = useRef<{ of: Flight; hearing: Hearing; at: number }>(undefined);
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
        if (audio.current) return;
        audio.current = new Loudspeaker();
        audio.current.setOn(on);
      } catch {
        // No sound here; the flight works without.
      }
    },
    toggle() {
      setOn(!on);
      audio.current?.setOn(!on);
    },
    update: (session, events) => {
      const now = performance.now();
      if (ears.current?.of !== session) ears.current = { of: session, hearing: new Hearing(), at: now };
      const { hearing, at } = ears.current;
      ears.current.at = now;
      // Also without sound, or everything that has changed meanwhile would be heard at once.
      const heard = hearing.hear(session, events, Math.min(0.1, (now - at) / 1000));
      audio.current?.update(heard);
    },
  };
}
