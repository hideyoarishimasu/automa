/** Checks rules.json before the wheel trusts it. A bad folder name could move files out of your folder. */
import { StateError } from "./fsutil.js";
import { ARCHIVE_DIR, ARCHIVE_RULE, DUPLICATES_RULE, OTHER, STATE_DIR } from "./types.js";

const RESERVED = new Set([OTHER, ARCHIVE_DIR, ARCHIVE_RULE, DUPLICATES_RULE, STATE_DIR].map((n) => n.toLowerCase()));
// Names Windows can't use for a folder.
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Why a folder name is unsafe, or null if it is fine. */
export function folderNameProblem(name: string): string | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/.test(name)) {
    return "use letters, digits, spaces, - or _, start with a letter or digit, at most 64 characters";
  }
  if (name !== name.trimEnd()) return "no trailing spaces";
  if (RESERVED.has(name.toLowerCase())) return "that name is reserved";
  if (WINDOWS_RESERVED.test(name)) return "Windows can't use that name";
  return null;
}

const bad = (file: string, msg: string): StateError => new StateError(`${file}: ${msg}`);

function stringMap(file: string, field: string, v: unknown, clean: (s: string) => string): Record<string, string[]> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw bad(file, `"${field}" must be an object of folder -> list`);
  const out: Record<string, string[]> = {};
  for (const [folder, list] of Object.entries(v)) {
    const problem = folderNameProblem(folder);
    if (problem) throw bad(file, `folder "${folder}" in "${field}": ${problem}`);
    if (!Array.isArray(list) || !list.every((x) => typeof x === "string")) throw bad(file, `"${field}.${folder}" must be a list of text`);
    out[folder] = [...new Set(list.map(clean).filter(Boolean))];
  }
  return out;
}

/** ".PNG" -> "png". */
export const cleanExt = (e: string): string => e.trim().replace(/^\.+/, "").toLowerCase();
/** "Invoice " -> "invoice". */
export const cleanWord = (w: string): string => w.trim().toLowerCase();

export interface RawRules {
  folders?: unknown;
  names?: unknown;
  ignore?: unknown;
  archiveAfterDays?: unknown;
}

/** Validated pieces of rules.json. Missing fields come back undefined. */
export function checkRules(file: string, r: RawRules): {
  folders?: Record<string, string[]>;
  names?: Record<string, string[]>;
  ignore?: string[];
  archiveAfterDays?: number | null;
} {
  if (typeof r !== "object" || r === null || Array.isArray(r)) throw bad(file, "must be a JSON object");
  const out: ReturnType<typeof checkRules> = {};
  if (r.folders !== undefined) out.folders = stringMap(file, "folders", r.folders, cleanExt);
  if (r.names !== undefined) out.names = stringMap(file, "names", r.names, cleanWord);
  if (r.ignore !== undefined) {
    if (!Array.isArray(r.ignore) || !r.ignore.every((x) => typeof x === "string")) throw bad(file, `"ignore" must be a list of patterns`);
    out.ignore = r.ignore;
  }
  if (r.archiveAfterDays !== undefined) {
    const d = r.archiveAfterDays;
    if (d !== null && !(typeof d === "number" && Number.isInteger(d) && d > 0)) throw bad(file, `"archiveAfterDays" must be a whole number of days, or null`);
    out.archiveAfterDays = d;
  }
  return out;
}
