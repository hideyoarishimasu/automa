/** Watch mode: spin when new files land at the top of the folder. Unattended, so only trusted rules act. */
import * as fs from "node:fs";
import * as path from "node:path";
import { LockedError } from "./lock.js";
import { spin } from "./wheel.js";
import type { Mode, SpinState } from "./types.js";

// GUESS: wait 5 seconds of quiet so downloads and copies can finish first.
export const QUIET_MS = 5000;

export interface WatchOptions {
  /** "auto" (default) applies trusted rules only; "dry" just reports. Never "apply": nobody is there to approve. */
  mode?: Extract<Mode, "auto" | "dry">;
  quietMs?: number;
  onSpin?: (s: SpinState) => void;
  onError?: (e: unknown) => void;
}

export interface Watcher {
  close(): void;
}

/** True if this event is a new loose file worth a spin (not our own moves, folders or hidden files). */
function isLooseFile(root: string, name: string | null): boolean {
  if (name === null || name.startsWith(".") || name.includes(path.sep)) return name === null;
  try {
    return fs.statSync(path.join(root, name)).isFile();
  } catch {
    return false; // Gone already: most likely a file we just moved.
  }
}

export function watch(root: string, opts: WatchOptions = {}): Watcher {
  const mode = opts.mode ?? "auto";
  const quietMs = opts.quietMs ?? QUIET_MS;
  let timer: NodeJS.Timeout | undefined;
  let closed = false;

  const run = (): void => {
    timer = undefined;
    if (closed) return;
    try {
      opts.onSpin?.(spin(root, mode));
    } catch (e) {
      if (e instanceof LockedError) schedule(); // Another spin is running: try again after it.
      else opts.onError?.(e);
    }
  };
  const schedule = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, quietMs);
  };

  const w = fs.watch(root, { persistent: true }, (_event, name) => {
    if (isLooseFile(root, name === null ? null : String(name))) schedule();
  });
  schedule(); // Tidy whatever is already there.
  return {
    close(): void {
      closed = true;
      if (timer) clearTimeout(timer);
      w.close();
    },
  };
}
