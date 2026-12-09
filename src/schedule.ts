/** Prints the line to run a daily `spin --auto`. It never edits your system. */
import { createHash } from "node:crypto";
import * as path from "node:path";
import { STATE_DIR } from "./types.js";

export type Os = "linux" | "mac" | "windows";

export function currentOs(): Os {
  return process.platform === "darwin" ? "mac" : process.platform === "win32" ? "windows" : "linux";
}

export function parseTime(at: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(at);
  const hour = Number(m?.[1]);
  const minute = Number(m?.[2]);
  if (!m || hour > 23 || minute > 59) throw new Error(`bad time "${at}", use HH:MM`);
  return { hour, minute };
}

const xml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dq = (s: string): string => `"${s.replace(/(["\\$`])/g, "\\$1")}"`;

/** node: path to node. cli: path to cli.js. folder: absolute folder. */
export function scheduleText(osName: Os, node: string, cli: string, folder: string, at: string): string {
  const { hour, minute } = parseTime(at);
  const log = path.join(folder, STATE_DIR, "schedule.log");
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  if (osName === "linux") {
    // cron treats % as a newline, so escape it.
    const cmd = `${dq(node)} ${dq(cli)} spin ${dq(folder)} --auto >> ${dq(log)} 2>&1`.replace(/%/g, "\\%");
    return [`Add this line with \`crontab -e\` to spin daily at ${hhmm}:`, "", `${minute} ${hour} * * * ${cmd}`].join("\n");
  }
  if (osName === "mac") {
    const label = `com.mahoraga.${createHash("sha256").update(folder).digest("hex").slice(0, 8)}`;
    const args = [node, cli, "spin", folder, "--auto"].map((a) => `    <string>${xml(a)}</string>`).join("\n");
    return [
      `Save this as ~/Library/LaunchAgents/${label}.plist, then run:`,
      `  launchctl load ~/Library/LaunchAgents/${label}.plist`, "",
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">`,
      `<plist version="1.0">`, `<dict>`,
      `  <key>Label</key><string>${label}</string>`,
      `  <key>ProgramArguments</key>`, `  <array>`, args, `  </array>`,
      `  <key>StartCalendarInterval</key>`,
      `  <dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer></dict>`,
      `  <key>StandardOutPath</key><string>${xml(log)}</string>`,
      `  <key>StandardErrorPath</key><string>${xml(log)}</string>`,
      `</dict>`, `</plist>`,
    ].join("\n");
  }
  const tr = `\\"${node}\\" \\"${cli}\\" spin \\"${folder}\\" --auto`;
  return [`Run this in a Command Prompt to spin daily at ${hhmm}:`, "",
    `schtasks /Create /SC DAILY /ST ${hhmm} /TN "MahoRaga ${path.basename(folder)}" /TR "${tr}"`].join("\n");
}
