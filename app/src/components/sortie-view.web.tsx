// The flight's picture in the browser with a canvas for marks and orbit over it.
import { type CSSProperties, useEffect, useRef } from "react";

import type { SortieRenderer } from "@/probe3d/sortie";

import type { SortieViewProps } from "./sortie-view";

export type { SortieViewProps } from "./sortie-view";

const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

export function SortieView(props: SortieViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const renderer = useRef<SortieRenderer>(undefined);

  useEffect(() => {
    let gone = false;
    import("@/probe3d/sortie").then(async (m) => {
      if (gone || !host.current || !overlay.current) return;
      const p = latest.current;
      const r = new m.SortieRenderer(host.current, {
        textures: "/textures", quality: p.quality, full: p.full, profile: p.profile, light: p.light,
        session: p.session, overlay: overlay.current, forceWebGL: false,
        onInfo: () => {},
        onProblem: (t, fatal) => latest.current.onProblem(t, fatal),
        onLost: () => latest.current.onLost(),
        onStrain: (hopeless) => latest.current.onStrain(hopeless),
        onFrame: (_, e) => latest.current.onFrame(e),
        onLook: (moved) => latest.current.onLook(moved),
        onScope: (long) => latest.current.onScope(long),
      });
      renderer.current = r;
      r.setCamera(latest.current.camera);
      r.setFree(latest.current.free);
      r.setScope(latest.current.scope);
      r.setCover(latest.current.cover);
      r.setBow(latest.current.bow);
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
  const { session, light, camera, free, map, scope, cover, bow, profile } = props;
  useEffect(() => renderer.current?.adopt(profile), [profile?.scale, profile?.bare]);
  useEffect(() => renderer.current?.setSession(session, light), [session, light]);
  useEffect(() => renderer.current?.setCamera(camera), [camera]);
  useEffect(() => renderer.current?.setFree(free), [free]);
  useEffect(() => renderer.current?.setMap(map), [map]);
  useEffect(() => renderer.current?.setCover(cover), [cover?.right, cover?.bottom]);
  useEffect(() => renderer.current?.setScope(scope), [scope?.x, scope?.y, scope?.size, scope?.zoom, scope?.axes]);

  useEffect(() => renderer.current?.setBow(bow), [bow?.x, bow?.y, bow?.width, bow?.height]);

  return (
    <div style={{ ...FILL, overflow: "hidden" }}>
      <div ref={host} style={FILL} data-testid="flight-canvas" />
      <canvas ref={overlay} style={{ ...FILL, pointerEvents: "none" }} />
    </div>
  );
}
