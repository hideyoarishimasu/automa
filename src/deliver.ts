/** Step 7, Deliver: write a short report, grouped by where files went. */
import * as fs from "node:fs";
import * as path from "node:path";
import { loadSuggestionsFile } from "./learn.js";
import { trustOf, ruleOf } from "./trust.js";
import { STATE_DIR, type Action, type SpinState } from "./types.js";

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "a.txt", or "My File.txt → my-file.txt" when the name changes. */
function moveLine(a: Action): string {
  const from = path.posix.basename(a.from);
  const to = path.posix.basename(a.to);
  const where = a.from.includes("/") ? ` (from ${path.posix.dirname(a.from)}/)` : "";
  return from === to ? `- ${from}${where}` : `- ${from} → ${to}${where}`;
}

/** Actions grouped by kind, then by destination folder. */
export function actionSections(actions: Action[]): string[] {
  const out: string[] = [];
  const moves = actions.filter((a) => a.kind === "move");
  const byFolder = new Map<string, Action[]>();
  for (const a of moves) {
    const folder = a.to.split("/")[0] ?? "";
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), a]);
  }
  for (const [folder, list] of [...byFolder].sort(([x], [y]) => x.localeCompare(y))) {
    out.push("", `### ${folder}/ (${list.length})`, ...list.map(moveLine));
  }
  const dupes = actions.filter((a) => a.kind === "quarantine");
  if (dupes.length) out.push("", `### Quarantined duplicates (${dupes.length})`, ...dupes.map((a) => `- ${a.from} (same as ${a.dupeOf ?? "?"})`));
  const old = actions.filter((a) => a.kind === "archive");
  if (old.length) out.push("", `### Archived, old (${old.length})`, ...old.map((a) => `- ${a.from} → ${a.to}`));
  return out;
}

export function buildReport(s: SpinState, pendingSuggestions = 0): string {
  const quarantined = s.actions.filter((a) => a.kind === "quarantine").length;
  const check = !s.apply ? "not run (dry run)"
    : s.rolledBack ? "PROBLEMS found, spin rolled back"
    : "all files present and unchanged";
  const lines = [
    `# MahoRaga spin ${s.id}`, "",
    `- Folder: ${s.root}`,
    `- Mode: ${s.mode === "dry" ? "dry run (add --apply to do it)" : s.mode === "auto" ? "auto (trusted rules only)" : "applied"}`,
    `- Files in this spin: ${s.batch.length}${s.deferred ? ` (${s.deferred} more wait for the next spin)` : ""}`,
    `- Actions: ${s.actions.length} (${plural(quarantined, "duplicate")} quarantined)`,
    `- Check: ${check}`,
  ];
  const silent = s.actions.filter((a) => trustOf(s.memory, ruleOf(a)).tier === "silent");
  const shown = s.actions.filter((a) => !silent.includes(a));
  if (shown.length) lines.push("", s.mode === "dry" ? "## Plan" : "## Done", ...actionSections(shown));
  if (silent.length) lines.push("", `Plus ${plural(silent.length, "action")} from silent rules (see .mahoraga/spins/).`);
  if (s.held.length) {
    lines.push("", "## Waiting for you", "These rules are still at the ask tier. Run `spin --apply` to approve them.", ...actionSections(s.held));
  }
  if (s.corrections.length) {
    lines.push("", "## Corrections noticed", "You moved these after the wheel sorted them. It will learn from this.",
      ...s.corrections.map((c) => `- ${c.from} → ${c.to}`));
  }
  if (s.problems.length) lines.push("", "## Problems", ...s.problems.map((p) => `- ${p}`));
  const next: string[] = [];
  if (s.mode !== "dry" && s.actions.length && !s.rolledBack) next.push("`mahoraga undo <folder>` reverses this spin.");
  if (s.mode === "dry" && s.actions.length) next.push("`mahoraga spin <folder> --apply` does it.");
  if (pendingSuggestions) next.push(`${plural(pendingSuggestions, "rule suggestion")} waiting: \`mahoraga suggest <folder>\`.`);
  if (next.length) lines.push("", "## Next", ...next.map((n) => `- ${n}`));
  return lines.join("\n") + "\n";
}

export function deliver(s: SpinState): SpinState {
  const pending = loadSuggestionsFile(path.join(s.root, STATE_DIR, "suggestions.json")).items.filter((i) => i.status === "pending").length;
  const report = buildReport(s, pending);
  if (s.apply) {
    fs.mkdirSync(path.join(s.root, STATE_DIR), { recursive: true });
    fs.writeFileSync(path.join(s.root, STATE_DIR, "last-report.md"), report);
  }
  return { ...s, report };
}
