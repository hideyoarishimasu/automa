/** Commands that read or change rules: suggest, approve, reject, trust, status. */
import * as fs from "node:fs";
import * as path from "node:path";
import { readJson, writeJson } from "./fsutil.js";
import { PROMOTE_AFTER, trustOf } from "./trust.js";
import { loadMemory, loadRules } from "./understand.js";
import { ARCHIVE_RULE, DUPLICATES_RULE, QUARANTINE_DIR, STATE_DIR, type Suggestions, type Tier } from "./types.js";

export class InputError extends Error {}

const sugPath = (root: string): string => path.join(root, STATE_DIR, "suggestions.json");
const loadSuggestions = (root: string): Suggestions => readJson<Suggestions>(sugPath(root), { version: 1, items: [] });

export function listSuggestions(root: string): string {
  const pending = loadSuggestions(root).items.filter((i) => i.status === "pending");
  if (!pending.length) return "No rule suggestions waiting.";
  return ["Rule suggestions (approve with: mahoraga approve <folder> <id> [--as FolderName])", "",
    ...pending.map((i) => `- ${i.id}: put .${i.ext} files in ${i.folder}/ (seen ${i.seen} times in Other)`)].join("\n");
}

/** Turns a suggestion into a rule. It starts at the ask tier. */
export function approve(root: string, id: string, as?: string): string {
  const sugs = loadSuggestions(root);
  const item = sugs.items.find((i) => i.id === id && i.status === "pending");
  if (!item) throw new InputError(`no pending suggestion "${id}"`);
  const folder = as ?? item.folder;
  if (!/^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(folder) || [DUPLICATES_RULE, ARCHIVE_RULE, "Archive", "Other"].includes(folder)) throw new InputError(`bad folder name "${folder}"`);
  const rules = loadRules(root);
  rules.folders[folder] = [...new Set([...(rules.folders[folder] ?? []), item.ext])];
  const memory = loadMemory(root);
  const { [item.ext]: _dropped, ...unknownTypes } = memory.unknownTypes;
  fs.mkdirSync(path.join(root, STATE_DIR), { recursive: true });
  writeJson(path.join(root, STATE_DIR, "rules.json"), rules);
  writeJson(path.join(root, STATE_DIR, "memory.json"), { ...memory, unknownTypes });
  writeJson(sugPath(root), { ...sugs, items: sugs.items.filter((i) => i !== item) });
  return `Approved: .${item.ext} files now go to ${folder}/. The rule starts at the ask tier.`;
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
  const known = [...Object.keys(loadRules(root).folders), "Other", DUPLICATES_RULE, ARCHIVE_RULE];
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
  return [
    `Spins so far: ${memory.spins}`,
    `Suggestions waiting: ${pending}`,
    `Files in quarantine: ${quarantined}`,
    "", "Rules and trust tiers:",
    ...Object.entries(rules.folders).map(([f, exts]) => row(f, `, ${exts.length} types`)),
    row("Other", ", anything unmatched"),
    row(DUPLICATES_RULE, ", same-content copies"),
    row(ARCHIVE_RULE, rules.archiveAfterDays === null ? ", off (set archiveAfterDays in rules.json)" : `, files untouched ${rules.archiveAfterDays}+ days`),
  ].join("\n");
}
