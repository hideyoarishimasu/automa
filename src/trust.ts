/** Trust tiers: which rules may act on unattended runs. */
import * as path from "node:path";
import { ARCHIVE_RULE, DUPLICATES_RULE, type Action, type Memory, type Trust } from "./types.js";

// GUESS: 5 clean applied spins in a row before a rule acts on its own.
export const PROMOTE_AFTER = 5;

export function ruleOf(a: Action): string {
  if (a.kind === "quarantine") return DUPLICATES_RULE;
  if (a.kind === "archive") return ARCHIVE_RULE;
  return a.to.split(path.sep)[0] ?? a.to;
}

export function trustOf(memory: Memory, rule: string): Trust {
  return memory.trust[rule] ?? { tier: "ask", cleanSpins: 0 };
}

/** Pure: after a clean applied spin, count it for each rule used, promoting ask -> act. */
export function recordClean(memory: Memory, rules: Set<string>): Memory {
  const trust = { ...memory.trust };
  for (const r of rules) {
    const t = trustOf(memory, r);
    const cleanSpins = t.cleanSpins + 1;
    trust[r] = { tier: t.tier === "ask" && cleanSpins >= PROMOTE_AFTER ? "act" : t.tier, cleanSpins };
  }
  return { ...memory, trust };
}

/** Pure: an undo means you disagreed. Rules used in that spin drop back to ask (silent stays: you chose it). */
export function recordUndo(memory: Memory, rules: Set<string>): Memory {
  const trust = { ...memory.trust };
  for (const r of rules) {
    const t = trustOf(memory, r);
    trust[r] = { tier: t.tier === "silent" ? "silent" : "ask", cleanSpins: 0 };
  }
  return { ...memory, trust };
}
