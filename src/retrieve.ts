/** Step 3, Retrieve: fingerprint the batch, plus organized files that could be duplicates. */
import * as fs from "node:fs";
import * as path from "node:path";
import { fingerprint } from "./fsutil.js";
import { makeIgnore } from "./ignore.js";
import { OTHER, ruleFolders, type SpinState } from "./types.js";

/** Files directly inside each rule folder (and Other). These are what earlier spins sorted. */
export function organizedFiles(root: string, folders: string[], skip: (name: string) => boolean = () => false): string[] {
  const out: string[] = [];
  for (const folder of [...folders, OTHER]) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && !e.name.startsWith(".") && !skip(e.name)) out.push(path.posix.join(folder, e.name));
    }
  }
  return out.sort();
}

export function retrieve(s: SpinState): SpinState {
  const fingerprints: Record<string, string> = {};
  const sizes = new Set<number>();
  for (const f of s.batch) {
    const p = path.join(s.root, f);
    fingerprints[f] = fingerprint(p);
    sizes.add(fs.statSync(p).size);
  }
  // Only hash organized files whose size matches a batch file: a different size can't be a duplicate.
  const existing: Record<string, string> = {};
  const picks = new Set([...s.archivePicks, ...s.resortPicks]);
  for (const rel of organizedFiles(s.root, ruleFolders(s.rules), makeIgnore(s.rules.ignore))) {
    if (picks.has(rel)) continue; // Leaving its folder this spin, so it can't be the copy we keep.
    const p = path.join(s.root, rel);
    if (sizes.has(fs.statSync(p).size)) existing[rel] = fingerprint(p);
  }
  return { ...s, fingerprints, existing };
}
