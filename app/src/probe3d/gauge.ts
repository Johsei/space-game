// The same work every time, whatever the game looks like (docs/LEISTUNG.md): a phone changes the pace of its chips from
// minute to minute, by heat, battery and load. On 25.12.2026 the same picture took 8 ms once and 15 ms half an hour later.
// Measured next to every scene it tells whether the game has become slower or the phone.
import { Fn, Loop, uv, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

/** Side of the picture nobody sees, turns for each pixel, and how often it is drawn. */
const [SIDE, TURNS, DRAWN] = [512, 500, 24];
/** Turns of the sum for the processor. */
const SUMS = 6_000_000;

export interface Gauge {
  /** ms the graphics chip and the processor take for it. */
  chip: number;
  scripts: number;
}

/** `through` waits until the chip has done everything so far. */
export async function gauge(gl: THREE.WebGPURenderer, through: () => Promise<unknown>): Promise<Gauge> {
  const target = new THREE.RenderTarget(SIDE, SIDE, { depthBuffer: false });
  const work = new THREE.NodeMaterial();
  work.name = "Gauge";
  work.fragmentNode = Fn(() => {
    const at = uv();
    const v = vec4(at, at.yx).toVar();
    // Never settles, so nobody can work it out beforehand.
    Loop(TURNS, () => void v.assign(v.mul(v.oneMinus()).mul(3.9)));
    return v;
  })();
  const quad = new THREE.QuadMesh(work);
  let kept = undefined as unknown as THREE.RendererUtils.RendererState;
  const draw = (times: number) => {
    kept = THREE.RendererUtils.resetRendererState(gl, kept);
    gl.setRenderTarget(target);
    for (let i = 0; i < times; i++) quad.render(gl);
    THREE.RendererUtils.restoreRendererState(gl, kept);
  };
  try {
    // Once for the shader.
    draw(1);
    await through();
    const from = performance.now();
    draw(DRAWN);
    await through();
    const drawn = performance.now();
    let x = 0.3;
    for (let i = 0; i < SUMS; i++) x = 3.9 * x * (1 - x);
    // Looked at, or it might be left out.
    if (!(x >= 0)) throw new Error("gauge");
    return { chip: drawn - from, scripts: performance.now() - drawn };
  } finally {
    target.dispose();
    work.dispose();
  }
}
