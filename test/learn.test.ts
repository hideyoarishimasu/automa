import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

test("suggests a rule once a type lands in Other 3 times, only once", (t) => {
  const dir = tmpFolder(t, { "a.xyz": "a", "b.xyz": "b" });
  assert.deepEqual(spin(dir, "apply").newSuggestions, []);
  fs.writeFileSync(path.join(dir, "c.xyz"), "c");
  const s = spin(dir, "apply");
  assert.deepEqual(s.newSuggestions.map((x) => x.value), ["xyz"]);
  assert.equal(s.memory.spins, 2);
  fs.writeFileSync(path.join(dir, "d.xyz"), "d");
  assert.deepEqual(spin(dir, "apply").newSuggestions, []);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, ".mahoraga/suggestions.json"), "utf8"));
  assert.equal(saved.version, 1);
  assert.equal(saved.items.length, 1);
});
