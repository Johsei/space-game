// What people are made of (AP-34): skin that lets a little light through, cloth in the colours of the
// ship, hair from strands with holes between them.
import { attribute, bumpMap, diffuseColor, float, Fn, materialReference, mix, normalMap, normalView, normalViewGeometry, sin, step, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import { ADDED, KEEP_NORMALS } from "../normals";

type Direct = Parameters<THREE.PhysicalLightingModel["direct"]>[0];

/** Light enters skin and leaves it a little further on, red the furthest: soft, reddish edges of
 *  shadows, and pores that show in the shine but not in the shade. */
class SkinLight extends THREE.PhysicalLightingModel {
  override direct(input: Direct, builder: THREE.NodeBuilder): void {
    super.direct(input, builder);
    const { lightDirection, lightColor, reflectedLight } = input as unknown as {
      lightDirection: THREE.Node<"vec3">; lightColor: THREE.Node<"vec3">; reflectedLight: { directDiffuse: THREE.Node<"vec3"> };
    };
    const fine = normalView.dot(lightDirection);
    const round = normalViewGeometry.dot(lightDirection);
    const wrap = vec3(0.32, 0.12, 0.05);
    const soft = mix(vec3(fine), vec3(round), vec3(0.75, 0.4, 0.2));
    const lit = soft.add(wrap).div(wrap.add(1)).saturate();
    const more = lit.div(wrap.add(1)).sub(vec3(fine.saturate()));
    (reflectedLight.directDiffuse as unknown as { addAssign(x: unknown): void })
      .addAssign(lightColor.mul(more).mul(diffuseColor.rgb).mul(1 / Math.PI));
  }
}

class SkinMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel(): THREE.PhysicalLightingModel {
    return new SkinLight();
  }
}

/** Colours of a uniform: the cloth and the stripe on the sleeve, which shows the duty. */
export interface Dress {
  cloth: THREE.ColorRepresentation;
  mark: THREE.ColorRepresentation;
  /** The cloth of the suit over it. */
  suit?: THREE.ColorRepresentation;
}

const open = () => attribute<"float">("ao", "float");

/** What belongs to one person. The materials look it up under `userData`, so that everybody shares the same graph of
 *  nodes: with one of their own three.js writes and checks new shaders for everybody who comes into the picture, which
 *  took 60 ms on an iPhone (25.12.2026). */
interface Look {
  colour: THREE.Texture;
  relief?: THREE.Texture;
  zones?: THREE.Texture;
  cloth?: THREE.Color;
  mark?: THREE.Color;
  suit?: THREE.Color;
  tint?: THREE.Vector3;
  /** How far a suit is on, 0..1. */
  level?: number;
}
const picture = (key: keyof Look) => materialReference(`userData.${key}`, "texture") as unknown as THREE.Node<"vec4">;
const colour = (key: keyof Look) => materialReference(`userData.${key}`, "color") as unknown as THREE.Node<"vec3">;

/** Common to all: bumps, roughness and how open a place lies. */
function surface() {
  const r = picture("relief");
  const xy = r.xy.mul(2).sub(1);
  const z = float(1).sub(xy.dot(xy)).max(0.05).sqrt();
  return { normalNode: normalMap(vec3(r.xy, z.mul(0.5).add(0.5)), float(1)), roughnessNode: r.z, aoNode: open() };
}

/** The graphs, each made once. */
const DRESS = {
  ...surface(),
  colorNode: Fn(() => {
    const c = picture("colour").rgb;
    const z = picture("zones");
    // Where two colours meet they share the place; the picture itself is half grey there.
    const both = z.x.add(z.y).toVar();
    const dye = colour("cloth").mul(z.x).add(colour("mark").mul(z.y)).div(both.max(0.01)).mul(2);
    const tint = materialReference("userData.tint", "vec3") as unknown as THREE.Node<"vec3">;
    return c.mul(mix(mix(vec3(1), dye, both.mul(2).saturate()), tint, z.z)).mul(mix(0.55, 1, open()));
  })(),
};
const SKIN = { ...surface(), colorNode: Fn(() => picture("colour").rgb.mul(mix(vec3(0.62, 0.45, 0.4), vec3(1), open())))() };
const strands = picture("colour");
// The normals are those of a round head and hold for both sides of a card.
const HAIR = { normalNode: normalViewGeometry, colorNode: strands.rgb.mul(mix(0.45, 1, open())), opacityNode: strands.a, aoNode: open() };

function made<T extends THREE.MeshStandardNodeMaterial>(mat: T, graph: object, look: Look): T {
  Object.assign(mat, graph, { metalness: 0, userData: look });
  return mat;
}

