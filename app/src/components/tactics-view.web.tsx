// The hologram of the fight over long distances with a canvas for the words over it.
import { type CSSProperties, useEffect, useRef } from "react";

import type { TacticsRenderer } from "@/probe3d/tactics";

import type { TacticsViewProps } from "./tactics-view";

export type { TacticsViewProps } from "./tactics-view";

const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

export function TacticsMap(props: TacticsViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const renderer = useRef<TacticsRenderer>(undefined);

  useEffect(() => {
    let gone = false;
    import("@/probe3d/tactics").then(async (m) => {
      if (gone || !host.current || !overlay.current) return;
      const p = latest.current;
      const r = new m.TacticsRenderer(host.current, {
        session: p.session, quality: p.quality, full: p.full, overlay: overlay.current, forceWebGL: false,
        onInfo: () => {},
        onProblem: (t, fatal) => latest.current.onProblem(t, fatal),
        onLost: () => latest.current.onLost(),
        onFrame: () => latest.current.onFrame(),
        onTap: (at) => latest.current.onTap(at),
        onMoved: (moved) => latest.current.onMoved(moved),
      });
      renderer.current = r;
      r.setMargins(latest.current.margins);
      await r.ready();
      if (!gone) latest.current.onReady(r);
    }).catch((e: unknown) => {
      if (!gone) latest.current.onProblem(`Die Grafik startet nicht: ${String(e)}`, true);
    });
    return () => {
      gone = true;
      renderer.current?.dispose();
      renderer.current = undefined;
    };
  }, []);
  const { top, bottom, right } = props.margins;
  useEffect(() => renderer.current?.setMargins({ top, bottom, right }), [top, bottom, right]);

  return (
    <div style={{ ...FILL, overflow: "hidden" }}>
      <div ref={host} style={FILL} data-testid="tactics-canvas" />
      <canvas ref={overlay} style={{ ...FILL, pointerEvents: "none" }} />
    </div>
  );
}
