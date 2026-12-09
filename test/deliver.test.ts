import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

test("dry run report lists the plan and writes no files", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  const s = spin(dir, "dry");
  assert.match(s.report, /dry run/);
  assert.match(s.report, /## Plan\n\n### Documents\/ \(1\)\n- a\.txt\n/);
  assert.ok(!fs.existsSync(path.join(dir, ".mahoraga")));
});

test("applied report is saved as last-report.md", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  const s = spin(dir, "apply");
  assert.match(s.report, /all files present and unchanged/);
  assert.equal(fs.readFileSync(path.join(dir, ".mahoraga/last-report.md"), "utf8"), s.report);
});

test("report groups by folder, shows renames, corrections and next steps", (t) => {
  const dir = tmpFolder(t, { "My Notes.TXT": "n", "b.txt": "b", "c.png": "c" });
  const s = spin(dir, "apply");
  assert.match(s.report, /### Documents\/ \(2\)\n- My Notes\.TXT → my-notes\.txt\n- b\.txt\n/);
  assert.match(s.report, /### Images\/ \(1\)\n- c\.png\n/);
  assert.match(s.report, /## Next\n- `mahoraga undo <folder>` reverses this spin\./);
  fs.mkdirSync(path.join(dir, "Notes"));
  fs.renameSync(path.join(dir, "Documents/my-notes.txt"), path.join(dir, "Notes/my-notes.txt"));
  const s2 = spin(dir, "apply");
  assert.match(s2.report, /## Corrections noticed\n.*\n- Documents\/my-notes\.txt → Notes\/my-notes\.txt/);
});
