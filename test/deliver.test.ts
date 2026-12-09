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
  assert.match(s.report, /a\.txt -> Documents\/a\.txt/);
  assert.ok(!fs.existsSync(path.join(dir, ".mahoraga")));
});

test("applied report is saved as last-report.md", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  const s = spin(dir, "apply");
  assert.match(s.report, /all files present and unchanged/);
  assert.equal(fs.readFileSync(path.join(dir, ".mahoraga/last-report.md"), "utf8"), s.report);
});
