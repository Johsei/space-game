// What people are made of (AP-34): skin that lets a little light through, cloth in the colours of the
// ship, hair from strands with holes between them.
import { attribute, diffuseColor, float, Fn, mix, normalMap, normalView, normalViewGeometry, texture, uniform, uv, vec3 } from "three/tsl";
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

/** Common to all: bumps, roughness and how open a place lies. */
function surface(mat: THREE.MeshStandardNodeMaterial, relief: THREE.Texture, strength: number): void {
  const r = texture(relief, uv());
  const xy = r.xy.mul(2).sub(1);
  const z = float(1).sub(xy.dot(xy)).max(0.05).sqrt();
  mat.normalNode = normalMap(vec3(r.xy, z.mul(0.5).add(0.5)), float(strength));
  mat.roughnessNode = r.z;
  mat.metalness = 0;
  mat.aoNode = open();
}

/** `skin`: how the hands have to be tinted to go with the face. */
export function dressMaterial(colour: THREE.Texture, zones: THREE.Texture, relief: THREE.Texture, dress: Dress, skin: readonly number[]): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  surface(mat, relief, 1);
  const cloth = uniform(new THREE.Color(dress.cloth));
  const mark = uniform(new THREE.Color(dress.mark));
  const tint = uniform(new THREE.Vector3(...skin));
  mat.colorNode = Fn(() => {
    const c = texture(colour, uv()).rgb;
    const z = texture(zones, uv());
    // Where two colours meet they share the place; the picture itself is half grey there.
    const both = z.x.add(z.y).toVar();
    const dye = cloth.mul(z.x).add(mark.mul(z.y)).div(both.max(0.01)).mul(2);
    return c.mul(mix(mix(vec3(1), dye, both.mul(2).saturate()), tint, z.z)).mul(mix(0.55, 1, open()));
  })();
  return mat;
}

export function skinMaterial(colour: THREE.Texture, relief: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new SkinMaterial();
  surface(mat, relief, 1);
  mat.colorNode = Fn(() => texture(colour, uv()).rgb.mul(mix(vec3(0.62, 0.45, 0.4), vec3(1), open())))();
  return mat;
}

/** Has to be drawn after everything solid: thin strands let through what is behind them, and where
 *  nothing is yet the scene outside the room would shine through the head. */
export function hairMaterial(strands: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    side: THREE.DoubleSide, alphaTest: 0.3, roughness: 0.5, metalness: 0, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  // The normals are those of a round head and hold for both sides of a card.
  mat.normalNode = normalViewGeometry;
  const c = texture(strands, uv());
  mat.colorNode = c.rgb.mul(mix(0.45, 1, open()));
  mat.opacityNode = c.a;
  mat.alphaToCoverage = true;
  mat.aoNode = open();
  return mat;
}
