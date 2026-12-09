import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { setTrust } from "../src/suggest.js";
import type { SpinState } from "../src/types.js";
import { watch } from "../src/watch.js";
import { tmpFolder } from "./helpers.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until cond() is true, or fails after ms. */
async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out");
    await sleep(25);
  }
}

test("tidies existing files at start, then new ones as they land", async (t) => {
  const dir = tmpFolder(t, { "first.txt": "1" });
  setTrust(dir, "Documents", "act");
  const spins: SpinState[] = [];
  const w = watch(dir, { quietMs: 50, onSpin: (s) => spins.push(s) });
  t.after(() => w.close());
  await until(() => fs.existsSync(path.join(dir, "Documents/first.txt")));
  fs.writeFileSync(path.join(dir, "Second File.txt"), "2");
  await until(() => fs.existsSync(path.join(dir, "Documents/second-file.txt")));
});

test("untrusted rules wait, nothing moves", async (t) => {
  const dir = tmpFolder(t, { "pic.png": "p" });
  const spins: SpinState[] = [];
  const w = watch(dir, { quietMs: 50, onSpin: (s) => spins.push(s) });
  t.after(() => w.close());
  await until(() => spins.length > 0);
  assert.equal(spins[0]?.held.length, 1);
  assert.ok(fs.existsSync(path.join(dir, "pic.png")));
});

test("a burst of files leads to one spin after the quiet period", async (t) => {
  const dir = tmpFolder(t);
  setTrust(dir, "Documents", "act");
  const spins: SpinState[] = [];
  const w = watch(dir, { quietMs: 200, onSpin: (s) => spins.push(s) });
  t.after(() => w.close());
  await until(() => spins.length === 1); // the start-up spin
  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(path.join(dir, `f${i}.txt`), String(i));
    await sleep(20);
  }
  await until(() => spins.length >= 2);
  await sleep(400); // our own moves must not trigger more spins with work in them
  assert.equal(spins[1]?.actions.length, 5);
  assert.ok(spins.slice(2).every((s) => s.actions.length === 0));
});
