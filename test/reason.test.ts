import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanName, folderFor, reason } from "../src/reason.js";
import { understand, DEFAULT_RULES } from "../src/understand.js";
import { tmpFolder } from "./helpers.js";

test("cleans odd names", () => {
  assert.equal(cleanName("My Photo.JPG"), "my-photo.jpg");
  assert.equal(cleanName("Report Final_v2.PDF"), "report-final-v2.pdf");
  assert.equal(cleanName("  lots   of   space .txt"), "lots-of-space.txt");
  assert.equal(cleanName("party 🎉 time.png"), "party-time.png");
  assert.equal(cleanName("café.md"), "cafe.md");
  assert.equal(cleanName("🎉.png"), "file.png");
  assert.equal(cleanName("noext"), "noext");
  assert.equal(cleanName(".bashrc"), "bashrc");
});

test("sorts by extension, unknown goes to Other", () => {
  assert.equal(folderFor("a.JPG", DEFAULT_RULES.folders), "Images");
  assert.equal(folderFor("a.xyz", DEFAULT_RULES.folders), "Other");
  assert.equal(folderFor("noext", DEFAULT_RULES.folders), "Other");
});

test("never plans two files onto one name, even differing only by case", (t) => {
  // Built in memory, not on disk: a case-insensitive disk (macOS, Windows) can't hold all three names.
  const base = understand(tmpFolder(t), "dry");
  const s = { ...base, batch: ["NOTES.txt", "Notes.TXT", "notes.txt"] };
  const tos = reason(s, (rel) => rel.toLowerCase() === "documents/notes.txt").actions.map((a) => a.to.toLowerCase());
  assert.equal(new Set(tos).size, 3);
  assert.ok(!tos.includes("documents/notes.txt"));
});
