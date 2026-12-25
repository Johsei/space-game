import assert from "node:assert/strict";
import { it } from "node:test";

import { trueHeight } from "../src/whole-screen";

const screen = { width: 393, height: 852 };

it("knows when Safari has lost the height of the status bar, and only then", () => {
  // Jojo's phone on 25.12.2026, and the same upright
  assert.equal(trueHeight({ standalone: true, width: 852, height: 334, screen }), 393);
  assert.equal(trueHeight({ standalone: true, width: 393, height: 793, screen }), 852);
  assert.equal(trueHeight({ standalone: true, width: 852, height: 393, screen }), undefined);
  // A tab with its bars, a keyboard, half a turn, a window on a tablet
  assert.equal(trueHeight({ standalone: false, width: 852, height: 334, screen }), undefined);
  assert.equal(trueHeight({ standalone: true, width: 393, height: 508, screen }), undefined);
  assert.equal(trueHeight({ standalone: true, width: 393, height: 334, screen }), undefined);
  assert.equal(trueHeight({ standalone: true, width: 1180, height: 780, screen: { width: 820, height: 1180 } }), undefined);
});
