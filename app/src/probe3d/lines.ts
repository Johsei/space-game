// Thin lights and seams indoors. A strip of light 12 mm wide is narrower than a pixel a few metres away; as a box it breaks
// up into dashes that flicker with every step. As a line it is never drawn narrower than about a pixel and a half, only
// fainter, so that it stays as bright as it would be. `Kit.line` makes the shapes.
import {
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cross, dot, Fn, length, max, materialColor, modelWorldMatrix, normalGeometry, normalize,
  positionGeometry, screenSize, uniform, uv, varyingProperty, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { ADDED, KEEP_NORMALS } from "./normals";

/** Least width in pixels: two rows of them always share a line. */
const LEAST_PX = 1.6;

/** `floor`: it lies flat on the ground and looks narrower at a flat angle. */
function ribbon(mat: THREE.MeshBasicNodeMaterial, floor: boolean) {
  const share = varyingProperty("float", "vLineShare");
  mat.vertexNode = Fn(() => {
    const at = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.toVar();
    const way = normalize(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz).toVar();
    const to = cameraPosition.sub(at).toVar();
    const far = length(to).toVar();
    const look = to.div(far).toVar();
    const side = normalize(cross(way, look).add(vec3(0, 1e-5, 0))).toVar();
    const wide = uv().y.toVar();
    if (floor) wide.mulAssign(max(dot(normalize(cross(way, vec3(0, 1, 0))), side).abs(), 0.02));
    const pixel = far.mul(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y));
    const drawn = max(wide, pixel.mul(LEAST_PX)).toVar();
    share.assign(wide.div(drawn));
    // Towards the eye by its own width, or half of it would be in the wall.
    const out = at.add(side.mul(drawn.mul(0.5).mul(uv().x))).add(look.mul(drawn.add(uv().y.mul(0.5))));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(out, 1)));
  })();
  return share;
}

/** A line of light; `emissive` and `emissiveIntensity` as with other lamps. */
export class LightLine extends THREE.MeshBasicNodeMaterial {
  readonly emissive: THREE.Color;

  constructor(color: string, public emissiveIntensity: number) {
    super({ ...ADDED, side: THREE.DoubleSide, mrtNode: KEEP_NORMALS });
    this.emissive = this.color.set(color);
    const share = ribbon(this, false);
    const power = uniform(1).onRenderUpdate(() => this.emissiveIntensity);
    this.colorNode = vec4(materialColor.mul(share).mul(power), 1);
  }
}

/** A joint between plates: it darkens what is behind it and leaves the share of the room alone. */
export function seam(floor: boolean): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, mrtNode: KEEP_NORMALS, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  mat.colorNode = vec4(0.004, 0.005, 0.006, ribbon(mat, floor).mul(0.88));
  return mat;
}
