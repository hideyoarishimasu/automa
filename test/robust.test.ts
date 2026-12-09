import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { act } from "../src/act.js";
import { StateError } from "../src/fsutil.js";
import { acquire, LockedError } from "../src/lock.js";
import { plan } from "../src/plan.js";
import { reason } from "../src/reason.js";
import { retrieve } from "../src/retrieve.js";
import { understand } from "../src/understand.js";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { snapshot, tmpFolder } from "./helpers.js";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.js");

test("a move that fails partway rolls the whole spin back", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", "b.txt": "b", "c.txt": "c" });
  const before = snapshot(dir);
  const planned = reason(retrieve(plan(understand(dir, "apply"))));
  // Something else creates the second target after we planned.
  fs.mkdirSync(path.join(dir, "Documents"));
  fs.writeFileSync(path.join(dir, "Documents/b.txt"), "someone else's");
  const s = act(planned);
  assert.equal(s.rolledBack, true);
  assert.match(s.problems[0] ?? "", /move failed: b\.txt .*already exists/);
  assert.deepEqual(snapshot(dir), { ...before, "Documents/b.txt": "someone else's" });
  assert.ok(fs.readdirSync(path.join(dir, ".mahoraga/spins")).every((f) => f.endsWith(".rolledback")));
});

test("only one spin at a time; a lock from a dead process is taken over", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  const release = acquire(dir);
  assert.throws(() => acquire(dir), LockedError, "second holder in the same folder is refused");
  release();
  // Simulate a crashed run: lock owned by a process that no longer exists.
  const dead = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"]).stdout.toString();
  fs.writeFileSync(path.join(dir, ".mahoraga/lock"), JSON.stringify({ pid: Number(dead) }));
  assert.equal(spin(dir, "apply").actions.length, 1);
  assert.ok(!fs.existsSync(path.join(dir, ".mahoraga/lock")), "lock released after the spin");
});

test("CLI says Busy (exit 2) while another process holds the lock", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  // A real, live process that holds the lock.
  const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"]);
  t.after(() => holder.kill());
  fs.mkdirSync(path.join(dir, ".mahoraga"));
  fs.writeFileSync(path.join(dir, ".mahoraga/lock"), JSON.stringify({ pid: holder.pid }));
  const r = spawnSync(process.execPath, [CLI, "spin", dir, "--apply"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr.toString(), /Busy/);
  assert.ok(fs.existsSync(path.join(dir, "a.txt")));
});

test("a broken state file gives a clear error, not a crash", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", ".mahoraga/memory.json": "{ not json" });
  assert.throws(() => spin(dir, "dry"), StateError);
  const r = spawnSync(process.execPath, [CLI, "spin", dir]);
  assert.equal(r.status, 2);
  assert.match(r.stderr.toString(), /Broken state: can't read .*memory\.json/);
});

test("undo leaves a new file at the old path alone and says where ours went", (t) => {
  const dir = tmpFolder(t, { "a.txt": "ours" });
  spin(dir, "apply");
  fs.writeFileSync(path.join(dir, "a.txt"), "a new one");
  const r = undoLast(dir);
  assert.equal(r.code, 1);
  assert.match(r.message, /a\.txt \(a different file is there now; yours is still at Documents\/a\.txt\)/);
  assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "a new one");
  assert.equal(fs.readFileSync(path.join(dir, "Documents/a.txt"), "utf8"), "ours");
});

test("undo skips log entries that point outside the folder", (t) => {
  const outer = tmpFolder(t, { "victim.txt": "keep me here" });
  const dir = path.join(outer, "inside");
  fs.mkdirSync(path.join(dir, ".mahoraga/spins"), { recursive: true });
  fs.writeFileSync(path.join(dir, "x.txt"), "x");
  const log = { version: 1, actions: [{ from: "../victim-moved.txt", to: "../victim.txt", kind: "move" }], fingerprints: {}, createdDirs: ["../"] };
  fs.writeFileSync(path.join(dir, ".mahoraga/spins/20260101-000000-000.json"), JSON.stringify(log));
  const r = undoLast(dir);
  assert.equal(r.code, 1);
  assert.match(r.message, /points outside the folder/);
  assert.equal(fs.readFileSync(path.join(outer, "victim.txt"), "utf8"), "keep me here");
  assert.ok(!fs.existsSync(path.join(outer, "victim-moved.txt")));
});
