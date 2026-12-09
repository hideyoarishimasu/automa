/** Step 4, Reason: turn rules into a list of proposed moves and renames. */
import * as fs from "node:fs";
import * as path from "node:path";
import { trustOf, ruleOf } from "./trust.js";
import { ARCHIVE_DIR, OTHER, QUARANTINE_DIR, type Action, type SpinState } from "./types.js";

// GUESS: lowercase, spaces/underscores -> hyphens, drop anything else odd (emoji included).
export function cleanName(name: string): string {
  const dot = name.lastIndexOf(".");
  const hasExt = dot > 0;
  const ext = hasExt ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  let stem = (hasExt ? name.slice(0, dot) : name).normalize("NFKD");
  stem = stem.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9.\-]/g, "");
  stem = stem.replace(/-{2,}/g, "-").replace(/^[-.]+|[-.]+$/g, "") || "file";
  return ext ? `${stem}.${ext}` : stem;
}

/** Lowercase words in a file name (without its folder and extension). */
export function nameWords(name: string): string[] {
  const base = path.posix.basename(name, path.extname(name));
  // Drop accents first, so "résumé" is one word, "resume".
  return base.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/** The name rule that matches, if any. "invoice" also matches "invoices". */
export function nameRuleFor(name: string, names: Record<string, string[]>): string | undefined {
  const words = nameWords(name);
  for (const [folder, wanted] of Object.entries(names)) {
    if (wanted.some((w) => words.includes(w) || words.includes(`${w}s`))) return folder;
  }
  return undefined;
}

export function folderFor(name: string, folders: Record<string, string[]>, names: Record<string, string[]> = {}): string {
  const byName = nameRuleFor(name, names);
  if (byName !== undefined) return byName;
  const ext = path.extname(name).slice(1).toLowerCase();
  for (const [folder, exts] of Object.entries(folders)) if (exts.includes(ext)) return folder;
  return OTHER;
}

/** Adds -1, -2 ... until the name is free on disk and in this plan. */
export function freeName(rel: string, taken: Set<string>, exists: (rel: string) => boolean): string {
  if (!taken.has(rel.toLowerCase()) && !exists(rel)) return rel;
  const { dir, name, ext } = path.posix.parse(rel);
  for (let i = 1; ; i++) {
    const cand = path.posix.join(dir, `${name}-${i}${ext}`);
    if (!taken.has(cand.toLowerCase()) && !exists(cand)) return cand;
  }
}

/** Among copies, keep the shortest name ("cat.png" over "cat (1).png" or "cat copy.png"). */
function keeperFirst(a: string, b: string): number {
  return a.length - b.length || a.localeCompare(b);
}

export function reason(s: SpinState, exists: (rel: string) => boolean = (rel) => fs.existsSync(path.join(s.root, rel))): SpinState {
  const taken = new Set<string>();
  const planned = new Map<string, Action>();
  // Organized files always win. Within the batch, the shortest name wins.
  const keeperByHash = new Map<string, string>();
  for (const [rel, fp] of Object.entries(s.existing)) if (!keeperByHash.has(fp)) keeperByHash.set(fp, rel);
  const dupes: string[] = [];
  const picks = new Set(s.archivePicks);
  for (const f of s.archivePicks) {
    // Old sorted file: keep its folder and name under Archive/.
    const to = freeName(path.posix.join(ARCHIVE_DIR, f), taken, exists);
    taken.add(to.toLowerCase());
    planned.set(f, { from: f, to, kind: "archive" });
  }
  for (const f of s.batch.filter((x) => !picks.has(x)).sort(keeperFirst)) {
    const fp = s.fingerprints[f];
    if (fp !== undefined && keeperByHash.has(fp)) {
      dupes.push(f);
      continue;
    }
    // Case-insensitive "taken" set so Notes.TXT and notes.txt never collide on macOS/Windows.
    const to = freeName(path.posix.join(folderFor(f, s.rules.folders, s.rules.names), cleanName(path.posix.basename(f))), taken, exists);
    taken.add(to.toLowerCase());
    if (fp !== undefined) keeperByHash.set(fp, to);
    planned.set(f, { from: f, to, kind: "move" });
  }
  for (const f of dupes) {
    // Duplicate: park it in quarantine (never delete), under its original name.
    const to = freeName(path.posix.join(QUARANTINE_DIR, s.id, f), taken, exists);
    taken.add(to.toLowerCase());
    planned.set(f, { from: f, to, kind: "quarantine", dupeOf: keeperByHash.get(s.fingerprints[f] ?? "") ?? "?" });
  }
  // Report in the batch's name order.
  const all = s.batch.map((f) => planned.get(f)).filter((a): a is Action => a !== undefined);
  // Unattended runs only apply rules you have come to trust.
  if (s.mode !== "auto") return { ...s, actions: all };
  const trusted = (a: Action): boolean => trustOf(s.memory, ruleOf(a)).tier !== "ask";
  return { ...s, actions: all.filter(trusted), held: all.filter((a) => !trusted(a)) };
}
