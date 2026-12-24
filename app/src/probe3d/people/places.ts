// Where the hands of somebody at a desk are (AP-34), in the person's axes, m: aside, up, ahead. The
// recorded motions sit at a table that is not here, so hands always need a place. By sex, since the
// arms differ in length.

/** Wrists over the keys, and in the lap. */
export const KEYS = { f: [0.125, 0.805, 0.3], m: [0.135, 0.815, 0.42] } as const;
export const LAP = { f: [0.095, 0.672, 0.145], m: [0.125, 0.66, 0.21] } as const;
/** How far one leans to the keys, rad: the women's motions lean back. */
export const UPRIGHT = { f: 0.16, m: 0.02 } as const;
/** How much nearer to the desk a chair stands, m. */
export const NEARER = { f: 0.09, m: 0 } as const;
