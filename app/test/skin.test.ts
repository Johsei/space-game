import assert from "node:assert/strict";
import { it } from "node:test";

import * as THREE from "three/webgpu";

import { dressMaterial, hairMaterial, skinMaterial } from "../src/probe3d/people/skin";

it("everybody shares the same shaders, whatever they wear", () => {
  const t = () => new THREE.Texture();
  const [a, b] = [["#ff0000", "#00ff00"], ["#0000ff", "#ffffff"]].map(([cloth, mark], i) => [
    dressMaterial(t(), t(), t(), { cloth, mark }, [i, 1, 1]), skinMaterial(t(), t()), hairMaterial(t()),
  ]);
  // three.js writes a new shader for every key it has not seen: that stops the picture when somebody walks into it.
  a.forEach((m, i) => assert.equal(m.customProgramCacheKey(), b[i].customProgramCacheKey()));
  assert.equal(new Set(a.map((m) => m.customProgramCacheKey())).size, 3);
  assert.notDeepEqual(a[0].userData.cloth, b[0].userData.cloth);
});
