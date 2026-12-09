/** Manual purge of old quarantine. The only code that deletes files, and only when the person runs it. */
import * as fs from "node:fs";
import * as path from "node:path";
import { spinsDir } from "./undo.js";
import { QUARANTINE_DIR } from "./types.js";

// GUESS: keep quarantined files 30 days.
export const KEEP_DAYS = 30;

export interface PurgeResult {
  spins: string[];
  files: number;
}

/** Spin ids look like 20261209-145052-785. Returns their date, or null. */
function spinDate(id: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id);
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(se)));
}

/** Lists (and with apply, deletes) quarantine older than keepDays. */
export function purge(root: string, apply: boolean, keepDays: number = KEEP_DAYS, now: Date = new Date()): PurgeResult {
  const qdir = path.join(root, QUARANTINE_DIR);
  const result: PurgeResult = { spins: [], files: 0 };
  if (!fs.existsSync(qdir)) return result;
  const cutoff = now.getTime() - keepDays * 86_400_000;
  for (const id of fs.readdirSync(qdir).sort()) {
    const when = spinDate(id);
    if (when === null || when.getTime() > cutoff) continue;
    const dir = path.join(qdir, id);
    result.spins.push(id);
    result.files += fs.readdirSync(dir).length;
    if (!apply) continue;
    fs.rmSync(dir, { recursive: true });
    // That spin can no longer be fully undone, so retire its log.
    const log = path.join(spinsDir(root), `${id}.json`);
    if (fs.existsSync(log)) fs.renameSync(log, log.replace(/\.json$/, ".purged"));
  }
  return result;
}
