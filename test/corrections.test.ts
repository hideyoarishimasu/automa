import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { approve, listSuggestions } from "../src/suggest.js";
import { loadMemory, loadRules } from "../src/understand.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

const mv = (dir: string, from: string, to: string): void => {
  fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
  fs.renameSync(path.join(dir, from), path.join(dir, to));
};

test("moving a sorted file to your own folder is noticed once, and costs the rule its trust", (t) => {
  const dir = tmpFolder(t, { "Tax Return 2024.pdf": "a" });
  spin(dir, "apply");
  mv(dir, "Documents/tax-return-2024.pdf", "Taxes/tax-return-2024.pdf");
  const s = spin(dir, "apply");
  assert.deepEqual(s.corrections, [{ from: "Documents/tax-return-2024.pdf", to: "Taxes/tax-return-2024.pdf" }]);
  const m = loadMemory(dir);
  assert.equal(m.corrections["ext:pdf>Taxes"], 1);
  assert.equal(m.corrections["word:return>Taxes"], 1);
  assert.deepEqual(m.trust["Documents"], { tier: "ask", cleanSpins: 0 });
  assert.deepEqual(spin(dir, "apply").corrections, [], "not counted again");
});

test("three alike corrections become a suggestion, and approving it changes where such files go", (t) => {
  const dir = tmpFolder(t);
  for (const y of [2022, 2023, 2024]) fs.writeFileSync(path.join(dir, `Tax Return ${y}.pdf`), String(y));
  spin(dir, "apply");
  for (const y of [2022, 2023, 2024]) mv(dir, `Documents/tax-return-${y}.pdf`, `Taxes/tax-return-${y}.pdf`);
  const s = spin(dir, "apply");
  assert.deepEqual(s.newSuggestions.map((x) => x.id), ["ext-pdf-to-taxes", "name-return-to-taxes"]);
  assert.match(listSuggestions(dir), /you moved 3 such files there yourself/);
  approve(dir, "name-return-to-taxes");
  assert.deepEqual(loadRules(dir).names["Taxes"], ["return"]);
  fs.writeFileSync(path.join(dir, "Tax Return 2025.pdf"), "2025");
  assert.equal(spin(dir, "apply").actions[0]?.to, "Taxes/tax-return-2025.pdf");
});

test("approving an extension fix takes it away from its old folder", (t) => {
  const dir = tmpFolder(t);
  for (const n of ["a", "b", "c"]) fs.writeFileSync(path.join(dir, `${n}.svg`), n);
  spin(dir, "apply");
  for (const n of ["a", "b", "c"]) mv(dir, `Images/${n}.svg`, `Vectors/${n}.svg`);
  spin(dir, "apply");
  approve(dir, "ext-svg-to-vectors");
  const r = loadRules(dir);
  assert.deepEqual(r.folders["Vectors"], ["svg"]);
  assert.ok(!r.folders["Images"]?.includes("svg"));
});
