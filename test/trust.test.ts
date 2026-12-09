import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { approve, listSuggestions, reject, setTrust, status } from "../src/suggest.js";
import { PROMOTE_AFTER } from "../src/trust.js";
import { loadMemory, loadRules } from "../src/understand.js";
import { undoLast } from "../src/undo.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

const add = (dir: string, name: string, content = name): void => fs.writeFileSync(path.join(dir, name), content);

test("new rules start at ask: auto runs hold them back", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  const s = spin(dir, "auto");
  assert.equal(s.actions.length, 0);
  assert.equal(s.held.length, 1);
  assert.match(s.report, /Waiting for you/);
  assert.ok(fs.existsSync(path.join(dir, "a.txt")));
});

test(`${PROMOTE_AFTER} clean applied spins promote a rule to act`, (t) => {
  const dir = tmpFolder(t);
  for (let i = 0; i < PROMOTE_AFTER; i++) {
    add(dir, `n${i}.txt`);
    spin(dir, "apply");
  }
  assert.equal(loadMemory(dir).trust["Documents"]?.tier, "act");
  add(dir, "late.txt");
  add(dir, "pic.png");
  const s = spin(dir, "auto");
  assert.deepEqual(s.actions.map((a) => a.from), ["late.txt"]);
  assert.deepEqual(s.held.map((a) => a.from), ["pic.png"]);
});

test("undo drops the spin's rules back to ask", (t) => {
  const dir = tmpFolder(t);
  for (let i = 0; i < PROMOTE_AFTER; i++) {
    add(dir, `n${i}.txt`);
    spin(dir, "apply");
  }
  undoLast(dir);
  assert.deepEqual(loadMemory(dir).trust["Documents"], { tier: "ask", cleanSpins: 0 });
});

test("silent only by hand, and the report shows a count", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a", "b.txt": "b" });
  setTrust(dir, "Documents", "silent");
  const s = spin(dir, "auto");
  assert.equal(s.actions.length, 2);
  assert.match(s.report, /plus 2 actions from silent rules/);
  assert.throws(() => setTrust(dir, "Documents", "boss"));
  assert.throws(() => setTrust(dir, "Nope", "act"));
});

test("approve turns a suggestion into a rule; reject hides it", (t) => {
  const dir = tmpFolder(t, { "a.xyz": "1", "b.xyz": "2", "c.xyz": "3", "a.qqq": "4", "b.qqq": "5", "c.qqq": "6" });
  const s = spin(dir, "apply");
  assert.deepEqual(s.newSuggestions.map((x) => x.id), ["ext-qqq", "ext-xyz"]);
  assert.match(listSuggestions(dir), /ext-xyz/);
  approve(dir, "ext-xyz", "Models");
  reject(dir, "ext-qqq");
  assert.deepEqual(loadRules(dir).folders["Models"], ["xyz"]);
  assert.equal(listSuggestions(dir), "No rule suggestions waiting.");
  add(dir, "d.xyz");
  add(dir, "d.qqq");
  const s2 = spin(dir, "apply");
  assert.deepEqual(s2.actions.map((a) => a.to), ["Other/d.qqq", "Models/d.xyz", "Models/a.xyz", "Models/b.xyz", "Models/c.xyz"]);
  assert.deepEqual(s2.newSuggestions, [], "rejected type is not suggested again");
  assert.throws(() => approve(dir, "ext-xyz"));
  assert.match(status(dir), /Models: ask \(4 clean spins to act\)/);
});

test("approving a rule re-sorts files already sitting in Other", (t) => {
  const dir = tmpFolder(t, { "a.xyz": "1", "b.xyz": "2", "c.xyz": "3" });
  spin(dir, "apply");
  assert.ok(fs.existsSync(path.join(dir, "Other/a.xyz")));
  approve(dir, "ext-xyz", "Models");
  const s = spin(dir, "apply");
  assert.deepEqual(s.actions.map((a) => [a.from, a.to, a.kind]), [
    ["Other/a.xyz", "Models/a.xyz", "move"], ["Other/b.xyz", "Models/b.xyz", "move"], ["Other/c.xyz", "Models/c.xyz", "move"],
  ]);
  assert.deepEqual(fs.readdirSync(path.join(dir, "Other")), []);
});

test("status shows the last applied spin", (t) => {
  const dir = tmpFolder(t, { "a.txt": "a" });
  assert.match(status(dir), /Last applied spin: none yet/);
  const s = spin(dir, "apply");
  assert.match(status(dir), new RegExp(`Last applied spin: ${s.id} \\(applied\\)`));
});
