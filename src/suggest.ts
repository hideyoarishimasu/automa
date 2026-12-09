/** Commands that read or change rules: suggest, approve, reject, trust, status. */
import * as fs from "node:fs";
import * as path from "node:path";
import { writeJson } from "./fsutil.js";
import { spinHistory } from "./history.js";
import { loadSuggestionsFile } from "./learn.js";
import { folderNameProblem } from "./rules.js";
import { PROMOTE_AFTER, trustOf } from "./trust.js";
import { loadMemory, loadRules } from "./understand.js";
import { ARCHIVE_RULE, DUPLICATES_RULE, QUARANTINE_DIR, ruleFolders, STATE_DIR, type Suggestion, type Suggestions, type Tier } from "./types.js";

export class InputError extends Error {}

const sugPath = (root: string): string => path.join(root, STATE_DIR, "suggestions.json");
const loadSuggestions = (root: string): Suggestions => loadSuggestionsFile(sugPath(root));

const describe = (i: Suggestion): string => {
  const why = i.id.includes("-to-") ? `you moved ${i.seen} such files there yourself`
    : i.kind === "ext" ? `seen ${i.seen} times in Other` : `seen in ${i.seen} file names`;
  return i.kind === "ext"
    ? `put .${i.value} files in ${i.folder}/ (${why})`
    : `put files with "${i.value}" in the name in ${i.folder}/ (${why})`;
};

export function listSuggestions(root: string): string {
  const pending = loadSuggestions(root).items.filter((i) => i.status === "pending");
  if (!pending.length) return "No rule suggestions waiting.";
  return ["Rule suggestions (approve with: mahoraga approve <folder> <id> [--as FolderName])", "",
    ...pending.map((i) => `- ${i.id}: ${describe(i)}`)].join("\n");
}

/** Turns a suggestion into a rule. It starts at the ask tier. */
export function approve(root: string, id: string, as?: string): string {
  const sugs = loadSuggestions(root);
  const item = sugs.items.find((i) => i.id === id && i.status === "pending");
  if (!item) throw new InputError(`no pending suggestion "${id}"`);
  const folder = as ?? item.folder;
  const problem = folderNameProblem(folder);
  if (problem) throw new InputError(`bad folder name "${folder}": ${problem}`);
  const rules = loadRules(root);
  const memory = loadMemory(root);
  const add = (map: Record<string, string[]>): Record<string, string[]> =>
    ({ ...map, [folder]: [...new Set([...(map[folder] ?? []), item.value])] });
  const { [item.value]: _t, ...unknownTypes } = memory.unknownTypes;
  const { [item.value]: _w, ...nameWords } = memory.nameWords;
  // An extension belongs to one folder: take it out of any other.
  const withoutExt = Object.fromEntries(Object.entries(rules.folders).map(([f, exts]) => [f, f === folder ? exts : exts.filter((e) => e !== item.value)]));
  const next = item.kind === "ext" ? { ...rules, folders: add(withoutExt) } : { ...rules, names: add(rules.names) };
  const nextMemory = item.kind === "ext" ? { ...memory, unknownTypes } : { ...memory, nameWords };
  fs.mkdirSync(path.join(root, STATE_DIR), { recursive: true });
  writeJson(path.join(root, STATE_DIR, "rules.json"), next);
  writeJson(path.join(root, STATE_DIR, "memory.json"), nextMemory);
  writeJson(sugPath(root), { ...sugs, items: sugs.items.filter((i) => i !== item) });
  const what = item.kind === "ext" ? `.${item.value} files` : `files with "${item.value}" in the name`;
  return `Approved: ${what} now go to ${folder}/. The rule starts at the ask tier.`;
}

/** Hides a suggestion for good. */
export function reject(root: string, id: string): string {
  const sugs = loadSuggestions(root);
  const item = sugs.items.find((i) => i.id === id && i.status === "pending");
  if (!item) throw new InputError(`no pending suggestion "${id}"`);
  item.status = "rejected";
  writeJson(sugPath(root), sugs);
  return `Rejected ${id}. It won't be suggested again.`;
}

/** Sets a rule's tier by hand. This is the only way to reach silent. */
export function setTrust(root: string, rule: string, tier: string): string {
  if (tier !== "ask" && tier !== "act" && tier !== "silent") throw new InputError("tier must be ask, act or silent");
  const known = [...ruleFolders(loadRules(root)), "Other", DUPLICATES_RULE, ARCHIVE_RULE];
  if (!known.includes(rule)) throw new InputError(`unknown rule "${rule}". Rules: ${known.join(", ")}`);
  const memory = loadMemory(root);
  const t = trustOf(memory, rule);
  fs.mkdirSync(path.join(root, STATE_DIR), { recursive: true });
  writeJson(path.join(root, STATE_DIR, "memory.json"), { ...memory, trust: { ...memory.trust, [rule]: { ...t, tier: tier as Tier } } });
  return `${rule} is now at the ${tier} tier.`;
}

export function status(root: string): string {
  const rules = loadRules(root);
  const memory = loadMemory(root);
  const pending = loadSuggestions(root).items.filter((i) => i.status === "pending").length;
  const qdir = path.join(root, QUARANTINE_DIR);
  const quarantined = fs.existsSync(qdir)
    ? fs.readdirSync(qdir).reduce((n, d) => n + fs.readdirSync(path.join(qdir, d)).length, 0) : 0;
  const row = (name: string, detail: string): string => {
    const t = trustOf(memory, name);
    const next = t.tier === "ask" ? ` (${Math.max(0, PROMOTE_AFTER - t.cleanSpins)} clean spins to act)` : "";
    return `- ${name}: ${t.tier}${next}${detail}`;
  };
  const last = spinHistory(root)[0];
  return [
    `Spins so far: ${memory.spins}`,
    `Last applied spin: ${last ? `${last.id} (${last.status})` : "none yet"}`,
    `Suggestions waiting: ${pending}`,
    `Files in quarantine: ${quarantined}`,
    "", "Rules and trust tiers:",
    ...ruleFolders(rules).map((f) => {
      const exts = rules.folders[f]?.length ?? 0;
      const words = rules.names[f] ?? [];
      return row(f, `${exts ? `, ${exts} types` : ""}${words.length ? `, names with: ${words.join(", ")}` : ""}`);
    }),
    row("Other", ", anything unmatched"),
    row(DUPLICATES_RULE, ", same-content copies"),
    row(ARCHIVE_RULE, rules.archiveAfterDays === null ? ", off (set archiveAfterDays in rules.json)" : `, files untouched ${rules.archiveAfterDays}+ days`),
  ].join("\n");
}
