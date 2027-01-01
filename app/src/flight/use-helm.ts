// What fight and flight share on the screen: the player's choices, the lever, keys and gamepad.
import { useEffect, useRef, useState } from "react";

import { combatKeys, combatPad, isCombatKey, leverKeys } from "@/combat/keys";
import { type CombatInput, IDLE } from "@/combat/session";
import { cruiseSpeed, type HelmRules } from "@/core/combat";
import type { ScopeSpot } from "@/probe3d/scope";

import { DEFAULT_SETUP, type HelmSetup, loadSetup, rulesOf, storeSetup } from "./setup";
import { pace } from "./words";

interface Flown {
  rules: HelmRules;
  paused: boolean;
  readonly running: boolean;
  /** Nobody steers by hand now. */
  readonly carried: boolean;
  /** The ship is coming to rest by itself. */
  readonly stopping: boolean;
  setInput(source: string, input: CombatInput): void;
  /** Ends whatever the ship does by itself. */
  takeOver(): void;
}

export function useHelm(session: Flown, visible: boolean, onKey?: (code: string) => boolean) {
  const [setup, setSetup] = useState(loadSetup);
  const [menu, setMenu] = useState(false);
  const [throttle, setThrottle] = useState(0);
  const touch = useRef<CombatInput>(IDLE);
  const keys = useRef(new Set<string>());
  const last = useRef(0);
  /** How thrust was given before the assistant took over. */
  const byHand = useRef(setup.control === "assist" ? DEFAULT_SETUP.control : setup.control);
  const lever = setup.control !== "assist";
  session.rules = rulesOf(setup);
  session.paused = menu;
  const latest = useRef({ lever, throttle, onKey });
  latest.current = { lever, throttle, onKey };

  useEffect(() => {
    if (!visible || typeof window === "undefined") return;
    const held = keys.current;
    const send = () => session.setInput("keys", combatKeys(held, latest.current.lever));
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLButtonElement) return;
      if (!e.repeat && latest.current.onKey?.(e.code)) {
        e.preventDefault();
        return;
      }
      if (!isCombatKey(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      held.add(e.code);
      send();
    };
    const up = (e: KeyboardEvent) => {
      if (held.delete(e.code)) send();
    };
    const clear = () => {
      held.clear();
      send();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [visible, session]);

  const thumbs = (part: Partial<CombatInput>) => {
    touch.current = { ...touch.current, ...part };
    session.setInput("touch", touch.current);
  };

  const setLever = (x: number) => {
    latest.current.throttle = x;
    setThrottle(x);
    thumbs({ throttle: x });
  };

  /** Pressed once, the ship comes to rest by itself; pressed again, it does not. */
  const stop = (down: boolean) => {
    if (down && !session.stopping) setLever(0);
    thumbs({ stop: down });
  };

  const change = (next: HelmSetup) => {
    storeSetup(next);
    setSetup(next);
    if (next.control === "assist") setLever(0);
    else byHand.current = next.control;
    // A thumb that was held while its control vanished must not push on.
    touch.current = { ...IDLE, throttle: next.control !== "assist" ? latest.current.throttle : 0 };
    session.setInput("touch", touch.current);
  };

  /** A finger on the lever: it takes over where it finds it, also at off, and also from the assistant. */
  const grab = (x: number) => {
    session.takeOver();
    if (!lever) change({ ...setup, control: byHand.current });
    setLever(x);
  };

  /** Where the player looks from, and how. Changes nothing about what the hands are doing. */
  const look = (part: Partial<Pick<HelmSetup, "view" | "cameraFree">>) => {
    const next = { ...setup, ...part };
    storeSetup(next);
    setSetup(next);
  };

  /** Once per picture: gamepad, and the keys that move the lever. */
  const poll = (now: number) => {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
    if (pad) session.setInput("gamepad", combatPad(pad, latest.current.lever));
    const passed = Math.min(0.1, (now - last.current) / 1000);
    last.current = now;
    const way = latest.current.lever ? leverKeys(keys.current) : 0;
    // Whoever takes over again starts with the engine off.
    if (session.stopping && latest.current.throttle > 0) setLever(0);
    if (way && session.running && !session.carried) setLever(Math.max(0, Math.min(1, latest.current.throttle + way * passed * 0.9)));
  };

  return { setup, change, look, menu, setMenu, lever, throttle, setLever, grab, stop, thumbs, poll };
}

/** On the lever: the speed asked for, or how hard the main engine pushes. */
export function leverNote(setup: HelmSetup, throttle: number, engineMPerS2: number, auto: boolean): string {
  if (setup.control === "cruise" && !auto) return pace(cruiseSpeed(throttle)).replace(/,\d+ m/, " m");
  return `${(engineMPerS2 / 9.80665).toFixed(1).replace(".", ",")} g`;
}

/** Where the hologram map on the screen; undefined when switched off. */
export function scopeSpot(setup: HelmSetup, width: number, height: number, insets: { top: number; bottom: number; left: number; right: number },
  zoom: number): ScopeSpot | undefined {
  if (setup.holo === "off") return undefined;
  const size = setup.holo === "large" ? Math.min(260, width * 0.54, height * 0.6) : Math.min(180, width * 0.4, height * 0.42);
  const x = setup.holoPlace === "bottom" ? width / 2 : setup.holoPlace === "left" ? size / 2 + 8 + insets.left
    : width - size / 2 - 8 - insets.right;
  const y = setup.holoPlace === "bottom" ? height - insets.bottom - (width > height ? 84 : 256) - size / 2 : insets.top + 8 + size / 2;
  return { size, x, y, zoom, axes: setup.holoAxes };
}
