// Fills the whole screen of an iPhone when the game was opened from the home screen. There Safari 26 and 27 sometimes
// tell the page a height that is one status bar too small, 59 points on Jojo's phone, and a strip at the bottom stays
// empty until the next start (WebKit bug 316008). The page is laid out as high as the screen is then; a page higher than
// what Safari believes also makes it think again. In an ordinary tab nothing changes: there the bars take their share.

export interface Sizes {
  /** Opened from the home screen of iOS. */
  standalone: boolean;
  /** The page as Safari sees it, and the screen, which iOS always gives upright. */
  width: number;
  height: number;
  screen: { width: number; height: number };
}

/** No status bar is higher than this; whatever takes more, like a keyboard, is meant to be there. */
const BAR = 70;
/** Tablets are wider, and there a window may well be smaller than the screen. */
const SLIM = 1.6;

/** How high the page really is, if Safari is wrong about it. */
export function trueHeight({ standalone, width, height, screen }: Sizes): number | undefined {
  const [short, long] = [Math.min(screen.width, screen.height), Math.max(screen.width, screen.height)];
  if (!standalone || long / short < SLIM) return undefined;
  const across = width > height;
  if (Math.abs(width - (across ? long : short)) > 1) return undefined;
  const missing = (across ? short : long) - height;
  return missing > 0 && missing <= BAR ? height + missing : undefined;
}

/** Watches over it from now on. */
export function fillScreen(): void {
  if (typeof window === "undefined" || (navigator as { standalone?: boolean }).standalone !== true) return;
  const { classList, style } = document.documentElement;
  const look = () => {
    const { innerWidth: width, innerHeight: height, screen } = window;
    const high = trueHeight({ standalone: true, width, height, screen });
    // Stays once it was needed: taken back, Safari might fall for it again.
    if (high !== undefined) classList.add("filled");
    style.setProperty("--high", `${high ?? height}px`);
  };
  // After a turn or a return iOS takes a moment until its numbers are right.
  const soon = () => [0, 150, 600, 1500].forEach((ms) => setTimeout(look, ms));
  for (const event of ["resize", "orientationchange", "pageshow"]) window.addEventListener(event, soon);
  document.addEventListener("visibilitychange", soon);
  // What is higher than Safari believes could be pushed about by a finger.
  window.addEventListener("scroll", () => {
    if (classList.contains("filled") && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) window.scrollTo(0, 0);
  });
  soon();
}
