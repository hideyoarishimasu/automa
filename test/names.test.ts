import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { countableWords, loadSuggestionsFile } from "../src/learn.js";
import { folderFor, nameRuleFor, nameWords } from "../src/reason.js";
import { approve, listSuggestions } from "../src/suggest.js";
import { DEFAULT_RULES, loadRules } from "../src/understand.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

const add = (dir: string, name: string): void => fs.writeFileSync(path.join(dir, name), name);

test("splits names into words", () => {
  assert.deepEqual(nameWords("Docs/Screenshot 2026-12-09 at 10.15.png"), ["screenshot", "2026", "12", "09", "at", "10", "15"]);
  assert.deepEqual(nameWords("Invoice_ACME-v2.pdf"), ["invoice", "acme", "v2"]);
});

test("name rules beat extension rules, match whole words and plurals", () => {
  const { folders, names } = DEFAULT_RULES;
  assert.equal(folderFor("Screenshot 2026.png", folders, names), "Screenshots");
  assert.equal(folderFor("invoices-march.pdf", folders, names), "Receipts");
  assert.equal(folderFor("photo.png", folders, names), "Images");
  assert.equal(nameRuleFor("receiptless.pdf", names), undefined, "no partial-word matches");
});

test("an old rules.json without name rules gets none, so nothing changes", (t) => {
  const dir = tmpFolder(t, { ".mahoraga/rules.json": JSON.stringify({ version: 1, folders: { Images: ["png"] }, renameStyle: "kebab" }) });
  assert.deepEqual(loadRules(dir).names, {});
});

test("noise words are not counted", () => {
  assert.deepEqual(countableWords("Final copy of Budget 2026 v2.xlsx", DEFAULT_RULES), ["budget"]);
  assert.deepEqual(countableWords("receipt-acme.pdf", DEFAULT_RULES), ["acme"], "words already in a rule are skipped");
});

test("a word in 5 file names becomes a suggestion; approving it re-sorts those files", (t) => {
  const dir = tmpFolder(t);
  for (let i = 1; i <= 5; i++) add(dir, `Tax Return ${2020 + i}.pdf`);
  const s = spin(dir, "apply");
  assert.deepEqual(s.newSuggestions.map((x) => x.id), ["name-return"]);
  assert.match(listSuggestions(dir), /"return" in the name/);
  approve(dir, "name-return", "Taxes");
  assert.deepEqual(loadRules(dir).names["Taxes"], ["return"]);
  const s2 = spin(dir, "apply");
  assert.equal(s2.actions.length, 5);
  assert.ok(s2.actions.every((a) => a.from.startsWith("Documents/") && a.to.startsWith("Taxes/")));
});

test("old suggestion files (ext field, no kind) still load", (t) => {
  const dir = tmpFolder(t, { "s.json": JSON.stringify({ version: 1, items: [{ id: "ext-xyz", ext: "xyz", folder: "XYZ", seen: 3, status: "pending" }] }) });
  assert.deepEqual(loadSuggestionsFile(path.join(dir, "s.json")).items[0], { id: "ext-xyz", kind: "ext", value: "xyz", folder: "XYZ", seen: 3, status: "pending" });
});

test("re-sorting files does not count their words or types again", (t) => {
  const dir = tmpFolder(t);
  for (let i = 1; i <= 5; i++) add(dir, `Tax Return Budget ${i}.pdf`);
  spin(dir, "apply");
  approve(dir, "name-return", "Taxes");
  const s = spin(dir, "apply");
  assert.equal(s.actions.length, 5);
  assert.equal(s.memory.nameWords["budget"], 5, "still 5, not 10");
});

test("accented names stay whole words", () => {
  assert.deepEqual(nameWords("Mon Résumé Café.pdf"), ["mon", "resume", "cafe"]);
});
