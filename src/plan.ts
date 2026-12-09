/** Step 2, Plan: pick the scope and this spin's batch: loose files, then files in Other a rule now covers, then old files to archive. */
import * as fs from "node:fs";
import * as path from "node:path";
import { organizedFiles } from "./retrieve.js";
import { folderFor } from "./reason.js";
import { OTHER, type SpinState } from "./types.js";

// GUESS: 25 files per spin keeps each change small and easy to review.
export const BATCH_SIZE = 25;

export function staleFiles(s: SpinState): string[] {
  const days = s.rules.archiveAfterDays;
  if (days === null) return [];
  const cutoff = s.startedAt - days * 86_400_000;
  return organizedFiles(s.root, Object.keys(s.rules.folders))
    .filter((rel) => fs.statSync(path.join(s.root, rel)).mtimeMs < cutoff);
}

/** Files sitting in Other/ whose type a rule now covers. */
export function resortable(s: SpinState): string[] {
  return organizedFiles(s.root, [])
    .filter((rel) => folderFor(rel, s.rules.folders) !== OTHER);
}

export function plan(s: SpinState, batchSize: number = BATCH_SIZE): SpinState {
  const loose = fs.readdirSync(s.root, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith("."))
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
