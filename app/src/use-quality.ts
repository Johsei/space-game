// How finely the pictures are drawn: as the player has chosen, or by itself the best this device
// keeps up with (AP-34).
import { useEffect, useRef, useState } from "react";

import { chip, granted, isSafari } from "@/probe3d/chip";
import { afterCrash, below, bestQuality, type Drawing, levelFor, Losses, type QualityKey, stillHeld } from "@/probe3d/quality";
import { loadSettings, storeSettings } from "@/save";

export interface Graphics {
  /** What is drawn now. */
  quality: QualityKey;
  /** Changes whenever the picture has to be built anew: the `key` of whatever draws it. */
  picture: string;
  /** The player's choice; undefined = by itself. */
  chosen?: QualityKey;
  /** The level that made the browser close the page last time. */
  fell?: QualityKey;
  /** Every pixel of the screen is drawn. */
  full: boolean;
  /** That made the browser close the page last time. */
  fullFell: boolean;
  setFull: (on: boolean) => void;
  /** The browser could draw with WebGPU but does not at the moment. */
  refused: boolean;
  choose: (q: QualityKey | undefined) => void;
  /** For `onStrain` of a picture. */
  strained: (hopeless: boolean) => void;
  /** For `onLost` of a picture. */
  lost: () => boolean;
}

const browser = (typeof navigator === "undefined" ? {} : navigator) as { userAgent?: string; gpu?: { requestAdapter(): Promise<unknown> } };
let webgpu = browser.gpu !== undefined;
/** Many phones know the interface but have no graphics chip that goes with it. */
const asked = browser.gpu && granted(browser.gpu, isSafari(browser.userAgent ?? "")).then((yes) => void (webgpu = yes));

/** Kept outside the settings: it is written all the time, and gone when all is well. */
const DRAWING = "lichtminuten.drawing";
const store = () => (typeof localStorage === "undefined" ? undefined : localStorage);

/** Nothing tells a page that it is about to be closed for want of memory. It finds out the next time it opens. */
function lookBack(): void {
  try {
    const left = store()?.getItem(DRAWING);
    if (!left) return;
    store()?.removeItem(DRAWING);
    storeSettings({ ...loadSettings(), ...afterCrash(loadSettings(), JSON.parse(left) as Drawing, Date.now()) });
  } catch {
    // Storage is blocked or holds something else: then nothing is known.
  }
}
lookBack();

function note(level: QualityKey | undefined): void {
  try {
    if (level) store()?.setItem(DRAWING, JSON.stringify({ level, at: Date.now() } satisfies Drawing));
    else store()?.removeItem(DRAWING);
  } catch {
    // As above.
  }
}

const now = () => {
  const { graphics, graphicsLimit, graphicsFell, fullResolution, fullFell } = loadSettings();
  return { full: fullResolution === true, fullFell: fullFell === true, fell: graphicsFell, chosen: graphics, level: levelFor(graphics, stillHeld(graphicsLimit, Date.now()), bestQuality(webgpu, /Android/i.test(browser.userAgent ?? ""))) };
};

/** So often a phone whose browser has taken away the graphics chip is asked for it again, ms, and so many new pictures it gets. */
const [ASK_MS, MOST_AGAIN] = [15_000, 3];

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
  useEffect(() => {
    const here = () => note(document.visibilityState === "visible" ? drawn : undefined);
    const gone = () => note(undefined);
    here();
    document.addEventListener("visibilitychange", here);
    window.addEventListener("pagehide", gone);
    window.addEventListener("pageshow", here);
    return () => {
      document.removeEventListener("visibilitychange", here);
      window.removeEventListener("pagehide", gone);
      window.removeEventListener("pageshow", here);
      gone();
    };
  }, [drawn]);
  const again = useRef(0);
  useEffect(() => {
    const { gpu } = browser;
    if (busy || !gpu) return;
    const timer = setInterval(() => {
      if (!chip.had || chip.backend !== "WebGL 2" || document.hidden || again.current >= MOST_AGAIN) return;
      void gpu.requestAdapter().catch(() => null).then((adapter) => {
        if (!adapter || chip.backend !== "WebGL 2") return;
        again.current++;
        webgpu = true;
        setState(now());
        setBuilt((n) => n + 1);
      });
    }, ASK_MS);
    return () => clearInterval(timer);
  }, [busy]);
  const strained = (hopeless: boolean) => {
    const s = loadSettings();
    if (hopeless && s.fullResolution) {
      storeSettings({ ...s, fullResolution: undefined });
      setState(now());
      return;
    }
    if (s.graphics !== undefined) return;
    storeSettings({ ...s, graphicsLimit: { level: below(drawn), at: Date.now() } });
    const next = now();
    setState(next);
    if (hopeless) setDrawn(next.level);
  };
  return {
    quality: drawn,
    picture: `${drawn} ${built}${state.full ? " full" : ""}`,
    chosen: state.chosen,
    fell: state.fell,
    full: state.full,
    fullFell: state.fullFell,
    setFull: (on) => {
      storeSettings({ ...loadSettings(), fullResolution: on || undefined, fullFell: undefined });
      setState(now());
    },
    refused: (chip.had || isSafari(browser.userAgent ?? "")) && browser.gpu !== undefined && (chip.backend === "WebGL 2" || !webgpu),
    choose: (graphics) => {
      // Whoever asks for "by itself" gets a new try at the best level.
      storeSettings({ ...loadSettings(), graphics, graphicsLimit: undefined, graphicsFell: undefined });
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
