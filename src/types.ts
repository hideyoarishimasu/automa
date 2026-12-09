/** Shared types for one spin of the wheel. */

export interface Rules {
  version: 1;
  /** Folder name -> file extensions (lowercase, no dot) that belong there. */
  folders: Record<string, string[]>;
  /** Folder name -> words; a file whose name holds one of these words goes there. Beats extension rules. */
  names: Record<string, string[]>;
  /** Extra file name patterns to leave alone (* and ? wildcards, case-insensitive). Built-in ones always apply. */
  ignore: string[];
  /** How file names are cleaned. Only "kebab" for now. */
  renameStyle: "kebab";
  /** Sorted files untouched this many days move to Archive/<folder>/. null turns archiving off. */
  archiveAfterDays: number | null;
}

/**
 * Trust tiers per rule (a rule is a folder name, or "duplicates").
 * ask: applied only when you run `spin --apply` yourself; unattended `--auto` runs hold it back.
 * act: applied on `--auto` runs too, and reported.
 * silent: like act, but the report shows a count instead of each file. Only set by you.
 */
export type Tier = "ask" | "act" | "silent";

export interface Trust {
  tier: Tier;
  /** Applied spins in a row with no undo. */
  cleanSpins: number;
}

export interface Memory {
  version: 1;
  spins: number;
  /** Extension -> how many times it landed in Other. */
  unknownTypes: Record<string, number>;
  /** Word in sorted file names -> how many files had it (feeds name-rule suggestions). */
  nameWords: Record<string, number>;
  /** "ext:png>Screenshots" or "word:return>Taxes" -> times you moved such a file there yourself. */
  corrections: Record<string, number>;
  /** Rule name -> trust. Missing means a new rule: ask, 0 clean spins. */
  trust: Record<string, Trust>;
}

export interface Suggestion {
  id: string;
  /** ext: a file type rule. name: a word-in-file-name rule. */
  kind: "ext" | "name";
  /** The extension or the word. */
  value: string;
  folder: string;
  seen: number;
  status: "pending" | "rejected";
}

export interface Suggestions {
  version: 1;
  items: Suggestion[];
}

export interface Action {
  from: string;
  to: string;
  /** move: sort into place. quarantine: park a duplicate. archive: move an old sorted file to Archive/. */
  kind: "move" | "quarantine" | "archive";
  /** For quarantine: the file this one duplicates. */
  dupeOf?: string;
}

export interface SpinLog {
  version: 1;
  actions: Action[];
  /** Relative path (before the move) -> "size:sha256". */
  fingerprints: Record<string, string>;
  /** Folders this spin created, so undo can remove them if left empty. */
  createdDirs: string[];
}

/** dry: plan only. apply: you approve the whole plan. auto: unattended, only trusted rules act. */
export type Mode = "dry" | "apply" | "auto";

/** Remembered hashes of sorted files, so big folders aren't re-read every spin. */
export interface HashEntry {
  size: number;
  mtimeMs: number;
  ino: number;
  hash: string;
}

export interface HashCache {
  version: 1;
  files: Record<string, HashEntry>;
}

export interface Correction {
  /** Where the wheel had put it, e.g. "Documents/tax-return.pdf". */
  from: string;
  /** Where you moved it, e.g. "Taxes/tax-return.pdf". */
  to: string;
}

export interface SpinState {
  root: string;
  mode: Mode;
  /** True for apply and auto. */
  apply: boolean;
  id: string;
  rules: Rules;
  memory: Memory;
  /** Files picked for this spin (relative names). */
  batch: string[];
  /** Files in Other/ that a rule now covers, e.g. after you approve one (subset of batch). */
  resortPicks: string[];
  /** Sorted files old enough to archive (subset of batch). */
  archivePicks: string[];
  /** When the spin started, in ms. */
  startedAt: number;
  /** Files left for later spins. */
  deferred: number;
  fingerprints: Record<string, string>;
  /** Files the wheel sorted that you have since moved to another sorted folder. */
  corrections: Correction[];
  /** Hash cache as it should be saved after this spin (Learn writes it). */
  hashCache: HashCache;
  /** Already-organized files (relative path -> fingerprint) that might match the batch. */
  existing: Record<string, string>;
  actions: Action[];
  /** Actions planned but held back because their rule is still at the ask tier (auto mode). */
  held: Action[];
  logPath: string | null;
  problems: string[];
  rolledBack: boolean;
  report: string;
  newSuggestions: Suggestion[];
}

export const STATE_DIR = ".mahoraga";

/** Paths inside the folder (in plans, logs and reports) always use "/", on every OS. Node accepts "/" on Windows too. */

/** Every folder the rules sort into (extension and name rules). */
export function ruleFolders(rules: Rules): string[] {
  return [...new Set([...Object.keys(rules.folders), ...Object.keys(rules.names)])];
}
export const OTHER = "Other";
export const DUPLICATES_RULE = "duplicates";
export const ARCHIVE_RULE = "archive";
export const ARCHIVE_DIR = "Archive";
export const QUARANTINE_DIR = `${STATE_DIR}/quarantine`;
