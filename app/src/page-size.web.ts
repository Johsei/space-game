// How large the page really is: measured at what is drawn. `useWindowDimensions` asks `visualViewport` instead. On an iPhone
// that was nearly 0 high once, and no event ever put it right: the lever and the hologram had no height, while everything
// that hangs on the page itself was in its place (Jojo's phone, 26.12.2026).
import { useSyncExternalStore } from "react";

interface Size { width: number; height: number }

let now: Size = { width: 0, height: 0 };
let watch: ResizeObserver | undefined;
const heard = new Set<() => void>();

const page = () => document.getElementById("root") ?? document.documentElement;

function measure(): void {
  const { clientWidth: width, clientHeight: height } = page();
  if (width === 0 || height === 0 || (width === now.width && height === now.height)) return;
  now = { width, height };
  for (const tell of heard) tell();
}

function listen(tell: () => void): () => void {
  heard.add(tell);
  if (!watch) {
    watch = new ResizeObserver(measure);
    watch.observe(page());
  }
  return () => void heard.delete(tell);
}

function size(): Size {
  if (now.width === 0) measure();
  return now;
}

export function usePageSize(): Size {
  return useSyncExternalStore(listen, size, () => now);
}
