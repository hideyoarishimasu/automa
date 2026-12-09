/** Lists past spins from their logs, newest first, so you can review what the wheel did. */
import * as fs from "node:fs";
import * as path from "node:path";
import { readJson } from "./fsutil.js";
import { spinsDir } from "./undo.js";
import type { Action, SpinLog } from "./types.js";

const STATUS: Record<string, string> = {
  ".json": "applied",
  ".undone": "undone",
  ".rolledback": "rolled back",
  ".purged": "applied (quarantine purged)",
};

export interface SpinEntry {
  id: string;
  status: string;
  counts: Record<Action["kind"], number>;
}

export function spinHistory(root: string): SpinEntry[] {
  const dir = spinsDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => path.extname(f) in STATUS)
    .sort()
    .reverse()
    .map((f) => {
      const log = readJson<SpinLog>(path.join(dir, f), { version: 1, actions: [], fingerprints: {}, createdDirs: [] });
      const counts = { move: 0, quarantine: 0, archive: 0 };
      for (const a of log.actions) counts[a.kind] += 1;
      return { id: path.basename(f, path.extname(f)), status: STATUS[path.extname(f)] ?? "?", counts };
    });
}

export function formatHistory(entries: SpinEntry[], limit = 20): string {
  if (!entries.length) return "No spins applied yet.";
  const rows = entries.slice(0, limit).map((e) => {
    const parts = [`${e.counts.move} moved`];
    if (e.counts.quarantine) parts.push(`${e.counts.quarantine} quarantined`);
    if (e.counts.archive) parts.push(`${e.counts.archive} archived`);
    return `- ${e.id}  ${e.status.padEnd(11)}  ${parts.join(", ")}`;
  });
  const more = entries.length > limit ? [`(${entries.length - limit} older spins not shown)`] : [];
  return ["Spins, newest first. `undo` reverses the newest applied one.", "", ...rows, ...more].join("\n");
}
