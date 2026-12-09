import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { act } from "../src/act.js";
import { plan } from "../src/plan.js";
import { reason } from "../src/reason.js";
import { retrieve } from "../src/retrieve.js";
import { understand } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

const ready = (dir: string, apply: boolean) => reason(retrieve(plan(understand(dir, apply ? "apply" : "dry"))));

test("dry run touches nothing", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  act(ready(dir, false));
  assert.deepEqual(fs.readdirSync(dir), ["a.txt"]);
});

test("writes the undo log, then moves", (t) => {
  const dir = tmpFolder(t, { "A File.txt": "a" });
  const s = act(ready(dir, true));
  assert.ok(s.logPath && fs.existsSync(s.logPath));
  const log = JSON.parse(fs.readFileSync(s.logPath, "utf8"));
  assert.equal(log.version, 1);
  assert.deepEqual(log.createdDirs, ["Documents"]);
  assert.equal(fs.readFileSync(path.join(dir, "Documents/a-file.txt"), "utf8"), "a");
});
