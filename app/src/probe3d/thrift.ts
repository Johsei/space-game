// The steps between scene and screen as three.js brings them, with less to carry back and forth: on a phone every byte a
// pass writes travels to the memory and back, and that costs time, heat and room (docs/LEISTUNG.md). Leans on the insides
// of three.js 0.188: look here first after an update, `tools/dev/perf.mjs` shows whether it still works.
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { fsr1 } from "three/addons/tsl/display/FSR1Node.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import {
  float, floor, Fn, If, ivec2, lightShadowMatrix, max, min, mix, positionWorld, rtt, sample, shadow, smoothstep, textureLoad, textureSize,
  unpackRGBToNormal, uv, vec2, vec4,
} from "three/tsl";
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

/** Nobody sees pixels differ by less: two of the 255 steps of a colour. */
const ALIKE = 2.5 / 255;

/** Enlarges the finished picture to the screen and follows its edges in doing so (the first half of AMD's FSR 1), on the
 *  way to the screen instead of in pictures of its own. Without `on` it is only stretched. */
export function enlarged(of: ReturnType<typeof asOnScreen>, on: THREE.Node<"bool">) {
  const node = fsr1(of);
  const own = node as unknown as { _easuMaterial: THREE.NodeMaterial; setup(builder: unknown): unknown; updateBefore(): undefined };
  const setup = own.setup.bind(own);
  own.setup = (builder) => {
    setup(builder);
    const sharp = own._easuMaterial.fragmentNode as Picture;
    return Fn(() => {
      const out = (of as unknown as Picture).toVar();
      // What comes out lies between the four nearest pixels. Where they are alike, as in most of the sky, that is enough.
      const at = ivec2(floor(uv().mul(vec2(textureSize(of as never))).sub(0.5))).toVar();
      const [a, b, c, d] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => textureLoad(of as never, at.add(ivec2(x, y))).rgb.toVar());
      const apart = max(max(a, b), max(c, d)).sub(min(min(a, b), min(c, d))).toVar();
      If(on.and(max(apart.r, max(apart.g, apart.b)).greaterThan(ALIKE)), () => void out.assign(sharp));
      return out;
    })();
  };
  own.updateBefore = () => undefined;
  return node as unknown as Picture;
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

/** What throws the shadows a second time, over a wider area; no light of its own. */
export class Wide extends THREE.Object3D {
  readonly target = new THREE.Object3D();
  readonly shadow: THREE.DirectionalLightShadow;

  constructor(sun: THREE.DirectionalLight) {
    super();
    this.castShadow = true;
    this.shadow = sun.shadow.clone();
    this.shadow.autoUpdate = false;
  }
}

/** Shadows from depths of 2 bytes, over the 2 km the Sun looks at that is 3 cm. Fine ones around the ship, those of `wide`
 *  beyond: with one map alone a station had no shadows of its own as soon as the ship was a hundred metres away. */
export function thriftyShadow(sun: THREE.DirectionalLight, wide?: Wide): void {
  const [near, far] = [sun, ...(wide ? [wide as unknown as THREE.DirectionalLight] : [])].map((light) => {
    const node = shadow(light, light.shadow) as unknown as THREE.Node<"float"> & { setupRenderTarget(...a: unknown[]): { depthTexture: THREE.DepthTexture } };
    const make = node.setupRenderTarget.bind(node);
    node.setupRenderTarget = (...a) => {
      const made = make(...a);
      made.depthTexture.type = THREE.UnsignedShortType;
      return made;
    };
    // Layer 1 is only for shadows, see `Afar.cast`.
    light.shadow.camera.layers.enable(1);
    return node;
  });
  (sun.shadow as unknown as { shadowNode: unknown }).shadowNode = !far ? near : Fn(() => {
    const at = (lightShadowMatrix(sun) as unknown as THREE.Node<"mat4">).mul(vec4(positionWorld, 1)).xy.sub(0.5).abs().toVar();
    const out = smoothstep(0.42, 0.49, max(at.x, at.y)).toVar();
    const lit = float(1).toVar();
    If(out.lessThan(1), () => void lit.assign(near));
    If(out.greaterThan(0), () => void lit.assign(mix(lit, far, out)));
    return lit;
  })();
}
