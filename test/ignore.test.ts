import assert from "node:assert/strict";
import { test } from "node:test";
import { globToRegex, makeIgnore } from "../src/ignore.js";
import { spin } from "../src/wheel.js";
import { tmpFolder } from "./helpers.js";

test("globs match whole names, case-insensitive, with literal dots", () => {
  assert.ok(globToRegex("*.part").test("Movie.PART"));
  assert.ok(!globToRegex("*.part").test("movie.part.mp4"));
  assert.ok(!globToRegex("a.b").test("axb"));
  assert.ok(globToRegex("draft-?.txt").test("draft-1.txt"));
});

test("built-in list covers OS files, partial downloads and lock files", () => {
  const skip = makeIgnore([]);
  for (const n of ["desktop.ini", "Thumbs.db", "big.iso.crdownload", "song.mp3.part", "~$report.docx", "notes.txt~", "x.tmp"]) {
    assert.ok(skip(n), n);
  }
  for (const n of ["report.docx", "partial-results.csv", "download.pdf"]) assert.ok(!skip(n), n);
});

test("spins leave ignored files where they are, and rules.json can add patterns", (t) => {
  const dir = tmpFolder(t, {
    "desktop.ini": "x", "movie.mp4.crdownload": "half", "keep-me.log": "l", "a.txt": "a",
    ".mahoraga/rules.json": JSON.stringify({ version: 1, folders: { Documents: ["txt"] }, ignore: ["*.log"] }),
  });
  const s = spin(dir, "dry");
  assert.deepEqual(s.batch, ["a.txt"]);
});
