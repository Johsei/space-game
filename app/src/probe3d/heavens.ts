// How the starry sky stands over the ground. Plain arithmetic, no picture.
import * as THREE from "three";

/** Obliquity of the ecliptic, J2000, radians. */
const TILT = (84381.448 / 3600) * (Math.PI / 180);

/** How the stars stand (from ecliptic axes) over a ground with its North Pole at `pole` and the Sun at `sun`: as on a
 *  day when the Sun is that high over the equator, or nearly, if there is no such day. */
export function starsFor(pole: THREE.Vector3, sun: THREE.Vector3): THREE.Quaternion {
  const north = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT));
  const s = THREE.MathUtils.clamp(pole.dot(sun) / Math.sin(TILT), -1, 1);
  const axes = (up: THREE.Vector3, to: THREE.Vector3) => {
    const side = new THREE.Vector3().crossVectors(up, to).normalize();
    return new THREE.Matrix4().makeBasis(side, up, new THREE.Vector3().crossVectors(side, up));
  };
  const here = axes(pole, sun);
  return new THREE.Quaternion().setFromRotationMatrix(here.multiply(axes(north, new THREE.Vector3(Math.sqrt(1 - s * s), s, 0)).transpose()));
}

/** Colour of a star of `k` kelvin, paler than a black body, as eyes see it. */
export function starColor(k: number): [number, number, number] {
  const t = Math.min(Math.max((k - 2800) / 9000, 0), 1);
  return t < 0.36 ? [1, 0.62 + 1.0 * t, 0.36 + 1.72 * t] : [1 - 0.62 * (t - 0.36), 0.98 - 0.25 * (t - 0.36), 1];
}
