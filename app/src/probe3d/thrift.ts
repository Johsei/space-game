// The steps between scene and screen as three.js brings them, with less to carry back and forth: on a phone every byte a
// pass writes travels to the memory and back, and that costs time, heat and room (docs/LEISTUNG.md). Leans on the insides
// of three.js 0.188: look here first after an update, `tools/dev/perf.mjs` shows whether it still works.
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import { rtt, sample, shadow, unpackRGBToNormal } from "three/tsl";
import * as THREE from "three/webgpu";

type Picture = THREE.Node<"vec4">;

/** What the edges are found in: already the colours of the screen, which fit into 4 bytes. */
export function asOnScreen(picture: Picture) {
  return rtt(picture, null, null, { type: THREE.UnsignedByteType, depthBuffer: false });
}

interface Edges {
  _renderTargetEdges: THREE.RenderTarget;
  _renderTargetWeights: THREE.RenderTarget;
  _renderTargetBlend: THREE.RenderTarget;
  _materialEdges: THREE.NodeMaterial;
  _materialWeights: THREE.NodeMaterial;
  _materialBlend: THREE.NodeMaterial;
  setSize(width: number, height: number): void;
  setup(builder: unknown): unknown;
  updateBefore(frame: THREE.NodeFrame): undefined;
}

/** Smooths edges on the way to the screen instead of in a picture of its own before it. */
export function smooth(of: ReturnType<typeof asOnScreen>) {
  const node = smaa(of);
  const own = node as unknown as Edges;
  const { _renderTargetEdges: edges, _renderTargetWeights: weights, _renderTargetBlend: unused } = own;
  edges.texture.format = THREE.RGFormat;
  edges.texture.type = weights.texture.type = THREE.UnsignedByteType;
  const quad = new THREE.QuadMesh(undefined as never);
  const size = new THREE.Vector2();
  let state: ReturnType<typeof THREE.RendererUtils.resetRendererState>;
  own.updateBefore = (frame) => {
    const renderer = frame.renderer as THREE.WebGPURenderer;
    state = THREE.RendererUtils.resetRendererState(renderer, state);
    const { x, y } = renderer.getDrawingBufferSize(size);
    own.setSize(x, y);
    unused.setSize(1, 1);
    for (const [target, material] of [[edges, own._materialEdges], [weights, own._materialWeights]] as const) {
      renderer.setRenderTarget(target);
      quad.material = material;
      quad.render(renderer);
    }
    THREE.RendererUtils.restoreRendererState(renderer, state);
  };
  const setup = own.setup.bind(own);
  own.setup = (builder) => {
    setup(builder);
    return own._materialBlend.fragmentNode;
  };
  return node;
}

/** Glow in pictures of 4 bytes, where the chip can draw into them. */
export function glow(of: Picture, gl: THREE.WebGPURenderer, strength: number, radius: number, threshold: number) {
  const node = bloom(of, strength, radius, threshold);
  if (!(gl.backend as { device?: GPUDevice }).device?.features.has("rg11b10ufloat-renderable")) return node;
  const { _renderTargetBright: bright, _renderTargetsHorizontal: a, _renderTargetsVertical: b } = node as unknown as
    { _renderTargetBright: THREE.RenderTarget; _renderTargetsHorizontal: THREE.RenderTarget[]; _renderTargetsVertical: THREE.RenderTarget[] };
  for (const { texture } of [bright, ...a, ...b]) {
    texture.format = THREE.RGBFormat;
    texture.type = THREE.UnsignedInt101111Type;
  }
  return node;
}

/** The normals of a pass, from the 4 bytes `sceneOutputs` packs them into. */
export function normalsOf(of: ReturnType<typeof import("three/tsl").pass>): THREE.Node {
  of.getTexture("normal").type = THREE.UnsignedByteType;
  const packed = of.getTextureNode("normal");
  return sample((at) => unpackRGBToNormal(packed.sample(at).rgb)) as unknown as THREE.Node;
}

/** Shadows from depths of 2 bytes. Over the 600 m the Sun looks at that is a centimetre. */
export function thriftyShadow(light: THREE.DirectionalLight): void {
  const node = shadow(light) as unknown as { setupRenderTarget(...a: unknown[]): { depthTexture: THREE.DepthTexture } };
  const make = node.setupRenderTarget.bind(node);
  node.setupRenderTarget = (...a) => {
    const made = make(...a);
    made.depthTexture.type = THREE.UnsignedShortType;
    return made;
  };
  (light.shadow as unknown as { shadowNode: unknown }).shadowNode = node;
}
