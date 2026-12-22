// The 3D view in the browser (AP-13): hosts the three.js renderer in a DOM element.
import { useEffect, useRef } from "react";

import { SCENE_COLORS } from "@/bodies";
import { dateToEt } from "@/core";
import { orbitLines, ringRadii, sceneAt } from "@/core/scene";
import { loadSave } from "@/save";
import { SolarRenderer } from "@/scene3d/renderer";

import type { SolarSystem3DProps } from "./solar-system-3d";

export type { SolarSystem3DProps } from "./solar-system-3d";

export function SolarSystem3D({ initialFocus, names, onReady, onFocus }: SolarSystem3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;

  useEffect(() => {
    // react-native-web renders a View as a div; its ref is that element.
    const el = host.current;
    if (!el) return;
    const renderer = new SolarRenderer(
      el,
      {
        textures: "/textures",
        starsUrl: "/stars.bin",
        now: () => dateToEt(new Date()),
        // The save game is read on each sample (once a second), so a voyage started on the
        // bridge shows up here at once.
        sample: (et) => sceneAt(et, loadSave()),
        orbits: (et) => orbitLines(et),
        rings: ringRadii(),
        names,
        colors: SCENE_COLORS,
        onFocus: (k) => onFocusRef.current?.(k),
      },
      initialFocus,
    );
    onReady?.(renderer);
    return () => renderer.dispose();
    // The renderer lives as long as the view; focus changes go through its methods.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A plain DOM element: this file is only bundled for the web.
  return (
    <div
      ref={host}
      style={{ flex: 1, position: "relative", overflow: "hidden", display: "flex", minHeight: 0 }}
    />
  );
}
