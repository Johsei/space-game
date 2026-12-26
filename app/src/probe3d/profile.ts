// What a phone can do, found out once by trying (AP-58, E-066). Changing the level or the resolution in the middle of a
// flight is what one notices, so both are settled before the first one, with enough to spare for a warm phone.
import type { QualityKey } from "./quality";

/** How the pictures are drawn on this device when nobody has chosen. */
export interface Profile {
  /** Changes whenever the pictures cost something else than before: then it is measured anew. */
  v: number;
  level: QualityKey;
  /** Share of the resolution of the level along each side. */
  scale: number;
  /** Rooms go without contact shadows. */
  bare: boolean;
  /** What a picture took on the bridge at the full level, and what it takes like this, ms. */
  ms: number;
  fitted: number;
}

export const PROFILE_V = 1;

/** A picture may take so long on the bridge, ms. The screen gives it 16.7; the hall of a big station takes a sixth more
 *  than the bridge, and a warm phone is slower than a cold one (docs/LEISTUNG.md, section 4). */
const BUDGET_MS = 12;
/** Coarser than this the contact shadows are not worth it, and coarser than that the next level looks better. */
const [BARE_BELOW, LEAST] = [0.9, 0.72];
/** So many times too slow: nothing at this level can help. */
const HOPELESS = 4;
const COARSE = 0.7;

export interface Trial {
  /** What a picture takes on the bridge like this, ms. */
  time(scale: number, bare: boolean): Promise<number>;
}

/** Tries out one level. `fits` false: not even its plainest picture is quick enough, the next one down has to be tried. */
export async function tryOut(t: Trial, level: QualityKey, budget = BUDGET_MS): Promise<{ profile: Profile; fits: boolean }> {
  const ms = await t.time(1, false);
  const as = (scale: number, bare: boolean, fitted: number, fits = true) => ({ profile: { v: PROFILE_V, level, scale, bare, ms, fitted }, fits });
  if (ms <= budget) return as(1, false, ms);
  if (ms > HOPELESS * budget) return as(LEAST, true, ms, false);
  const coarse = await t.time(COARSE, false);
  const fine = scaleFor(ms, coarse, budget);
  if (fine >= BARE_BELOW) return as(round(fine), false, budget);
  const bare = await t.time(1, true);
  if (bare <= budget) return as(1, true, bare);
  // What the contact shadows take hangs on the pixels just as the rest does.
  const scale = scaleFor(bare, coarse - (ms - bare) * COARSE ** 2, budget);
  if (scale >= LEAST) return as(round(scale), true, budget);
  return as(LEAST, true, bare, false);
}

/** The time grows with the number of pixels, from what does not hang on them at all. */
function scaleFor(full: number, coarse: number, budget: number): number {
  const pixels = Math.max((full - coarse) / (1 - COARSE ** 2), 0.01);
  return Math.sqrt(Math.max(0, Math.min(1, 1 - (full - budget) / pixels)));
}

const round = (x: number) => Math.round(x * 50) / 50;
