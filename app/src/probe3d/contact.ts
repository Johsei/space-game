// Soft shadows where surfaces meet (GTAO), as in three.js, but thriftier: there each of the 36 looks around a pixel reads
// the depth in full size and turns it into a place with a whole matrix. On the bridge and in the halls that was up to a
// quarter of the time of a picture (iPhone, 25.12.2026). Here the depth is first brought into a small map of distances in
// metres, and a look costs one read and a few products. Leans on the insides of three.js 0.188, like `thrift.ts`.
import { ao } from "three/addons/tsl/display/GTAONode.js";
import {
  abs, acos, clamp, cos, cross, dot, float, Fn, fract, int, interleavedGradientNoise, inverseSqrt, Loop, max, min, mix, normalize, perspectiveDepthToViewZ,
  screenCoordinate, sin, texture, textureSize, uniform, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

type Of = ReturnType<typeof import("three/tsl").pass>;
type Vec2 = THREE.Node<"vec2">;
type Float = THREE.Node<"float">;

/** Directions around a pixel, and looks to each side of it. */
const [WAYS, STEPS] = [3, 4];
/** What is further in front than this throws no shadow, m. */
const THICK = 1;
/** Where there is nothing, m. */
const NOWHERE = 1e6;

interface Insides {
  _material: THREE.NodeMaterial;
  _textureNode: THREE.Node;
  _aoRenderTarget: THREE.RenderTarget;
  setup(): unknown;
  setSize(width: number, height: number): void;
  updateBefore(frame: THREE.NodeFrame): undefined;
  dispose(): void;
}

/** How much light is left there. `steps`: looks to each side. */
export function contactOf(of: Of, normals: THREE.Node, camera: THREE.PerspectiveCamera, steps = STEPS): ReturnType<typeof ao> {
  const depth = of.getTextureNode("depth");
  const node = ao(depth, normals as never, camera);
  const own = node as unknown as Insides;
  const distances = new THREE.RenderTarget(1, 1, { depthBuffer: false, format: THREE.RedFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  distances.texture.name = "Contact / Distance";
  const [near, far] = [uniform(camera.near), uniform(camera.far)];
  /** From the picture to directions of sight: 1 / scale and shift of the lens. */
  const lens = uniform(new THREE.Vector4());

  // The nearest of the four pixels that one of the small map stands for.
  const gathered = () => (depth as unknown as { gather(): { sample(at: Vec2): THREE.Node<"vec4"> } }).gather().sample(uv());
  const nearest = (g: THREE.Node<"vec4">) => min(min(g.x, g.y), min(g.z, g.w));
  const reduce = new THREE.NodeMaterial();
  reduce.name = "Contact";
  reduce.fragmentNode = Fn(() => {
    const d = nearest(gathered().toVar()).toVar();
    return vec4(d.greaterThanEqual(1).select(float(NOWHERE), perspectiveDepthToViewZ(d, near, far).negate()), 0, 0, 1);
  })();

  const map = texture(distances.texture);
  const distance = (at: Vec2) => (map.sample(at) as unknown as THREE.Node<"vec4">).x;
  const place = (at: Vec2, d: Float) => vec3(vec2(at.x, at.y.oneMinus()).mul(2).sub(1).add(lens.zw).mul(lens.xy).mul(d), d.negate());

  const shade = Fn(() => {
    const at = uv();
    const d = distance(at).toVar();
    d.greaterThanEqual(NOWHERE / 2).discard();
    // The normal comes from the same pixel as the depth: one blended across two surfaces belongs to neither.
    const g = gathered().toVar();
    const n = nearest(g).toVar();
    const full = vec2(textureSize(depth as never, 0));
    const which = g.w.equal(n).select(vec2(0.5, 0.5), g.z.equal(n).select(vec2(1.5, 0.5), g.y.equal(n).select(vec2(1.5, 1.5), vec2(0.5, 1.5))));
    const normal = (normals as unknown as { sample(at: Vec2): THREE.Node<"vec3"> }).sample(at.mul(full).sub(0.5).floor().add(which).div(full)).normalize().toVar();

    const here = place(at, d).toVar();
    const toEye = normalize(here.negate()).toVar();
    // A little towards the eye, or a surface seen at a flat angle shades itself.
    const from = here.add(toEye.mul(d.mul(0.0005))).toVar();
    const small = vec2(textureSize(map as never, 0));
    const radius = node.radius as unknown as Float;
    /** One metre across the line of sight at this distance, in the picture. */
    const metre = vec2(0.5, -0.5).div(lens.xy).div(d).toVar();
    /** What stands out of the surface by less, m, is the surface itself: half a pixel of the map. */
    const flush = d.mul(lens.y).div(small.y).toVar();
    const less = float(1).div(radius.mul(radius)).toVar();
    const chance = interleavedGradientNoise(screenCoordinate.xy).toVar();
    const jitter = fract(interleavedGradientNoise(screenCoordinate.yx.add(vec2(47, 17))).add(chance.mul(7))).toVar();

    const light = float(0).toVar();
    Loop({ start: int(0), end: int(WAYS), type: "int", condition: "<" }, ({ i }) => {
      const angle = float(i).add(chance).mul(Math.PI / WAYS).toVar();
      const way = vec3(cos(angle), sin(angle), 0).toVar();
      const across = normalize(cross(way, toEye)).toVar();
      const along = cross(across, toEye).toVar();
      const flat = normal.sub(across.mul(dot(normal, across))).toVar();
      const share = flat.length().toVar();
      const up = flat.div(max(share, 0.0001)).toVar();
      const s = dot(up, along).toVar();
      const c = clamp(dot(up, toEye), 0, 1).toVar();
      const tilt = s.greaterThanEqual(0).select(acos(c), acos(c).negate()).toVar();
      const least = dot(toEye, cross(up, across)).toVar();
      const horizon = vec2(least, least.negate()).toVar();
      const reach = way.xy.mul(radius).mul(metre).toVar();
      const pixels = max(abs(reach.x).mul(small.x), abs(reach.y).mul(small.y)).toVar();
      Loop({ start: int(0), end: int(steps), type: "int", condition: "<" }, ({ i: j }) => {
        const t = float(j).add(jitter).div(steps).toVar();
        const step = t.mul(t).toVar();
        const look = (sign: 1 | -1, before: Float): Float => {
          // Right in the middle of a pixel of the map, for which its distance is true: flat floors would get dots.
          const there = at.add(reach.mul(step.mul(sign))).mul(small).floor().add(0.5).div(small).toVar();
          const to = place(there, distance(there)).sub(from).toVar();
          const long = dot(to, to).toVar();
          const high = dot(toEye, to).mul(inverseSqrt(max(long, 1e-8)));
          const seen = there.x.greaterThan(0).and(there.x.lessThan(1)).and(there.y.greaterThan(0)).and(there.y.lessThan(1))
            .and(abs(to.z).lessThan(THICK)).and(pixels.mul(step).greaterThan(0.5)).and(dot(normal, to).greaterThan(flush));
          return mix(max(before, high), before, seen.select(min(long.mul(less), 1), float(1))) as unknown as Float;
        };
        horizon.x.assign(look(1, horizon.x));
        horizon.y.assign(look(-1, horizon.y));
      });
      // The integral over the open part of the slice (Activision, GTAO, equation 7).
      const a = acos(clamp(horizon.y, -1, 1)).mul(2).toVar();
      const b = acos(clamp(horizon.x, -1, 1)).mul(-2).toVar();
      const open = c.mul(2).sub(cos(a.sub(tilt))).sub(cos(b.sub(tilt))).add(a.add(b).mul(s));
      light.addAssign(share.mul(open).mul(0.25));
    });
    return clamp(light.div(WAYS), 0, 1);
  });

  own.setup = () => {
    own._material.fragmentNode = shade() as never;
    own._material.needsUpdate = true;
    return own._textureNode;
  };
  // It would build its own again.
  (own as unknown as { _currentSamples: number })._currentSamples = node.samples.value;

  const quad = new THREE.QuadMesh(reduce);
  quad.name = "Contact";
  const size = new THREE.Vector2();
  let state: ReturnType<typeof THREE.RendererUtils.resetRendererState>;
  const draw = own.updateBefore.bind(own);
  own.updateBefore = (frame) => {
    const renderer = frame.renderer as THREE.WebGPURenderer;
    const p = camera.projectionMatrix.elements;
    near.value = camera.near;
    far.value = camera.far;
    lens.value.set(1 / p[0], 1 / p[5], p[8], p[9]);
    renderer.getDrawingBufferSize(size).multiplyScalar(node.resolutionScale).round();
    distances.setSize(size.x, size.y);
    state = THREE.RendererUtils.resetRendererState(renderer, state);
    renderer.setRenderTarget(distances);
    quad.render(renderer);
    THREE.RendererUtils.restoreRendererState(renderer, state);
    return draw(frame);
  };
  const dispose = own.dispose.bind(own);
  own.dispose = () => {
    distances.dispose();
    reduce.dispose();
    dispose();
  };
  return node;
}
