import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { act } from "../src/act.js";
import { plan } from "../src/plan.js";
import { reason } from "../src/reason.js";
import { retrieve } from "../src/retrieve.js";
import { understand } from "../src/understand.js";
import { validate } from "../src/validate.js";
import { snapshot, tmpFolder } from "./helpers.js";

test("passes when every file is intact", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", "b.png": "b" });
  const s = validate(act(reason(retrieve(plan(understand(dir, "apply"))))));
  assert.equal(s.rolledBack, false);
  assert.deepEqual(s.problems, []);
});

test("a changed file rolls the whole spin back", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", "b.png": "b" });
  const before = snapshot(dir);
  const moved = act(reason(retrieve(plan(understand(dir, "apply")))));
  fs.writeFileSync(path.join(dir, "Images/b.png"), "tampered");
  const s = validate(moved);
  assert.equal(s.rolledBack, true);
  assert.ok(s.problems.some((p) => p.startsWith("changed:")));
  assert.deepEqual(Object.keys(snapshot(dir)).sort(), Object.keys(before).sort());
  assert.ok(!fs.existsSync(path.join(dir, "Documents")));
});
