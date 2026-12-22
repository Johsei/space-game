// The graphics probe in the browser (AP-11a). The renderer with three.js' WebGPU build is
// loaded on demand, so the rest of the app does not carry it. A new quality or backend means a
// new renderer: mount this component again with another `key`.
import { useEffect, useRef } from "react";

import type { ProbeRenderer } from "@/probe3d/renderer";

import type { GraphicsProbeProps } from "./graphics-probe";

export type { GraphicsProbeProps } from "./graphics-probe";

export function GraphicsProbe({ quality, forceWebGL, shipName, onReady, onInfo, onProblem }: GraphicsProbeProps) {
  const host = useRef<HTMLDivElement>(null);
  const calls = useRef({ onReady, onInfo, onProblem });
  calls.current = { onReady, onInfo, onProblem };

  useEffect(() => {
    let gone = false;
    let renderer: ProbeRenderer | undefined;
    import("@/probe3d/renderer").then(
      async (m) => {
        if (gone || !host.current) return;
        const r = new m.ProbeRenderer(host.current, {
          textures: "/textures",
          starsUrl: "/stars.bin",
          shipName,
          quality,
          forceWebGL,
          onInfo: (i) => calls.current.onInfo(i),
          onProblem: (t, fatal) => calls.current.onProblem(t, fatal),
        });
        renderer = r;
        await r.ready();
        if (!gone) calls.current.onReady(r);
      },
      (e: unknown) => {
        if (!gone) calls.current.onProblem(`Die Grafikprobe lädt nicht: ${String(e)}`, true);
      },
    );
    return () => {
      gone = true;
      renderer?.dispose();
    };
    // Everything the renderer depends on is fixed for its life, see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }} />;
}
