/** Step 6, Validate: re-hash every moved file. Any mismatch rolls the whole spin back. */
import * as fs from "node:fs";
import * as path from "node:path";
import { fingerprint, readJson } from "./fsutil.js";
import { rollback } from "./undo.js";
import type { SpinLog, SpinState } from "./types.js";

export function validate(s: SpinState): SpinState {
  if (!s.apply || s.logPath === null) return s;
  const problems: string[] = [];
  for (const a of s.actions) {
    const dst = path.join(s.root, a.to);
    if (!fs.existsSync(dst)) problems.push(`missing: ${a.to}`);
    else if (fingerprint(dst) !== s.fingerprints[a.from]) problems.push(`changed: ${a.to}`);
    if (fs.existsSync(path.join(s.root, a.from))) problems.push(`source still there: ${a.from}`);
  }
  if (problems.length === 0) return s;
  const log = readJson<SpinLog>(s.logPath, { version: 1, actions: [], fingerprints: {}, createdDirs: [] });
  problems.push(...rollback(s.root, log).map((f) => `could not restore: ${f}`));
  fs.renameSync(s.logPath, s.logPath.replace(/\.json$/, ".rolledback"));
  return { ...s, problems, rolledBack: true };
}
