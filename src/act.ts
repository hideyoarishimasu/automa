/** Step 5, Act: write the undo log to disk first, then apply each move. */
import * as fs from "node:fs";
import * as path from "node:path";
import { writeJson } from "./fsutil.js";
import { rollback, spinsDir } from "./undo.js";
import type { SpinLog, SpinState } from "./types.js";

export function act(s: SpinState): SpinState {
  if (!s.apply || s.actions.length === 0) return s;
  fs.mkdirSync(spinsDir(s.root), { recursive: true });
  // Every folder this spin will create, parents first, so undo can remove them deepest first.
  const missing = new Set<string>();
  for (const a of s.actions) {
    for (let d = path.posix.dirname(a.to); d !== "."; d = path.posix.dirname(d)) {
      if (!fs.existsSync(path.join(s.root, d))) missing.add(d);
    }
  }
  const createdDirs = [...missing].sort((x, y) => x.length - y.length);
  const log: SpinLog = { version: 1, actions: s.actions, fingerprints: s.fingerprints, createdDirs };
  const logPath = path.join(spinsDir(s.root), `${s.id}.json`);
  writeJson(logPath, log);

  // Test hook for the crash test: exit after N moves, as if the process were killed.
  const crashAfter = Number(process.env["MAHORAGA_TEST_CRASH_AFTER"] ?? "-1");
  let moved = 0;
  for (const a of s.actions) {
    if (moved === crashAfter) process.exit(99);
    try {
      const dst = path.join(s.root, a.to);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (fs.existsSync(dst)) throw new Error(`${a.to} already exists, refusing to overwrite`);
      fs.renameSync(path.join(s.root, a.from), dst);
      moved++;
    } catch (e) {
      // Something changed under us (or the disk refused). Put back what we moved and stop.
      const problems = [`move failed: ${a.from} (${(e as Error).message})`];
      problems.push(...rollback(s.root, log).map((f) => `could not restore: ${f}`));
      fs.renameSync(logPath, logPath.replace(/\.json$/, ".rolledback"));
      return { ...s, problems, rolledBack: true };
    }
  }
  return { ...s, logPath };
}
