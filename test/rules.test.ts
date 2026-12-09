import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { StateError } from "../src/fsutil.js";
import { checkRules, folderNameProblem } from "../src/rules.js";
import { loadRules } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/cli.js");
const rulesWith = (r: unknown): Record<string, string> => ({ ".mahoraga/rules.json": JSON.stringify(r) });

test("folder names that could escape the folder are refused", () => {
  for (const n of ["../outside", "a/b", "a\\b", ".hidden", "..", "", " lead", "trail ", "Other", "archive", ".mahoraga", "CON", "lpt1"]) {
    assert.notEqual(folderNameProblem(n), null, JSON.stringify(n));
  }
  for (const n of ["Images", "Tax Returns", "2026_photos", "3d-models"]) assert.equal(folderNameProblem(n), null, n);
});

test("a rules.json with an unsafe folder stops the spin with a clear message", (t) => {
  const dir = tmpFolder(t, { ...rulesWith({ folders: { "../evil": ["txt"] } }), "a.txt": "a" });
  assert.throws(() => loadRules(dir), (e: unknown) => e instanceof StateError && /folder "\.\.\/evil"/.test(e.message));
  const r = spawnSync(process.execPath, [CLI, "spin", dir, "--apply"]);
  assert.equal(r.status, 2);
});

test("extensions and words are tidied", () => {
  const r = checkRules("rules.json", { folders: { Images: [".PNG", "jpg", " .Gif "] }, names: { Taxes: [" Return "] } });
  assert.deepEqual(r.folders, { Images: ["png", "jpg", "gif"] });
  assert.deepEqual(r.names, { Taxes: ["return"] });
});

test("wrong shapes are named", () => {
  assert.throws(() => checkRules("f", { folders: ["png"] }), /"folders" must be an object/);
  assert.throws(() => checkRules("f", { folders: { Images: "png" } }), /must be a list of text/);
  assert.throws(() => checkRules("f", { ignore: "*.log" }), /"ignore" must be a list/);
  assert.throws(() => checkRules("f", { archiveAfterDays: -3 }), /whole number of days/);
  assert.deepEqual(checkRules("f", { archiveAfterDays: null }), { archiveAfterDays: null });
});

test("CLI prints its version and help", () => {
  const v = spawnSync(process.execPath, [CLI, "--version"]);
  assert.equal(v.status, 0);
  assert.match(v.stdout.toString(), /^mahoraga \d+\.\d+\.\d+/);
  const h = spawnSync(process.execPath, [CLI, "help"]);
  assert.equal(h.status, 0);
  assert.match(h.stdout.toString(), /mahoraga spin <folder>/);
});
