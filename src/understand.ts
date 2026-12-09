/** Step 1, Understand: check the folder is safe, then load rules and memory. */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { readJson, stamp } from "./fsutil.js";
import { checkRules, type RawRules } from "./rules.js";
import { STATE_DIR, type Memory, type Mode, type Rules, type SpinState } from "./types.js";

// GUESS: starter rules. Edit <folder>/.mahoraga/rules.json; the wheel suggests new ones over time.
export const DEFAULT_RULES: Rules = {
  version: 1,
  folders: {
    Images: ["jpg", "jpeg", "png", "gif", "webp", "svg", "heic", "bmp"],
    Documents: ["pdf", "doc", "docx", "txt", "md", "rtf", "odt", "xls", "xlsx", "csv", "ppt", "pptx"],
    Audio: ["mp3", "wav", "flac", "m4a", "ogg", "aac"],
    Video: ["mp4", "mov", "mkv", "avi", "webm"],
    Archives: ["zip", "rar", "7z", "tar", "gz", "tgz"],
    Code: ["py", "js", "ts", "html", "css", "json", "sh", "java", "c", "cpp", "go", "rs"],
  },
  // GUESS: two common name patterns to start with.
  names: {
    Screenshots: ["screenshot", "screencast"],
    Receipts: ["invoice", "receipt"],
  },
  ignore: [],
  renameStyle: "kebab",
  // GUESS: off until you set a number of days in rules.json (180 is a common choice).
  archiveAfterDays: null,
};

export const EMPTY_MEMORY: Memory = { version: 1, spins: 0, unknownTypes: {}, nameWords: {}, corrections: {}, trust: {} };

/** Fills fields added after a file was first written. */
export function migrateMemory(m: Partial<Memory>): Memory {
  return { version: 1, spins: m.spins ?? 0, unknownTypes: m.unknownTypes ?? {}, nameWords: m.nameWords ?? {}, corrections: m.corrections ?? {}, trust: m.trust ?? {} };
}

export function loadMemory(root: string): Memory {
  return migrateMemory(readJson<Partial<Memory>>(path.join(root, STATE_DIR, "memory.json"), EMPTY_MEMORY));
}

export function loadRules(root: string): Rules {
  const file = path.join(root, STATE_DIR, "rules.json");
  const r = checkRules(file, readJson<RawRules>(file, DEFAULT_RULES));
  return {
    version: 1,
    folders: r.folders ?? DEFAULT_RULES.folders,
    // A rules.json written before name rules existed gets none, so nothing changes under you.
    names: r.names ?? (r.folders ? {} : DEFAULT_RULES.names),
    ignore: r.ignore ?? [],
    renameStyle: "kebab",
    archiveAfterDays: r.archiveAfterDays ?? null,
  };
}

const SYSTEM_DIRS = [
  "/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/opt", "/proc", "/sbin", "/sys", "/usr", "/var",
  "/System", "/Library", "/Applications", "/private",
  "C:\\Windows", "C:\\Program Files", "C:\\Program Files (x86)", "C:\\ProgramData",
].map((d) => d.toLowerCase());

export class RefusedError extends Error {}

/** Throws RefusedError if the tool must not touch this folder. */
export function checkPolicy(root: string): void {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new RefusedError(`not a folder: ${root}`);
  const real = fs.realpathSync(root);
  const lower = real.toLowerCase();
  if (path.parse(real).root === real) throw new RefusedError("refusing the filesystem root");
  if (real === fs.realpathSync(os.homedir())) throw new RefusedError("refusing the home folder root");
  const tmp = fs.realpathSync(os.tmpdir()).toLowerCase();
  const inTmp = lower.startsWith(tmp + path.sep);
  if (!inTmp && SYSTEM_DIRS.some((d) => lower === d || lower.startsWith(d + path.sep))) {
    throw new RefusedError(`refusing a system folder: ${real}`);
  }
  if (fs.existsSync(path.join(real, ".git"))) throw new RefusedError("refusing a folder that holds .git");
}

export function understand(root: string, mode: Mode, now: Date = new Date()): SpinState {
  checkPolicy(root);
  return {
    root,
    mode,
    apply: mode !== "dry",
    id: stamp(now),
    startedAt: now.getTime(),
    rules: loadRules(root),
    memory: loadMemory(root),
    batch: [],
    archivePicks: [],
    resortPicks: [],
    deferred: 0,
    fingerprints: {},
    existing: {},
    corrections: [],
    hashCache: { version: 1, files: {} },
    actions: [],
    held: [],
    logPath: null,
    problems: [],
    rolledBack: false,
    report: "",
    newSuggestions: [],
  };
}
