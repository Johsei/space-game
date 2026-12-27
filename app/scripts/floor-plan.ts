/** Side by side in rows of like depth, a texel apart: neighbours would shine through at the edges. */
export function pack(sizes: readonly (readonly [number, number])[], wide: number): { at: [number, number][]; size: [number, number] } {
  const order = sizes.map((_, i) => i).sort((p, q) => sizes[q][1] - sizes[p][1]);
  const at: [number, number][] = sizes.map(() => [0, 0]);
  let [x, y, deep] = [0, 0, 0];
  for (const i of order) {
    const [w, d] = sizes[i];
    if (x + w > wide) [x, y, deep] = [0, y + deep, 0];
    at[i] = [x, y];
    x += w + 1;
    deep = Math.max(deep, d + 1);
  }
  return { at, size: [wide, y + deep] };
}
