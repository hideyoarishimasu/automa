/** Files the wheel never touches: OS files, half-finished downloads, and patterns you add. */

/** Always skipped, whatever rules.json says. */
export const BUILT_IN_IGNORE = [
  // OS folder files: moving them breaks folder icons and views.
  "desktop.ini", "thumbs.db", "ehthumbs.db", "icon\r",
  // Downloads still in progress (Chrome, Firefox, Safari, Edge, wget/curl, torrent clients).
  "*.crdownload", "*.part", "*.partial", "*.download", "*.opdownload", "*.!ut", "*.!qb",
  // Office and editor lock or temp files.
  "~$*", "*.tmp", "*.swp", "*~", ".~lock.*#",
];

/** Turns a simple glob (* and ?) into a case-insensitive regex for the whole name. */
export function globToRegex(glob: string): RegExp {
  const body = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${body}$`, "is");
}

export function makeIgnore(extra: string[]): (name: string) => boolean {
  const res = [...BUILT_IN_IGNORE, ...extra].map(globToRegex);
  return (name) => res.some((re) => re.test(name));
}
