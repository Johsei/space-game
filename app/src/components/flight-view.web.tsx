// The flight mode's picture in the browser, with the marks on target and direction of motion.
// The marks move with every picture, so they are set directly and not through React.
import { type CSSProperties, useEffect, useRef } from "react";

import type { FlightRenderer, Mark } from "@/probe3d/flight";
import { colors } from "@/theme";

import type { FlightViewProps } from "./flight-view";

export type { FlightViewProps } from "./flight-view";

const MARK: CSSProperties = { position: "absolute", left: 0, top: 0, pointerEvents: "none", visibility: "hidden" };

export function FlightView(props: FlightViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const motion = useRef<HTMLDivElement>(null);
  const renderer = useRef<FlightRenderer>(undefined);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let gone = false;
    const place = (el: HTMLDivElement | null, m: Mark | undefined) => {
      if (!el) return;
      el.style.visibility = m ? "visible" : "hidden";
      if (!m) return;
      el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
      el.style.opacity = m.inside ? "1" : "0.6";
    };
    import("@/probe3d/flight").then(
      async (m) => {
        if (gone || !host.current) return;
        const p = latest.current;
        const r = new m.FlightRenderer(host.current, {
          textures: "/textures",
          starsUrl: "/stars.bin",
          shipName: p.shipName,
          quality: p.quality,
          light: p.light,
          session: p.session,
          forceWebGL: false,
          onInfo: (i) => latest.current.onInfo(i),
          onProblem: (t, fatal) => latest.current.onProblem(t, fatal),
          onLook: (moved) => latest.current.onLook(moved),
          onMarks: (t, v) => {
            latest.current.onFrame();
            place(target.current, t);
            place(motion.current, v?.inside ? v : undefined);
          },
        });
        renderer.current = r;
        r.setCamera(latest.current.camera);
        r.setScope(latest.current.scope);
        await r.ready();
        if (!gone) latest.current.onReady(r);
      },
      (e: unknown) => {
        if (!gone) latest.current.onProblem(`Der Flugmodus lädt nicht: ${String(e)}`, true);
      },
    );
    return () => {
      gone = true;
      renderer.current?.dispose();
      renderer.current = undefined;
    };
    // Quality and session are fixed for the renderer's life; the screen mounts a new one.
  }, []);
  useEffect(() => renderer.current?.setCamera(props.camera), [props.camera]);
  useEffect(() => renderer.current?.setLight(props.light), [props.light]);
  useEffect(() => renderer.current?.setScope(props.scope), [props.scope?.x, props.scope?.y, props.scope?.size]);

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      <div ref={motion} style={MARK}>
        <svg width="34" height="34" viewBox="-17 -17 34 34" style={{ position: "absolute", left: -17, top: -17 }}>
          <g fill="none" stroke={colors.good} strokeWidth="1.8" style={{ filter: "drop-shadow(0 0 2px #000)" }}>
            <circle r="6" />
            <path d="M-15 0H-6M6 0H15M0-15V-6" />
          </g>
        </svg>
      </div>
      <div ref={target} style={MARK}>
        <svg width="40" height="40" viewBox="-20 -20 40 40" style={{ position: "absolute", left: -20, top: -20 }}>
          <path d="M-14-7V-14H-7M7-14H14V-7M14 7V14H7M-7 14H-14V7" fill="none" stroke={colors.sun} strokeWidth="2"
            style={{ filter: "drop-shadow(0 0 2px #000)" }} />
        </svg>
        <span style={{
          position: "absolute", top: 18, left: -70, width: 140, textAlign: "center", color: colors.sun,
          font: "600 12px system-ui, -apple-system, sans-serif", textShadow: "0 0 5px #000, 0 0 2px #000",
        }}>{props.targetLabel}</span>
      </div>
    </div>
  );
}
