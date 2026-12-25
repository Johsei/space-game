// How many pictures a second the screen really gets, small in the corner (AP-44). On from the start while the game is
// being tested; "Bildrate" in the settings turns it off.
import { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";

import { rateTone } from "@/probe3d/quality";
import { colors, typeface } from "@/theme";

/** So often it is written anew, ms. */
const EVERY = 500;

const TONES = { good: colors.good, warn: colors.warn, bad: "#ff7a6b" };

export function FrameRate({ top, right }: { top: number; right: number }) {
  const [rate, setRate] = useState<number>();
  useEffect(() => {
    let from = performance.now();
    let pictures = 0;
    let next = requestAnimationFrame(function count(now) {
      next = requestAnimationFrame(count);
      pictures++;
      if (now - from < EVERY) return;
      setRate(Math.round((1000 * pictures) / (now - from)));
      from = now;
      pictures = 0;
    });
    return () => cancelAnimationFrame(next);
  }, []);
  if (rate === undefined) return null;
  return <Text style={[styles.rate, { top, right, color: TONES[rateTone(rate)] }]} pointerEvents="none" testID="frame-rate">{rate} FPS</Text>;
}

const styles = StyleSheet.create({
  rate: {
    position: "absolute", fontFamily: typeface, fontSize: 11, lineHeight: 13, fontWeight: "700", fontVariant: ["tabular-nums"],
    textShadowColor: "#000", textShadowRadius: 4,
  },
});
