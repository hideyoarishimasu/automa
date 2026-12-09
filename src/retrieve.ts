/** Step 3, Retrieve: fingerprint the batch, plus organized files that could be duplicates. */
import * as fs from "node:fs";
import * as path from "node:path";
import { fingerprint, readJson } from "./fsutil.js";
import { makeIgnore } from "./ignore.js";
import { OTHER, ruleFolders, STATE_DIR, type HashCache, type HashEntry, type SpinState } from "./types.js";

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

export const HASH_CACHE_FILE = "hashes.json";

export function loadHashCache(root: string): HashCache {
  const c = readJson<Partial<HashCache>>(path.join(root, STATE_DIR, HASH_CACHE_FILE), { version: 1, files: {} });
  return { version: 1, files: c.files ?? {} };
}

export function retrieve(s: SpinState): SpinState {
  const fingerprints: Record<string, string> = {};
  const sizes = new Set<number>();
  for (const f of s.batch) {
    // Files about to move are always hashed fresh: Validate compares against these.
    const p = path.join(s.root, f);
    fingerprints[f] = fingerprint(p);
    sizes.add(fs.statSync(p).size);
  }
  const wanted = new Set(Object.values(fingerprints));
  const old = loadHashCache(s.root).files;
  const cache: Record<string, HashEntry> = {};
  // Only organized files whose size matches a batch file can be duplicates.
  const existing: Record<string, string> = {};
  const picks = new Set([...s.archivePicks, ...s.resortPicks]);
  for (const rel of organizedFiles(s.root, ruleFolders(s.rules), makeIgnore(s.rules.ignore))) {
    const p = path.join(s.root, rel);
    const st = fs.statSync(p);
    const hit = old[rel];
    let entry = hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs && hit.ino === st.ino ? hit : undefined;
    if (picks.has(rel)) continue; // Leaving its folder this spin, so it can't be the copy we keep.
    if (!sizes.has(st.size)) {
      if (entry) cache[rel] = entry;
      continue;
    }
    // A cached hash that would make a batch file a duplicate is re-checked, so a stale cache can't cause a wrong quarantine.
    if (!entry || wanted.has(entry.hash)) entry = { size: st.size, mtimeMs: st.mtimeMs, ino: st.ino, hash: fingerprint(p) };
    cache[rel] = entry;
    existing[rel] = entry.hash;
  }
  return { ...s, fingerprints, existing, hashCache: { version: 1, files: cache } };
}
