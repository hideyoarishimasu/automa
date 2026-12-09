/** Step 3, Retrieve: fingerprint the batch, plus organized files that could be duplicates. */
import * as fs from "node:fs";
import * as path from "node:path";
import { fingerprint, readJson } from "./fsutil.js";
import { makeIgnore } from "./ignore.js";
import { folderNameProblem } from "./rules.js";
import { OTHER, ruleFolders, STATE_DIR, type Correction, type HashCache, type HashEntry, type SpinState } from "./types.js";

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

/** Top-level folders with safe names, other than Archive. */
export function ownFolders(root: string): string[] {
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && folderNameProblem(d.name) === null)
    .map((d) => d.name);
}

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
  const byId = new Map<string, string>(); // "ino:size" -> current path, to spot files you moved
  const seen = new Set<string>();
  for (const rel of organizedFiles(s.root, ruleFolders(s.rules), makeIgnore(s.rules.ignore))) {
    const p = path.join(s.root, rel);
    const st = fs.statSync(p);
    if (st.ino) byId.set(`${st.ino}:${st.size}`, rel);
    seen.add(rel);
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
  // Folders you made yourself count too: moving a file into "Taxes/" is the clearest correction.
  for (const rel of organizedFiles(s.root, ownFolders(s.root), makeIgnore(s.rules.ignore))) {
    if (seen.has(rel)) continue;
    const st = fs.statSync(path.join(s.root, rel));
    if (st.ino) byId.set(`${st.ino}:${st.size}`, rel);
  }
  // A file the wheel knew at one sorted path that now sits, unchanged, in another sorted folder: you moved it.
  const corrections: Correction[] = [];
  for (const [rel, e] of Object.entries(old)) {
    if (!e.ino || fs.existsSync(path.join(s.root, rel))) continue;
    const now = byId.get(`${e.ino}:${e.size}`);
    if (now === undefined) continue;
    cache[now] ??= e; // Same file, same content: keep its hash under the new path.
    if (now.split("/")[0] !== rel.split("/")[0]) corrections.push({ from: rel, to: now });
  }
  return { ...s, fingerprints, existing, corrections, hashCache: { version: 1, files: cache } };
}
