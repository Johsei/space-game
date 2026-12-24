// The cockpit's picture in the browser.
import { useEffect, useRef } from "react";

import { chartPlaces, chartRouteOf, chartShip, contactsOf, Phase, placeKey, type RouteChartPoint, type SaveGame, viewAtEt } from "@/core/game";
import { sceneAt } from "@/core/scene";
import { distance } from "@/format";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import type { ChartData, CockpitRenderer } from "@/probe3d/cockpit";

import type { CockpitViewProps } from "./cockpit-view";

export type { CockpitViewProps } from "./cockpit-view";

/** The hologram's content: the core's chart of the region at `et`. */
function chartOf(save: SaveGame, et: number, routes: { key: number; route: RouteChartPoint[] }): ChartData | undefined {
  const r = viewAtEt(save, et);
  if (!r.ok) return undefined;
  const { voyage, dockedAt, accepted } = r.view;
  const key = voyage?.departEt ?? 0;
  if (routes.key !== key) {
    routes.key = key;
    routes.route = voyage ? chartRouteOf(save, 160) : [];
  }
  const goal = voyage?.destination ?? accepted?.destination;
  return {
    places: chartPlaces(et),
    ship: chartShip(r.view),
    route: voyage ? routes.route : [],
    contacts: contactsOf(save, r.view).filter((c) => c.dockedAt === undefined).map((c) => c.chart),
    destination: goal === undefined ? undefined : placeKey(goal),
    docked: dockedAt === undefined ? undefined : placeKey(dockedAt),
  };
}

export function CockpitView(props: CockpitViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<CockpitRenderer>(undefined);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let gone = false;
    const routes = { key: -1, route: [] as RouteChartPoint[] };
    import("@/probe3d/cockpit").then(
      async (m) => {
        if (gone || !host.current) return;
        const r = new m.CockpitRenderer(host.current, {
          textures: "/textures",
          starsUrl: "/stars.bin",
          quality: latest.current.quality,
          forceWebGL: false,
          et: () => latest.current.et(),
          sample: (et) => sceneAt(et, latest.current.save),
          chart: (et) => chartOf(latest.current.save, et, routes),
          burning: (p) => p.phase === Phase.Burn || p.phase === Phase.Braking,
          placeNames: PLACE_SHORT_BY_KEY,
          words: distance,
          onAct: (a) => latest.current.onAct(a),
          onLook: (k) => latest.current.onLook(k),
          onInfo: (i) => latest.current.onInfo(i),
          onProblem: (t, fatal) => latest.current.onProblem(t, fatal),
          onLost: () => latest.current.onLost(),
          onStrain: (hopeless) => latest.current.onStrain(hopeless),
        });
        renderer.current = r;
        r.setData(latest.current.data);
        r.setDimmed(latest.current.dimmed);
        await r.ready();
        if (!gone) latest.current.onReady(r);
      },
      (e: unknown) => {
        if (!gone) latest.current.onProblem(`Das Cockpit lädt nicht: ${String(e)}`, true);
      },
    );
    return () => {
      gone = true;
      renderer.current?.dispose();
      renderer.current = undefined;
    };
    // The renderer lives as long as the view; the screen mounts a new one for other quality.
  }, []);
  useEffect(() => renderer.current?.setData(props.data), [props.data]);
  useEffect(() => renderer.current?.setDimmed(props.dimmed), [props.dimmed]);

  return <div ref={host} style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }} />;
}
