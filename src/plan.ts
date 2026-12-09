/** Step 2, Plan: pick the scope and this spin's batch: loose top-level files, then old sorted files to archive. */
import * as fs from "node:fs";
import * as path from "node:path";
import { organizedFiles } from "./retrieve.js";
import type { SpinState } from "./types.js";

// GUESS: 25 files per spin keeps each change small and easy to review.
export const BATCH_SIZE = 25;

export function staleFiles(s: SpinState): string[] {
  const days = s.rules.archiveAfterDays;
  if (days === null) return [];
  const cutoff = s.startedAt - days * 86_400_000;
  return organizedFiles(s.root, Object.keys(s.rules.folders))
    .filter((rel) => fs.statSync(path.join(s.root, rel)).mtimeMs < cutoff);
}

export function plan(s: SpinState, batchSize: number = BATCH_SIZE): SpinState {
  const loose = fs.readdirSync(s.root, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith("."))
    .map((d) => d.name)
    .sort();
  const stale = staleFiles(s);
  const batch = loose.slice(0, batchSize);
  const archivePicks = stale.slice(0, batchSize - batch.length);
  return {
    ...s,
    batch: [...batch, ...archivePicks],
    archivePicks,
    deferred: loose.length + stale.length - batch.length - archivePicks.length,
  };
}
