/** Step 8, Learn: count file types that land in Other and words that repeat in names, and suggest rules. */
import * as fs from "node:fs";
import * as path from "node:path";
import { readJson, writeJson } from "./fsutil.js";
import { folderFor, nameWords } from "./reason.js";
import { HASH_CACHE_FILE } from "./retrieve.js";
import { recordClean, recordUndo, ruleOf } from "./trust.js";
import { OTHER, STATE_DIR, type HashCache, type Memory, type Rules, type SpinState, type Suggestion, type Suggestions } from "./types.js";

// GUESS: a type seen 3 times in Other is worth a rule.
export const SUGGEST_AFTER = 3;
// GUESS: a word needs more evidence than a type, since many words are noise.
export const SUGGEST_NAME_AFTER = 5;

// Words too common or vague to make a folder from.
const STOP_WORDS = new Set([
  "copy", "final", "draft", "new", "old", "file", "files", "image", "img", "photo", "pic", "picture", "document", "doc",
  "untitled", "version", "edit", "edited", "the", "and", "for", "with", "from", "dsc", "dcim", "scan", "export", "backup",
]);

/** Words worth counting: 4+ letters, not numbers, not stop words, not already a rule or an extension. */
export function countableWords(name: string, rules: Rules): string[] {
  const taken = new Set(Object.values(rules.names).flat());
  const exts = new Set(Object.values(rules.folders).flat());
  return [...new Set(nameWords(name))].filter((w) =>
    w.length >= 4 && !/^\d+$/.test(w) && !STOP_WORDS.has(w) && !taken.has(w) && !exts.has(w));
}

/** Pure: new memory after this spin. */
export function updateMemory(memory: Memory, s: SpinState): Memory {
  const unknownTypes = { ...memory.unknownTypes };
  const words = { ...memory.nameWords };
  // Only loose files count. Re-sorted files were counted when they first arrived.
  for (const f of s.actions.filter((a) => a.kind === "move" && !a.from.includes("/")).map((a) => a.from)) {
    const ext = path.extname(f).slice(1).toLowerCase();
    if (ext && folderFor(f, s.rules.folders, s.rules.names) === OTHER) unknownTypes[ext] = (unknownTypes[ext] ?? 0) + 1;
    for (const w of countableWords(f, s.rules)) words[w] = (words[w] ?? 0) + 1;
  }
  // Your corrections: what kind of file you moved, and where to.
  const corrections = { ...memory.corrections };
  for (const c of s.corrections) {
    const to = c.to.split("/")[0] ?? "";
    const ext = path.extname(c.to).slice(1).toLowerCase();
    const keys = [...(ext ? [`ext:${ext}>${to}`] : []), ...countableWords(c.to, s.rules).map((w) => `word:${w}>${to}`)];
    for (const k of keys) corrections[k] = (corrections[k] ?? 0) + 1;
  }
  const used = new Set(s.actions.map(ruleOf));
  const next = recordClean({ ...memory, spins: memory.spins + 1, unknownTypes, nameWords: words, corrections }, used);
  // A rule you had to correct loses its trust.
  return recordUndo(next, new Set(s.corrections.map((c) => c.from.split("/")[0] ?? "")));
}

const title = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

/** Pure: suggestions not already pending or rejected. */
export function newSuggestions(memory: Memory, pending: Suggestions): Suggestion[] {
  const known = new Set(pending.items.map((i) => i.id));
  const ext = Object.entries(memory.unknownTypes)
    .filter(([, n]) => n >= SUGGEST_AFTER)
    .map(([value, seen]): Suggestion => ({ id: `ext-${value}`, kind: "ext", value, folder: value.toUpperCase(), seen, status: "pending" }));
  const name = Object.entries(memory.nameWords)
    .filter(([, n]) => n >= SUGGEST_NAME_AFTER)
    .map(([value, seen]): Suggestion => ({ id: `name-${value}`, kind: "name", value, folder: title(value), seen, status: "pending" }));
  const fixes = Object.entries(memory.corrections)
    .filter(([, n]) => n >= SUGGEST_AFTER)
    .map(([key, seen]): Suggestion => {
      const [, kind = "", value = "", folder = ""] = /^(ext|word):(.+)>(.+)$/.exec(key) ?? [];
      const slug = folder.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      return kind === "ext"
        ? { id: `ext-${value}-to-${slug}`, kind: "ext", value, folder, seen, status: "pending" }
        : { id: `name-${value}-to-${slug}`, kind: "name", value, folder, seen, status: "pending" };
    })
    .filter((x) => x.folder !== "");
  return [...ext, ...name, ...fixes].filter((x) => !known.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
}

/** Older suggestion files used `ext` and had no kind. */
export function loadSuggestionsFile(p: string): Suggestions {
  const raw = readJson<{ items: Array<Partial<Suggestion> & { ext?: string }> }>(p, { items: [] });
  const items = raw.items.map((i): Suggestion => ({
    id: i.id ?? `ext-${i.ext ?? ""}`,
    kind: i.kind ?? "ext",
    value: i.value ?? i.ext ?? "",
    folder: i.folder ?? "",
    seen: i.seen ?? 0,
    status: i.status ?? "pending",
  }));
  return { version: 1, items };
}

/** The cache plus the files this spin moved into sorted folders (their hashes were just checked by Validate). */
export function rememberMoved(s: SpinState): HashCache {
  const files = { ...s.hashCache.files };
  for (const a of s.actions) {
    delete files[a.from];
    const hash = s.fingerprints[a.from];
    if (a.kind !== "move" || hash === undefined) continue;
    const st = fs.statSync(path.join(s.root, a.to));
    files[a.to] = { size: st.size, mtimeMs: st.mtimeMs, ino: st.ino, hash };
  }
  return { version: 1, files };
}

export function learn(s: SpinState): SpinState {
  if (!s.apply || s.rolledBack) return s;
  const dir = path.join(s.root, STATE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const memory = updateMemory(s.memory, s);
  writeJson(path.join(dir, "memory.json"), memory);
  if (!fs.existsSync(path.join(dir, "rules.json"))) writeJson(path.join(dir, "rules.json"), s.rules);
  writeJson(path.join(dir, HASH_CACHE_FILE), rememberMoved(s));
  const sugPath = path.join(dir, "suggestions.json");
  const pending = loadSuggestionsFile(sugPath);
  const fresh = newSuggestions(memory, pending);
  if (fresh.length) writeJson(sugPath, { version: 1, items: [...pending.items, ...fresh] });
  return { ...s, memory, newSuggestions: fresh };
}
