// How finely the pictures are drawn: as the player has chosen, or by itself the best this device
// keeps up with (AP-34).
import { useEffect, useRef, useState } from "react";

import { below, bestQuality, levelFor, Losses, type QualityKey, stillHeld } from "@/probe3d/quality";
import { loadSettings, storeSettings } from "@/save";

export interface Graphics {
  /** What is drawn now. */
  quality: QualityKey;
  /** Changes whenever the picture has to be built anew: the `key` of whatever draws it. */
  picture: string;
  /** The player's choice; undefined = by itself. */
  chosen?: QualityKey;
  choose: (q: QualityKey | undefined) => void;
  /** For `onStrain` of a picture. */
  strained: (hopeless: boolean) => void;
  /** For `onLost` of a picture. */
  lost: () => boolean;
}

const browser = (typeof navigator === "undefined" ? {} : navigator) as { userAgent?: string; gpu?: { requestAdapter(): Promise<unknown> } };
let webgpu = browser.gpu !== undefined;
/** Many phones know the interface but have no graphics chip that goes with it. */
const asked = browser.gpu?.requestAdapter().then((chip) => void (webgpu = Boolean(chip)), () => void (webgpu = false));

const now = () => {
  const { graphics, graphicsLimit } = loadSettings();
  return { chosen: graphics, level: levelFor(graphics, stillHeld(graphicsLimit, Date.now()), bestQuality(webgpu, /Android/i.test(browser.userAgent ?? ""))) };
};

/** `busy`: a new picture takes a moment to build, so a level that turns out to be too much is only
 *  left when there is time for it, unless nobody can fly with it. */
export function useQuality(busy: boolean): Graphics {
  const [state, setState] = useState(now);
  const [drawn, setDrawn] = useState(state.level);
  const [built, setBuilt] = useState(0);
  const losses = useRef(new Losses());
  useEffect(() => void asked?.then(() => setState(now())), []);
  useEffect(() => {
    if (!busy) setDrawn(state.level);
  }, [busy, state.level]);
  const strained = (hopeless: boolean) => {
    const s = loadSettings();
    if (s.graphics !== undefined) return;
    storeSettings({ ...s, graphicsLimit: { level: below(drawn), at: Date.now() } });
    const next = now();
    setState(next);
    if (hopeless) setDrawn(next.level);
  };
  return {
    quality: drawn,
    picture: `${drawn} ${built}`,
    chosen: state.chosen,
    choose: (graphics) => {
      // Whoever asks for "by itself" gets a new try at the best level.
      storeSettings({ ...loadSettings(), graphics, graphicsLimit: undefined });
      const next = now();
      setState(next);
      setDrawn(next.level);
    },
    strained,
    lost: () => {
      const what = losses.current.add(performance.now());
      if (what === "enough") return false;
      if (what === "plainer") strained(true);
      setBuilt((n) => n + 1);
      return true;
    },
  };
}
