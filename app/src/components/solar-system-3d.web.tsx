// The 3D view in the browser (AP-13): hosts the three.js renderer in a DOM element.
import { useEffect, useRef } from "react";

import { SCENE_COLORS } from "@/bodies";
import { dateToEt, etToDate } from "@/core";
import { orbitLines, ringRadii, sceneAt } from "@/core/scene";
import { pathOf, SortieBody, sortieScene } from "@/core/sortie";
import { stationOrbit } from "@/core/room";
import { homeOf, stationOf } from "@/flight/contacts";
import { duration, mapLength } from "@/flight/words";
import { loadPlayer } from "@/online/link";
import { around } from "@/online/universe";
import { loadSave } from "@/save";
import { SolarRenderer } from "@/scene3d/renderer";

import type { SolarSystem3DProps } from "./solar-system-3d";

export type { SolarSystem3DProps } from "./solar-system-3d";

/** A picture beside other things need not be smoother than this. */
const PICTURE_FPS = 30;

const glanceAt = (et: number, points = 0) => around(loadPlayer().key, etToDate(et).getTime() / 1000, points);

export function SolarSystem3D({ initialFocus, names, picture, flight, asleep, onReady, onFocus, onPick, onScale }: SolarSystem3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<SolarRenderer>(undefined);
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const more = useRef({ flight, onPick, onScale });
  more.current = { flight, onPick, onScale };

  useEffect(() => {
    // react-native-web renders a View as a div; its ref is that element.
    const el = host.current;
    if (!el) return;
    let r: SolarRenderer;
    try {
      r = new SolarRenderer(
        el,
        {
          textures: "/textures",
          starsUrl: "/stars-8m.bin",
          now: () => more.current.flight?.et ?? dateToEt(new Date()),
          // Both are read on each sample (once a second), so what happens elsewhere in the app
          // shows up here at once.
          sample: (et) => (flight ? sceneAt(et) : sceneAt(et, picture ? undefined : loadSave(), glanceAt(et))),
          live: flight && (() => more.current.flight!.now().near),
          orbits: (et) => orbitLines(et),
          ownOrbit: (et) => (flight ? more.current.flight!.orbit(240) : glanceAt(et, 240).ships.find((s) => s.own)?.orbit),
          stationPath: (key, et) => {
            const station = stationOf(key)!;
            return { body: homeOf(station) === SortieBody.Moon ? "moon" : "earth", path: stationOrbit(station, etToDate(et).getTime() / 1000, 160) };
          },
          path: (body, position, velocity) => pathOf(body === "moon" ? SortieBody.Moon : SortieBody.Earth, position, velocity, 160),
          burnHeightM: sortieScene().burnHeightM,
          length: mapLength,
          time: duration,
          sparing: flight !== undefined,
          rings: ringRadii(),
          names,
          colors: SCENE_COLORS,
          onFocus: (k) => onFocusRef.current?.(k),
          onPick: onPick && ((k) => more.current.onPick?.(k)),
          onScale: (rings, arrows) => more.current.onScale?.(rings, arrows),
          fps: picture && PICTURE_FPS,
          asleep,
        },
        initialFocus,
      );
    } catch (e) {
      // Without WebGL there is no picture; everything else on the page works.
      console.warn(e);
      return;
    }
    renderer.current = r;
    onReady?.(r);
    return () => {
      renderer.current = undefined;
      r.dispose();
    };
    // The renderer lives as long as the view; focus changes go through its methods.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shown = useRef(initialFocus);
  useEffect(() => {
    if (!picture || shown.current === picture.focus) return;
    shown.current = picture.focus;
    renderer.current?.setFocus(picture.focus);
  }, [picture?.focus]);
  const running = !asleep && (picture?.running ?? true);
  useEffect(() => renderer.current?.setRunning(running), [running]);
  useEffect(() => renderer.current?.setNames(names), [names]);

  // A plain DOM element: this file is only bundled for the web.
  return (
    <div
      ref={host}
      style={{ flex: 1, position: "relative", overflow: "hidden", display: "flex", minHeight: 0, pointerEvents: picture ? "none" : undefined }}
    />
  );
}
