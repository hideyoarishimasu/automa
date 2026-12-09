/** Small helpers over node built-ins. */
import { createHash } from "node:crypto";
import * as fs from "node:fs";

export function fingerprint(p: string): string {
  const hash = createHash("sha256");
  const fd = fs.openSync(p, "r");
  try {
    const buf = Buffer.alloc(1 << 20);
    let n: number;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return `${fs.statSync(p).size}:${hash.digest("hex")}`;
}

/** A state file under .mahoraga/ that can't be read. */
export class StateError extends Error {}

export function readJson<T>(p: string, fallback: T): T {
  if (!fs.existsSync(p)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as T;
  } catch (e) {
    throw new StateError(`can't read ${p} (${(e as Error).message}). Fix the file, or move it away to reset it.`);
  }
}

export function writeJson(p: string, data: unknown): void {
  fs.writeFileSync(p, JSON.stringify(data, null, 1) + "\n");
}

export function stamp(d: Date = new Date()): string {
  return d.toISOString().replace(/[-:]/g, "").replace("T", "-").replace(".", "-").slice(0, 19);
}
