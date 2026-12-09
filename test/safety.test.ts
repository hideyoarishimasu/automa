import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { snapshot, tmpFolder } from "./helpers.js";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.js");
const NAMES = ["a.txt", "A.TXT", "My Photo.JPG", "song.mp3", "x.xyz", "🎉 party.png", "noext", "Report_v2.PDF", "b c.zip"];

/** Tiny seeded random so failures can be replayed. */
function rng(seed: number): () => number {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

test("never lose a file: 100 random spins and undos keep every original hash", (t) => {
  const rand = rng(42);
  const dir = tmpFolder(t);
  const expected: string[] = [];
  let n = 0;
  for (let i = 0; i < 100; i++) {
    const r = rand();
    if (r < 0.5) {
      const name = `${n++}-${NAMES[Math.floor(rand() * NAMES.length)]}`;
      // Small content pool so duplicates happen often.
      const content = `content ${Math.floor(rand() * 8)}`;
      fs.writeFileSync(path.join(dir, name), content);
      expected.push(content);
    } else if (r < 0.8) spin(dir, "apply", 1 + Math.floor(rand() * 5));
    else undoLast(dir);
  }
  assert.deepEqual(Object.values(snapshot(dir, true)).sort(), expected.sort());
});

test("crash mid-Act: undo restores everything", (t) => {
  const files = Object.fromEntries(NAMES.map((n, i) => [`${i}-${n}`, `c${i}`]));
  const dir = tmpFolder(t, files);
  const before = snapshot(dir);
  const r = spawnSync(process.execPath, [CLI, "spin", dir, "--apply"], { env: { ...process.env, MAHORAGA_TEST_CRASH_AFTER: "4" } });
  assert.equal(r.status, 99);
  assert.notDeepEqual(snapshot(dir), before);
  assert.equal(undoLast(dir).code, 0);
  assert.deepEqual(snapshot(dir), before);
});

test("CLI exit codes: 0 ok, 2 bad input or refused folder", (t) => {
  const run = (...args: string[]) => spawnSync(process.execPath, [CLI, ...args]).status;
  assert.equal(run("spin", tmpFolder(t, { "a.txt": "a" })), 0);
  assert.equal(run("nonsense"), 2);
  assert.equal(run("spin", tmpFolder(t, { ".git/HEAD": "x" }), "--apply"), 2);
});
