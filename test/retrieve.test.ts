import assert from "node:assert/strict";
import { test } from "node:test";
import { plan } from "../src/plan.js";
import { retrieve } from "../src/retrieve.js";
import { understand } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

test("fingerprints are size plus sha256, equal for equal content", (t) => {
  const s = retrieve(plan(understand(tmpFolder(t, { "a.txt": "same", "b.txt": "same", "c.txt": "other" }), "dry")));
  assert.match(s.fingerprints["a.txt"] ?? "", /^4:[0-9a-f]{64}$/);
  assert.equal(s.fingerprints["a.txt"], s.fingerprints["b.txt"]);
  assert.notEqual(s.fingerprints["a.txt"], s.fingerprints["c.txt"]);
});
