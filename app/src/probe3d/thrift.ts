// The steps between scene and screen as three.js brings them, with less to carry back and forth: on a phone every byte a
// pass writes travels to the memory and back, and that costs time, heat and room (docs/LEISTUNG.md). Leans on the insides
// of three.js 0.188: look here first after an update, `tools/dev/perf.mjs` shows whether it still works.
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { fsr1 } from "three/addons/tsl/display/FSR1Node.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import {
  float, floor, Fn, If, ivec2, lightShadowMatrix, luminance, max, min, mix, positionWorld, rtt, sample, shadow, smoothstep, textureLoad, textureSize,
  unpackRGBToNormal, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { HULL, PLAIN } from "./far";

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

/** How wide each of the five blurs of `bloom` is, and how much it counts: about 0.6 each at a radius of 0.55. */
const WIDTHS = [6, 10, 14, 18, 22];
const COUNTS = [0.56, 0.58, 0.6, 0.62, 0.64];

/** Glow around whatever is brighter than `threshold`, in pictures of 4 bytes where the chip can draw into them. Of the five
 *  blurs three.js makes, the first alone, at half the size of the picture, has three quarters of all pixels. Here the second is
 *  the first, at a quarter of the size, and counts for both: the glow looks alike and moves 7 MB less a picture (AP-65).
 *  `of` is the picture at a place in it, moved by so many pixels. Four such places a pixel, each held against the threshold by
 *  itself: small lamps glow as before and do not flicker on their way from one large pixel to the next. */
export function glow(of: (x: number, y: number) => Picture, gl: THREE.WebGPURenderer, strength: number, threshold: number) {
  const node = bloom(of(0, 0), strength, 0.55, threshold);
  const inside = node as unknown as {
    highPassFn: (o: { threshold: THREE.Node<"float">; smoothWidth: THREE.Node<"float"> }) => THREE.Node;
    _getSeparableBlurMaterial(c: unknown, width: number): unknown;
  };
  inside.highPassFn = ({ threshold: from, smoothWidth }) => Fn(() => {
    const sum = vec3(0).toVar();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const c = of(x, y).rgb.toVar();
      sum.addAssign(c.mul(smoothstep(from, from.add(smoothWidth), luminance(c))));
    }
    return vec4(sum.mul(0.25), 1);
  })();
  const blur = inside._getSeparableBlurMaterial.bind(node);
  inside._getSeparableBlurMaterial = (c, width) => blur(c, WIDTHS[Math.min(WIDTHS.indexOf(width) + 1, 4)]);
  node.bloomTintColors.forEach((v, i) => v.setScalar((i === 0 ? COUNTS[0] + COUNTS[1] : (COUNTS[i + 1] ?? 0)) / COUNTS[i]));
  node.setResolutionScale(0.25);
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
    // Two layers are only for shadows, see `far.ts`.
    light.shadow.camera.layers.enable(PLAIN);
    light.shadow.camera.layers.enable(HULL);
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
