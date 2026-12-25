// What people are made of (AP-34): skin that lets a little light through, cloth in the colours of the
// ship, hair from strands with holes between them.
import { attribute, diffuseColor, float, Fn, materialReference, mix, normalMap, normalView, normalViewGeometry, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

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
  tint?: THREE.Vector3;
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
    colour, zones, relief, cloth: new THREE.Color(dress.cloth), mark: new THREE.Color(dress.mark), tint: new THREE.Vector3(...skin),
  });

export const skinMaterial = (colour: THREE.Texture, relief: THREE.Texture): THREE.MeshStandardNodeMaterial => made(new SkinMaterial(), SKIN, { colour, relief });

/** Has to be drawn after everything solid: thin strands let through what is behind them, and where
 *  nothing is yet the scene outside the room would shine through the head. */
export const hairMaterial = (colour: THREE.Texture): THREE.MeshStandardNodeMaterial => made(new THREE.MeshStandardNodeMaterial({
  side: THREE.DoubleSide, alphaTest: 0.3, roughness: 0.5, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  alphaToCoverage: true,
}), HAIR, { colour });
