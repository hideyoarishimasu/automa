/** One spin at a time per folder, so watch, a schedule and a manual run never overlap. */
import * as fs from "node:fs";
import * as path from "node:path";
import { STATE_DIR } from "./types.js";

export class LockedError extends Error {}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // Exists but not ours.
  }
}

/** Takes the lock or throws LockedError. A lock left by a dead process is taken over. */
export function acquire(root: string): () => void {
  const dir = path.join(root, STATE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, "lock");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, since: new Date().toISOString() }), { flag: "wx" });
      return () => fs.rmSync(lock, { force: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      let pid = NaN;
      try {
        pid = Number((JSON.parse(fs.readFileSync(lock, "utf8")) as { pid?: unknown }).pid);
      } catch {
        // Half-written or garbled: treat as stale.
      }
      if (Number.isInteger(pid) && alive(pid)) {
        throw new LockedError(`another spin (process ${pid}) is working on this folder`);
      }
      fs.rmSync(lock, { force: true }); // Stale: its process is gone.
    }
  }
  throw new LockedError("could not take the lock");
}

/** Runs fn while holding the lock. */
export function withLock<T>(root: string, fn: () => T): T {
  const release = acquire(root);
  try {
    return fn();
  } finally {
    release();
  }
}
