// Keys for walking: which keys, and how far ahead and to the right each of them goes.
export const STRIDES = [
  [["KeyW", "ArrowUp"], 1, 0], [["KeyS", "ArrowDown"], -1, 0], [["KeyD", "ArrowRight"], 0, 1], [["KeyA", "ArrowLeft"], 0, -1],
] as const satisfies readonly (readonly [readonly string[], number, number])[];
