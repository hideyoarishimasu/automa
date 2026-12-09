#!/usr/bin/env node
/**
 * mahoraga spin <folder>                    dry run: show the plan only
 * mahoraga spin <folder> --apply            run one spin, approving the whole plan
 * mahoraga spin <folder> --auto             unattended spin: only trusted rules act
 * mahoraga undo <folder>                    reverse the last spin
 * mahoraga suggest <folder>                 list rule suggestions
 * mahoraga approve <folder> <id> [--as F]   turn a suggestion into a rule
 * mahoraga reject <folder> <id>             never suggest it again
 * mahoraga trust <folder> <rule> <tier>     set ask, act or silent by hand
 * mahoraga status <folder>                  spins, rules, trust tiers
 * mahoraga history <folder>                 past spins and what each did
 * mahoraga purge <folder> [--apply] [--days N]   delete quarantine older than N days (default 30)
 * mahoraga watch <folder> [--dry] [--quiet SECONDS]   spin --auto whenever new files land
 * mahoraga schedule <folder> daily [--at HH:MM] [--os linux|mac|windows]   print the line to add
 * Exit codes: 0 success, 1 validation problem, 2 bad input.
 */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { formatHistory, spinHistory } from "./history.js";
import { KEEP_DAYS, purge } from "./purge.js";
import { currentOs, scheduleText, type Os } from "./schedule.js";
import { approve, InputError, listSuggestions, reject, setTrust, status } from "./suggest.js";
import { checkPolicy, RefusedError } from "./understand.js";
import { StateError } from "./fsutil.js";
import { LockedError, withLock } from "./lock.js";
import { undoLast } from "./undo.js";
import { QUIET_MS, watch } from "./watch.js";
import { spin } from "./wheel.js";

const USAGE = `Usage:
  mahoraga spin <folder> [--apply | --auto]
  mahoraga undo | suggest | status | history <folder>
  mahoraga approve <folder> <id> [--as FolderName]
  mahoraga reject <folder> <id>
  mahoraga trust <folder> <rule> <ask|act|silent>
  mahoraga purge <folder> [--apply] [--days N]
  mahoraga watch <folder> [--dry] [--quiet SECONDS]
  mahoraga schedule <folder> daily [--at HH:MM] [--os linux|mac|windows]`;

const COMMANDS = ["spin", "undo", "suggest", "approve", "reject", "trust", "status", "purge", "schedule", "watch", "history"];

function need(v: string | undefined, what: string): string {
  if (v === undefined) throw new InputError(`missing ${what}`);
  return v;
}

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version?: string };
  return pkg.version ?? "unknown";
}

function run(argv: string[]): number {
  if (argv[0] === "--version" || argv[0] === "-v") {
    console.log(`mahoraga ${version()}`);
    return 0;
  }
  if (argv.length === 0 || argv[0] === "help" || argv[0] === "--help" || argv[0] === "-h") {
    console.log(USAGE);
    return 0;
  }
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      apply: { type: "boolean", default: false },
      auto: { type: "boolean", default: false },
      days: { type: "string" },
      as: { type: "string" },
      at: { type: "string", default: "09:00" },
      os: { type: "string" },
      dry: { type: "boolean", default: false },
      quiet: { type: "string" },
    },
  });
  const [cmd, folderArg, a1, a2] = positionals;
  if (cmd === undefined || !COMMANDS.includes(cmd) || folderArg === undefined) throw new InputError("unknown command");
  const root = path.resolve(folderArg);
  checkPolicy(root);
  switch (cmd) {
    case "spin": {
      if (values.apply && values.auto) throw new InputError("use --apply or --auto, not both");
      const s = spin(root, values.auto ? "auto" : values.apply ? "apply" : "dry");
      console.log(s.report);
      if (s.newSuggestions.length) {
        console.log(`New rule suggestions: ${s.newSuggestions.map((x) => x.id).join(", ")}. See: mahoraga suggest <folder>`);
      }
      return s.rolledBack ? 1 : 0;
    }
    case "undo": {
      const { message, code } = withLock(root, () => undoLast(root));
      console.log(message);
      return code;
    }
    case "suggest": console.log(listSuggestions(root)); return 0;
    case "approve": console.log(approve(root, need(a1, "suggestion id"), values.as)); return 0;
    case "reject": console.log(reject(root, need(a1, "suggestion id"))); return 0;
    case "trust": console.log(setTrust(root, need(a1, "rule"), need(a2, "tier"))); return 0;
    case "status": console.log(status(root)); return 0;
    case "history": console.log(formatHistory(spinHistory(root))); return 0;
    case "watch": {
      if (values.apply) throw new InputError("watch never uses --apply: nobody is there to approve. Trusted rules act; others wait.");
      const quietMs = values.quiet === undefined ? QUIET_MS : Number(values.quiet) * 1000;
      if (!Number.isFinite(quietMs) || quietMs < 0) throw new InputError("--quiet must be a number of seconds");
      const w = watch(root, {
        mode: values.dry ? "dry" : "auto",
        quietMs,
        onSpin: (s) => {
          if (s.actions.length || s.held.length || s.problems.length) console.log(s.report);
        },
        onError: (e) => console.error(`Spin failed: ${(e as Error).message}`),
      });
      console.log(`Watching ${root} (${values.dry ? "dry run" : "trusted rules act"}). Press Ctrl+C to stop.`);
      process.on("SIGINT", () => {
        w.close();
        process.exit(0);
      });
      return 0;
    }
    case "schedule": {
      if (a1 !== "daily") throw new InputError("only `daily` is supported for now");
      const osName = values.os ?? currentOs();
      if (osName !== "linux" && osName !== "mac" && osName !== "windows") throw new InputError("--os must be linux, mac or windows");
      try {
        console.log(scheduleText(osName as Os, process.execPath, fileURLToPath(import.meta.url), root, values.at));
      } catch (e) {
        throw new InputError((e as Error).message);
      }
      return 0;
    }
    default: { // purge
      const days = values.days === undefined ? KEEP_DAYS : Number(values.days);
      if (!Number.isInteger(days) || days < 0) throw new InputError("--days must be a whole number");
      const r = purge(root, values.apply, days);
      const verb = values.apply ? "Deleted" : "Would delete (add --apply)";
      console.log(`${verb} ${r.files} quarantined files from ${r.spins.length} spins older than ${days} days.`);
      return 0;
    }
  }
}

function main(argv: string[]): number {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof RefusedError) console.error(`Refused: ${e.message}`);
    else if (e instanceof LockedError) console.error(`Busy: ${e.message}. Try again when it finishes.`);
    else if (e instanceof StateError) console.error(`Broken state: ${e.message}`);
    else if (e instanceof InputError || (e as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) console.error(`${(e as Error).message}\n${USAGE}`);
    else throw e;
    return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
