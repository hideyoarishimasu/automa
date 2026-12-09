/** Step 2, Plan: pick the scope and this spin's batch: loose files, then files in Other a rule now covers, then old files to archive. */
import * as fs from "node:fs";
import * as path from "node:path";
import { organizedFiles } from "./retrieve.js";
import { makeIgnore } from "./ignore.js";
import { folderFor, nameRuleFor } from "./reason.js";
import { OTHER, ruleFolders, type SpinState } from "./types.js";

// GUESS: 25 files per spin keeps each change small and easy to review.
export const BATCH_SIZE = 25;

export function staleFiles(s: SpinState): string[] {
  const days = s.rules.archiveAfterDays;
  if (days === null) return [];
  const cutoff = s.startedAt - days * 86_400_000;
  return organizedFiles(s.root, ruleFolders(s.rules), makeIgnore(s.rules.ignore))
    .filter((rel) => fs.statSync(path.join(s.root, rel)).mtimeMs < cutoff);
}

/** Files in Other/ that a rule now covers, and sorted files a name rule claims for another folder. */
export function resortable(s: SpinState): string[] {
  const inOther = organizedFiles(s.root, [], makeIgnore(s.rules.ignore))
    .filter((rel) => folderFor(rel, s.rules.folders, s.rules.names) !== OTHER);
  const claimed = organizedFiles(s.root, ruleFolders(s.rules), makeIgnore(s.rules.ignore)).filter((rel) => {
    const target = nameRuleFor(rel, s.rules.names);
    return target !== undefined && target !== rel.split(path.sep)[0];
  });
  return [...new Set([...inOther, ...claimed])].sort();
}

export function plan(s: SpinState, batchSize: number = BATCH_SIZE): SpinState {
  const skip = makeIgnore(s.rules.ignore);
  const loose = fs.readdirSync(s.root, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith(".") && !skip(d.name))
    .map((d) => d.name)
    .sort();
  const resort = resortable(s);
  const resortSet = new Set(resort);
  const stale = staleFiles(s).filter((rel) => !resortSet.has(rel));
  const batch = loose.slice(0, batchSize);
  const resortPicks = resort.slice(0, batchSize - batch.length);
  const archivePicks = stale.slice(0, batchSize - batch.length - resortPicks.length);
  return {
    ...s,
    batch: [...batch, ...resortPicks, ...archivePicks],
    resortPicks,
    archivePicks,
    deferred: loose.length + resort.length + stale.length - batch.length - resortPicks.length - archivePicks.length,
  };
}
