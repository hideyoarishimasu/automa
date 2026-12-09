import assert from "node:assert/strict";
import { test } from "node:test";
import { plan } from "../src/plan.js";
import { understand } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

test("picks top-level, non-hidden files only", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", ".hidden": "h", "sub/b.txt": "b" });
  assert.deepEqual(plan(understand(dir, "dry")).batch, ["a.txt"]);
});

test("caps the batch and counts the rest as deferred", (t) => {
  const files: Record<string, string> = {};
  for (let i = 0; i < 30; i++) files[`f${String(i).padStart(2, "0")}.txt`] = String(i);
  const s = plan(understand(tmpFolder(t, files), "dry"));
  assert.equal(s.batch.length, 25);
  assert.equal(s.deferred, 5);
});
