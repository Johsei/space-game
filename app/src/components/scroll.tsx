// A list that can be longer than its place. Buttons in it wait until the finger lifts, see `Scrolled`.
import { ScrollView, type ScrollViewProps } from "react-native";

import { Scrolled } from "@/components/touch-controls";

export function Scroll(p: ScrollViewProps) {
  return <Scrolled value><ScrollView {...p} /></Scrolled>;
}
