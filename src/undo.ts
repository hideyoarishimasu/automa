/** Reverses a spin from its log. Shared by `mahoraga undo` and Validate's rollback. */
import * as fs from "node:fs";
import * as path from "node:path";
import { readJson, writeJson } from "./fsutil.js";
import { recordUndo, ruleOf } from "./trust.js";
import { loadMemory } from "./understand.js";
import { STATE_DIR, type SpinLog } from "./types.js";

/** True if rel stays inside root (no "..", no absolute path). Guards against a damaged or edited log. */
export function insideRoot(root: string, rel: string): boolean {
  const full = path.resolve(root, rel);
  const r = path.relative(path.resolve(root), full);
  return r !== "" && !r.startsWith("..") && !path.isAbsolute(r);
}

/** Moves files back. Returns paths it could not restore. */
export function rollback(root: string, log: SpinLog): string[] {
  const stuck: string[] = [];
  for (const a of [...log.actions].reverse()) {
    if (!insideRoot(root, a.from) || !insideRoot(root, a.to)) {
      stuck.push(`${a.from} (log entry points outside the folder; skipped)`);
      continue;
    }
    const moved = path.join(root, a.to);
    const original = path.join(root, a.from);
    const hasMoved = fs.existsSync(moved);
    const hasOriginal = fs.existsSync(original);
    if (hasMoved && !hasOriginal) fs.renameSync(moved, original);
    // Something new now sits at the old path: leave both alone, and say where ours is.
    else if (hasMoved && hasOriginal) stuck.push(`${a.from} (a different file is there now; yours is still at ${a.to})`);
    else if (!hasOriginal) stuck.push(a.from); // Neither place: should never happen.
    // Only the original exists: it was never moved (e.g. a crash mid-spin). Nothing to do.
  }
  for (const d of [...log.createdDirs].reverse()) {
    if (!insideRoot(root, d)) continue;
    const dir = path.join(root, d);
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  }
  return stuck;
}

/** Reads a spin's undo log. Older logs without createdDirs still load. */
export function readSpinLog(p: string): SpinLog {
  const log = readJson<Partial<SpinLog>>(p, {});
  return { version: 1, actions: log.actions ?? [], fingerprints: log.fingerprints ?? {}, createdDirs: log.createdDirs ?? [] };
}

export function spinsDir(root: string): string {
  return path.join(root, STATE_DIR, "spins");
}

/** Undoes the most recent applied spin. Returns a message and exit code. */
export function undoLast(root: string): { message: string; code: number } {
  const dir = spinsDir(root);
  const logs = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];
  const last = logs.at(-1);
  if (last === undefined) return { message: "Nothing to undo.", code: 0 };
  const logPath = path.join(dir, last);
  const log = readSpinLog(logPath);
  const stuck = rollback(root, log);
  fs.renameSync(logPath, logPath.replace(/\.json$/, ".undone"));
  const memPath = path.join(root, STATE_DIR, "memory.json");
  if (fs.existsSync(memPath)) writeJson(memPath, recordUndo(loadMemory(root), new Set(log.actions.map(ruleOf))));
  if (stuck.length) return { message: `Undo finished, but could not restore: ${stuck.join("; ")}`, code: 1 };
  return { message: `Undid ${log.actions.length} actions from ${last}.`, code: 0 };
}
