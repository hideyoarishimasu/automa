import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { snapshot, tmpFolder } from "./helpers.js";

const DAY = 86_400_000;
const age = (p: string, days: number): void => {
  const t = new Date(Date.now() - days * DAY);
  fs.utimesSync(p, t, t);
};
const rules = (days: number | null): string => JSON.stringify({ version: 1, folders: { Images: ["png"], Documents: ["txt"] }, renameStyle: "kebab", archiveAfterDays: days });

test("archiving is off by default", (t) => {
  const dir = tmpFolder(t, { "Images/old.png": "o" });
  age(path.join(dir, "Images/old.png"), 1000);
  assert.equal(spin(dir, "apply").actions.length, 0);
});

test("old sorted files move to Archive/<folder>/, new ones stay; undo restores", (t) => {
  const dir = tmpFolder(t, { ".mahoraga/rules.json": rules(180), "Images/old.png": "o", "Images/new.png": "n", "loose.txt": "l" });
  age(path.join(dir, "Images/old.png"), 200);
  const before = snapshot(dir);
  const s = spin(dir, "apply");
  assert.deepEqual(s.actions.map((a) => [a.kind, a.to]).sort(), [["archive", "Archive/Images/old.png"], ["move", "Documents/loose.txt"]]);
  assert.ok(fs.existsSync(path.join(dir, "Images/new.png")));
  assert.match(s.report, /### Archived, old \(1\)\n- Images\/old\.png → Archive\/Images\/old\.png/);
  undoLast(dir);
  assert.deepEqual(snapshot(dir), before);
  assert.ok(!fs.existsSync(path.join(dir, "Archive")), "undo removes the Archive folder it made");
});

test("archive picks share the batch limit with loose files", (t) => {
  const files: Record<string, string> = { ".mahoraga/rules.json": rules(1) };
  for (let i = 0; i < 4; i++) files[`Images/o${i}.png`] = `o${i}`;
  for (let i = 0; i < 4; i++) files[`l${i}.txt`] = `l${i}`;
  const dir = tmpFolder(t, files);
  for (let i = 0; i < 4; i++) age(path.join(dir, `Images/o${i}.png`), 5);
  const s = spin(dir, "dry", 6);
  assert.equal(s.batch.length, 6);
  assert.equal(s.archivePicks.length, 2);
  assert.equal(s.deferred, 2);
});

test("archive is its own rule: auto runs hold it until trusted", (t) => {
  const dir = tmpFolder(t, { ".mahoraga/rules.json": rules(30), "Images/old.png": "o" });
  age(path.join(dir, "Images/old.png"), 60);
  const s = spin(dir, "auto");
  assert.equal(s.held[0]?.kind, "archive");
});
