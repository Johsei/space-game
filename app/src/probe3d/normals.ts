// The picture of a scene also holds the direction of every surface (`normal`); the contact
// shadows are made of it. Packed into 0..1, so that 4 bytes a pixel do. Where it is missing, everything counts as deep in shadow.
import { mrt, normalView, output, packNormalToRGB, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

/** What a scene with contact shadows draws. Without a blend mode of its own three.js overwrites the
 *  normals with whatever comes last, light and gas too, also where they are invisible. */
export const sceneOutputs = () => mrt({ output, normal: packNormalToRGB(normalView) })
  .setBlendMode("normal", new THREE.BlendMode(THREE.MaterialBlending));

/** For every material of light, gas or glass: leaves the normals behind it as they are. */
export const KEEP_NORMALS = mrt({ normal: vec4(0) });

/** Light that is added to what is behind it and leaves the share of the picture that is covered alone:
 *  a room is laid over the scene outside by that share. */
export const ADDED = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;
