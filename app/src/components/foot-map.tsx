// Fallback outside the browser: the map on foot is drawn on a canvas.
import type { Flight } from "@/flight/flight";

export interface FootMapProps {
  session: Flight;
  /** Size of the plate, px, folded. */
  wide: boolean;
}

export function FootMapView(_: FootMapProps) {
  return null;
}
