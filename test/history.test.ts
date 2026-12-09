import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { formatHistory, spinHistory } from "../src/history.js";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

test("empty folder has no history", (t) => {
  assert.equal(formatHistory(spinHistory(tmpFolder(t))), "No spins applied yet.");
});

test("lists spins newest first with status and counts", async (t) => {
  const dir = tmpFolder(t, { "a.txt": "same", "b.txt": "same" });
  spin(dir, "apply");
  await new Promise((r) => setTimeout(r, 5)); // distinct spin ids
  fs.writeFileSync(path.join(dir, "c.png"), "c");
  spin(dir, "apply");
  undoLast(dir);
  const h = spinHistory(dir);
  assert.deepEqual(h.map((e) => e.status), ["undone", "applied"]);
  assert.deepEqual(h[1]?.counts, { move: 1, quarantine: 1, archive: 0 });
  const text = formatHistory(h);
  assert.match(text, /undone\s+1 moved/);
  assert.match(text, /applied\s+1 moved, 1 quarantined/);
});
