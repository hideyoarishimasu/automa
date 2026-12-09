import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { checkPolicy, DEFAULT_RULES, RefusedError, understand } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

test("loads default rules and empty memory on a fresh folder", (t) => {
  const s = understand(tmpFolder(t), "dry");
  assert.deepEqual(s.rules, DEFAULT_RULES);
  assert.equal(s.memory.spins, 0);
});

test("loads saved rules", (t) => {
  const dir = tmpFolder(t, { ".mahoraga/rules.json": JSON.stringify({ version: 1, folders: { X: ["x"] }, renameStyle: "kebab" }) });
  assert.deepEqual(understand(dir, "dry").rules.folders, { X: ["x"] });
});

test("refuses .git folders, home root, filesystem root and missing folders", (t) => {
  assert.throws(() => checkPolicy(tmpFolder(t, { ".git/HEAD": "x" })), RefusedError);
  assert.throws(() => checkPolicy(os.homedir()), RefusedError);
  assert.throws(() => checkPolicy(path.parse(process.cwd()).root), RefusedError);
  assert.throws(() => checkPolicy(path.join(tmpFolder(t), "nope")), RefusedError);
  if (fs.existsSync("/etc")) assert.throws(() => checkPolicy("/etc"), RefusedError);
});
