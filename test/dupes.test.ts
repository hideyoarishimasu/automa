import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { purge } from "../src/purge.js";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { snapshot, tmpFolder } from "./helpers.js";

test("duplicates in one batch: shortest name stays, the rest go to quarantine", (t) => {
  const dir = tmpFolder(t, { "a copy.txt": "same", "a.txt": "same", "c.txt": "other" });
  const s = spin(dir, "apply");
  const q = s.actions.filter((a) => a.kind === "quarantine");
  assert.equal(q.length, 1);
  assert.equal(q[0]?.from, "a copy.txt");
  assert.equal(q[0]?.dupeOf, "Documents/a.txt");
  assert.ok(fs.existsSync(path.join(dir, q[0]?.to ?? "")));
  assert.match(s.report, /1 duplicate quarantined/);
  assert.match(s.report, /- a copy\.txt \(same as Documents\/a\.txt\)/);
});

test("a new file matching an organized one is quarantined", (t) => {
  const dir = tmpFolder(t, { "Images/cat.png": "meow", "cat copy.png": "meow", "dog.png": "woof" });
  const s = spin(dir, "apply");
  assert.deepEqual(s.actions.map((a) => [a.from, a.kind]), [["cat copy.png", "quarantine"], ["dog.png", "move"]]);
});

test("undo brings quarantined files back", (t) => {
  const dir = tmpFolder(t, { "a.txt": "same", "b.txt": "same" });
  const before = snapshot(dir);
  spin(dir, "apply");
  undoLast(dir);
  assert.deepEqual(snapshot(dir), before);
});

test("purge lists by default, deletes only old quarantine with --apply", (t) => {
  const dir = tmpFolder(t, { "a.txt": "same", "b.txt": "same" });
  const s = spin(dir, "apply");
  const now = new Date();
  assert.equal(purge(dir, false, 30, now).files, 0, "too new to purge");
  const later = new Date(now.getTime() + 31 * 86_400_000);
  assert.deepEqual(purge(dir, false, 30, later), { spins: [s.id], files: 1 });
  assert.ok(fs.existsSync(path.join(dir, ".mahoraga/quarantine", s.id)), "dry run deletes nothing");
  purge(dir, true, 30, later);
  assert.ok(!fs.existsSync(path.join(dir, ".mahoraga/quarantine", s.id)));
  assert.ok(fs.existsSync(path.join(dir, ".mahoraga/spins", `${s.id}.purged`)));
  assert.ok(fs.existsSync(path.join(dir, "Documents/a.txt")), "the kept copy is untouched");
});