/** `skin`: how the hands have to be tinted to go with the face. */
export const dressMaterial = (colour: THREE.Texture, zones: THREE.Texture, relief: THREE.Texture, dress: Dress, skin: readonly number[]): THREE.MeshStandardNodeMaterial =>
  made(new THREE.MeshStandardNodeMaterial(), DRESS, {
    colour, zones, relief, cloth: new THREE.Color(dress.cloth), mark: new THREE.Color(dress.mark), suit: new THREE.Color(dress.suit ?? "#bcbfc2"), tint: new THREE.Vector3(...skin),
  });

export const skinMaterial = (colour: THREE.Texture, relief: THREE.Texture): THREE.MeshStandardNodeMaterial => made(new SkinMaterial(), SKIN, { colour, relief });

/** Has to be drawn after everything solid: thin strands let through what is behind them, and where
 *  nothing is yet the scene outside the room would shine through the head. */
export const hairMaterial = (colour: THREE.Texture): THREE.MeshStandardNodeMaterial => made(new THREE.MeshStandardNodeMaterial({
  side: THREE.DoubleSide, alphaTest: 0.3, roughness: 0.5, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  alphaToCoverage: true,
}), HAIR, { colour });

/** A pressure suit: the pleats and pockets of the uniform under a stiff light cloth, folds at the joints, black gloves
 *  and boots. `make` comes from suit.ts: phase and depth of the folds, what it is made of, when it closes. */
function suitGraph() {
  const own = attribute<"vec4">("make", "vec4");
  const kind = own.z;
  // 1 for one sort of part, 0 for the others
  const is = (k: number) => step(k - 0.5, kind).mul(step(kind, k + 0.5));
  const fold = sin(own.x.mul(2 * Math.PI)).mul(own.y).toVar();
  // A band of metal where gloves and boots are locked on
  const cuff = step(0.41, kind).mul(step(kind, 0.5));
  const worn = float(1).sub(step(0.5, kind));
  const r = picture("relief");
  const xy = r.xy.mul(2).sub(1).mul(worn.mul(0.75));
  const z = float(1).sub(xy.dot(xy)).max(0.05).sqrt();
  const bumps = normalMap(vec3(xy.mul(0.5).add(0.5), z.mul(0.5).add(0.5)), float(1));
  const level = materialReference("userData.level", "float") as unknown as THREE.Node<"float">;
  const grey = picture("colour").rgb.dot(vec3(0.333)).mul(2);
  const base = mix(colour("suit"), colour("mark"), picture("zones").y.smoothstep(0.3, 0.7));
  const cloth = base.mul(mix(0.75, 1.05, grey.saturate())).mul(mix(1, fold.mul(0.2).add(0.72), own.y.mul(0.9)));
  return {
    colorNode: mix(cloth, vec3(0.3, 0.31, 0.33), cuff).mul(is(0)).add(vec3(0.022, 0.024, 0.028).mul(is(1))).add(vec3(0.3, 0.31, 0.33).mul(is(2))).add(vec3(0.01).mul(is(3))).mul(mix(0.55, 1, open())),
    emissiveNode: vec3(0.05, 0.55, 0.75).mul(is(3)).mul(0.9),
    normalNode: bumps.add(bumpMap(fold.mul(0.004), float(1)) as unknown as THREE.Node<"vec3">).sub(normalView).normalize(),
    roughnessNode: float(0.8).mul(is(0)).add(is(1).mul(0.55)).add(is(2).mul(0.32)).add(is(3).mul(0.2)),
    metalnessNode: is(2).mul(0.85).add(cuff.mul(0.7)),
    aoNode: open(),
    maskNode: own.w.lessThanEqual(level),
  };
}
let suit: ReturnType<typeof suitGraph> | undefined;

/** The suit over the uniform `of`, in the colour of its wearer's duty. */
export function suitMaterial(of: THREE.Material): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  Object.assign(mat, suit ??= suitGraph(), { userData: { ...(of.userData as Look), level: 0 } satisfies Look });
  return mat;
}

/** What helmets are made of; shared by everybody. The visor only adds what it mirrors: whoever wears it can be seen. */
export function helmetMaterials(): Record<"shell" | "trim" | "glass" | "lamps", THREE.MeshStandardNodeMaterial> {
  const make = (p: THREE.MeshStandardNodeMaterialParameters) => new THREE.MeshStandardNodeMaterial(p);
  return {
    shell: make({ color: "#b4b9be", roughness: 0.38, metalness: 0.05, side: THREE.DoubleSide }),
    trim: make({ color: "#1b1e23", roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }),
    glass: make({ ...ADDED, color: "#000000", roughness: 0.06, metalness: 0, mrtNode: KEEP_NORMALS }),
    lamps: make({ color: "#0b0d10", emissive: "#dff0ff", emissiveIntensity: 1.6 }),
  };
}
