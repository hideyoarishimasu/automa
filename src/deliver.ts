/** Step 7, Deliver: write a short report. */
import * as fs from "node:fs";
import * as path from "node:path";
import { trustOf, ruleOf } from "./trust.js";
import { STATE_DIR, type Action, type SpinState } from "./types.js";

export function buildReport(s: SpinState): string {
  const quarantined = s.actions.filter((a) => a.kind === "quarantine");
  const check = !s.apply ? "not run (dry run)"
    : s.rolledBack ? "PROBLEMS found, spin rolled back"
    : "all files present and unchanged";
  const lines = [
    `# MahoRaga spin ${s.id}`, "",
    `- Folder: ${s.root}`,
    `- Mode: ${s.mode === "dry" ? "dry run (add --apply to do it)" : s.mode === "auto" ? "auto (trusted rules only)" : "applied"}`,
    `- Files in this spin: ${s.batch.length}${s.deferred ? ` (${s.deferred} more wait for the next spin)` : ""}`,
    `- Actions: ${s.actions.length} (${quarantined.length} duplicates quarantined)`,
    `- Check: ${check}`,
  ];
  const line = (a: Action): string => a.kind === "quarantine"
    ? `- ${a.from} -> quarantine (duplicate of ${a.dupeOf ?? "?"})`
    : a.kind === "archive" ? `- ${a.from} -> ${a.to} (old, archived)`
    : `- ${a.from} -> ${a.to}`;
  const silent = s.actions.filter((a) => trustOf(s.memory, ruleOf(a)).tier === "silent");
  const shown = s.actions.filter((a) => !silent.includes(a));
  if (shown.length) lines.push("", ...shown.map(line));
  if (silent.length) lines.push("", `- plus ${silent.length} actions from silent rules (see .mahoraga/spins/)`);
  if (s.held.length) {
    lines.push("", "## Waiting for you", "These rules are still at the ask tier. Run `spin --apply` to approve them.", ...s.held.map(line));
  }
  if (s.problems.length) lines.push("", "## Problems", ...s.problems.map((p) => `- ${p}`));
  return lines.join("\n") + "\n";
}

export function deliver(s: SpinState): SpinState {
  const report = buildReport(s);
  if (s.apply) {
    fs.mkdirSync(path.join(s.root, STATE_DIR), { recursive: true });
    fs.writeFileSync(path.join(s.root, STATE_DIR, "last-report.md"), report);
  }
  return { ...s, report };
}
