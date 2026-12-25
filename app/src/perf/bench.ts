// How long a picture takes on this device, and what it takes that long for (AP-44, docs/LEISTUNG.md). The screen shows at
// most 60 pictures a second, so its pace says nothing about how much a device has left. Here many pictures are drawn one
// right after the other instead. What an effect costs is the difference between drawing with and without it: the chips of
// phones work on several passes at once, so the time of a single pass means little. A phone gets slower while it gets
// warm, so each of these is compared with full pictures from just before and just after.

/** A picture that can be measured. */
export interface Bench {
  /** Draws `n` pictures in one go and waits until the graphics chip is through with them: ms in all, and the scripts alone. */
  burst(n: number): Promise<{ all: number; scripts: number }>;
  /** What can be left out; each answers how to bring it back. */
  parts(): Record<string, () => () => void>;
}

export interface Costs {
  /** Of one picture, ms: the slowest of scripts and graphics chip, which work side by side. */
  ms: number;
  scripts: number;
  /** What each part adds to it, ms, and to the scripts alone. */
  parts: Record<string, number>;
  work: Record<string, number>;
}

/** So long a burst should take, ms: clocks in Safari only tell whole milliseconds. */
const BURST_MS = 130;
const [FEWEST, MOST] = [4, 90];
/** So often everything is measured; the middle one counts. */
const TURNS = 3;

export const median = (list: readonly number[]): number => {
  const all = [...list].sort((a, b) => a - b);
  const mid = all.length >> 1;
  return all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2;
};

/** Pictures a second the browser asks for. Drawing nothing meanwhile shows what it allows at most. */
export async function screenRate(ms = 700): Promise<number> {
  const gaps: number[] = [];
  let last = await new Promise<number>(requestAnimationFrame);
  for (const end = last + ms; last < end;) {
    const now = await new Promise<number>(requestAnimationFrame);
    gaps.push(now - last);
    last = now;
  }
  return 1000 / median(gaps);
}

/** A phone that saves power shows half as many pictures as its screen could, and its chips are slower, too: what is
 *  measured then can only be compared with the same. */
export const saving = (hz: number): boolean => hz < 45;

/** Measures one scene. `tell` hears how far it is, 0 to 1. */
export async function costs(b: Bench, tell: (share: number) => void = () => {}, turns = TURNS): Promise<Costs> {
  // What is only made once is made here, and the chip wakes up.
  let n = FEWEST;
  let ms = 0;
  for (let i = 0; i < 4; i++) {
    ms = (await b.burst(n)).all / n;
    n = Math.round(Math.min(MOST, Math.max(FEWEST, BURST_MS / Math.max(ms, 0.5))));
  }
  const names = Object.entries(b.parts());
  const found = new Map<string, number[]>(names.map(([name]) => [name, []]));
  const work = new Map<string, number[]>(names.map(([name]) => [name, []]));
  const [full, scripts, wait]: [number[], number[], number[]] = [[], [], []];
  const all = async () => {
    const t = await b.burst(n);
    full.push(t.all / n);
    scripts.push(t.scripts / n);
    return { ms: t.all / n, scripts: t.scripts / n };
  };
  const steps = turns * (names.length + 1);
  let step = 0;
  for (let turn = 0; turn < turns; turn++) {
    // To begin with and to end every burst takes a moment, whatever is in it: twice as many pictures show how long.
    const once = await all();
    const twice = (await b.burst(2 * n)).all / n;
    wait.push(Math.max(0, 2 * once.ms - twice));
    tell(++step / steps);
    let before = await all();
    for (const [name, leave] of names) {
      const back = leave();
      // The first picture without it may have something to put in order.
      await b.burst(1);
      const without = await b.burst(n);
      back();
      await b.burst(1);
      const after = await all();
      found.get(name)!.push((before.ms + after.ms) / 2 - without.all / n);
      work.get(name)!.push((before.scripts + after.scripts) / 2 - without.scripts / n);
      before = after;
      tell(++step / steps);
    }
  }
  const middle = (all: Map<string, number[]>) => Object.fromEntries([...all].map(([name, list]) => [name, median(list)]));
  return { ms: Math.max(0, median(full) - median(wait)), scripts: median(scripts), parts: middle(found), work: middle(work) };
}
