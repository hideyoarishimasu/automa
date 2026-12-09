import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { loadHashCache } from "../src/retrieve.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

test("applied spins remember hashes of sorted files, including ones they just moved", (t) => {
  const dir = tmpFolder(t, { "Images/old.png": "aaaa", "new.png": "bbbb" });
  spin(dir, "apply");
  const files = loadHashCache(dir).files;
  assert.deepEqual(Object.keys(files).sort(), ["Images/new.png", "Images/old.png"]);
  assert.match(files["Images/new.png"]?.hash ?? "", /^4:[0-9a-f]{64}$/);
});

test("a duplicate is still found when the keeper's hash comes from the cache", (t) => {
  const dir = tmpFolder(t, { "Images/cat.png": "meow" });
  spin(dir, "apply"); // fills the cache
  fs.writeFileSync(path.join(dir, "cat copy.png"), "meow");
  const s = spin(dir, "apply");
  assert.equal(s.actions[0]?.kind, "quarantine");
});

test("a stale cache entry can't cause a wrong quarantine", (t) => {
  const dir = tmpFolder(t, { "Images/cat.png": "meow" });
  spin(dir, "apply");
  // Change the sorted file's content but keep its size and time, so the cache looks valid.
  const p = path.join(dir, "Images/cat.png");
  const st = fs.statSync(p);
  fs.writeFileSync(p, "purr");
  fs.utimesSync(p, st.atime, st.mtime);
  fs.writeFileSync(path.join(dir, "cat copy.png"), "meow"); // matches the OLD content only
  const s = spin(dir, "apply");
  assert.equal(s.actions[0]?.kind, "move", "not a duplicate of the current cat.png");
});

test("a dry run writes no cache", (t) => {
  const dir = tmpFolder(t, { "Images/a.png": "a", "b.png": "b" });
  spin(dir, "dry");
  assert.ok(!fs.existsSync(path.join(dir, ".mahoraga")));
});
