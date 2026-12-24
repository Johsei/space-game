// The fight's picture in the browser with a canvas for the marks over it.
import { type CSSProperties, useEffect, useRef } from "react";

import type { CombatRenderer } from "@/probe3d/combat";

import type { CombatViewProps } from "./combat-view";

export type { CombatViewProps } from "./combat-view";

const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

export function CombatView(props: CombatViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const renderer = useRef<CombatRenderer>(undefined);

  useEffect(() => {
    let gone = false;
    import("@/probe3d/combat").then(async (m) => {
      if (gone || !host.current || !overlay.current) return;
      const p = latest.current;
      const r = new m.CombatRenderer(host.current, {
        textures: "/textures", starsUrl: "/stars.bin", shipName: p.shipName, quality: p.quality, light: p.light,
        session: p.session, overlay: overlay.current, forceWebGL: false,
        onInfo: () => {},
        onProblem: (t, fatal) => latest.current.onProblem(t, fatal),
        onLost: () => latest.current.onLost(),
        onFrame: (v, e) => latest.current.onFrame(v, e),
      });
      renderer.current = r;
      r.setScope(latest.current.scope);
      await r.ready();
      if (!gone) latest.current.onReady();
    }).catch((e: unknown) => {
      if (!gone) latest.current.onProblem(`Die Grafik startet nicht: ${String(e)}`, true);
    });
    return () => {
      gone = true;
      renderer.current?.dispose();
      renderer.current = undefined;
    };
  }, []);
  useEffect(() => renderer.current?.setLight(props.light), [props.light]);
  useEffect(() => renderer.current?.setScope(props.scope), [props.scope?.x, props.scope?.y, props.scope?.size, props.scope?.zoom, props.scope?.axes]);

  return (
    <div style={{ ...FILL, overflow: "hidden" }}>
      <div ref={host} style={FILL} data-testid="combat-canvas" />
      <canvas ref={overlay} style={{ ...FILL, pointerEvents: "none" }} />
    </div>
  );
}
