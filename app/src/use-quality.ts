// How finely the pictures are drawn: as the player has chosen, or by itself the best this device
// keeps up with (AP-34).
import { useEffect, useState } from "react";

import { below, bestQuality, levelFor, type QualityKey } from "@/probe3d/quality";
import { loadSettings, storeSettings } from "@/save";

export interface Graphics {
  /** What is drawn now. */
  quality: QualityKey;
  /** The player's choice; undefined = by itself. */
  chosen?: QualityKey;
  choose: (q: QualityKey | undefined) => void;
  /** For `onStrain` of a picture. */
  strained: (hopeless: boolean) => void;
}

const browser = (typeof navigator === "undefined" ? {} : navigator) as { userAgent?: string; gpu?: { requestAdapter(): Promise<unknown> } };
let webgpu = browser.gpu !== undefined;
/** Many phones know the interface but have no graphics chip that goes with it. */
const asked = browser.gpu?.requestAdapter().then((chip) => void (webgpu = Boolean(chip)), () => void (webgpu = false));

const now = () => {
  const { graphics, graphicsHeld } = loadSettings();
  return { chosen: graphics, level: levelFor(graphics, graphicsHeld, bestQuality(webgpu, /Android/i.test(browser.userAgent ?? ""))) };
};

/** `busy`: a new picture takes a moment to build, so a level that turns out to be too much is only
 *  left when there is time for it, unless nobody can fly with it. */
export function useQuality(busy: boolean): Graphics {
  const [state, setState] = useState(now);
  const [drawn, setDrawn] = useState(state.level);
  useEffect(() => void asked?.then(() => setState(now())), []);
  useEffect(() => {
    if (!busy) setDrawn(state.level);
  }, [busy, state.level]);
  return {
    quality: drawn,
    chosen: state.chosen,
    choose: (graphics) => {
      // Whoever asks for "by itself" gets a new try at the best level.
      storeSettings({ ...loadSettings(), graphics, graphicsHeld: undefined });
      const next = now();
      setState(next);
      setDrawn(next.level);
    },
    strained: (hopeless) => {
      const s = loadSettings();
      if (s.graphics !== undefined) return;
      storeSettings({ ...s, graphicsHeld: below(drawn) });
      const next = now();
      setState(next);
      if (hopeless) setDrawn(next.level);
    },
  };
}
