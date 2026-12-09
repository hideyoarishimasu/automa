/** Step 8, Learn: count file types that land in Other and suggest rules for them. */
import * as fs from "node:fs";
import * as path from "node:path";
import { readJson, writeJson } from "./fsutil.js";
import { folderFor } from "./reason.js";
import { recordClean, ruleOf } from "./trust.js";
import { OTHER, STATE_DIR, type Memory, type SpinState, type Suggestion, type Suggestions } from "./types.js";

// GUESS: a type seen 3 times in Other is worth a rule.
export const SUGGEST_AFTER = 3;

/** Pure: new memory after this spin. */
export function updateMemory(memory: Memory, s: SpinState): Memory {
  const unknownTypes = { ...memory.unknownTypes };
  for (const f of s.actions.filter((a) => a.kind === "move").map((a) => a.from)) {
    const ext = path.extname(f).slice(1).toLowerCase();
    if (ext && folderFor(f, s.rules.folders) === OTHER) unknownTypes[ext] = (unknownTypes[ext] ?? 0) + 1;
  }
  const used = new Set(s.actions.map(ruleOf));
  return recordClean({ ...memory, spins: memory.spins + 1, unknownTypes }, used);
}

/** Pure: suggestions not already pending or rejected. */
export function newSuggestions(memory: Memory, pending: Suggestions): Suggestion[] {
  const known = new Set(pending.items.map((i) => i.ext));
  return Object.entries(memory.unknownTypes)
    .filter(([ext, n]) => n >= SUGGEST_AFTER && !known.has(ext))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ext, seen]) => ({ id: `ext-${ext}`, ext, folder: ext.toUpperCase(), seen, status: "pending" as const }));
}

export function learn(s: SpinState): SpinState {
  if (!s.apply || s.rolledBack) return s;
  const dir = path.join(s.root, STATE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const memory = updateMemory(s.memory, s);
  writeJson(path.join(dir, "memory.json"), memory);
  if (!fs.existsSync(path.join(dir, "rules.json"))) writeJson(path.join(dir, "rules.json"), s.rules);
  const sugPath = path.join(dir, "suggestions.json");
  const pending = readJson<Suggestions>(sugPath, { version: 1, items: [] });
  const fresh = newSuggestions(memory, pending);
  if (fresh.length) writeJson(sugPath, { version: 1, items: [...pending.items, ...fresh] });
  return { ...s, memory, newSuggestions: fresh };
}
