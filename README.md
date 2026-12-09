# MahoRaga

One spin of the wheel for a folder: scan, plan moves and renames, apply with an undo log, verify nothing went missing, report, and learn.

Needs Node 24 LTS or newer. No runtime dependencies. Tested in CI on Linux and Windows (macOS on demand).

    npm ci --ignore-scripts
    npm test                                          # builds, then runs all tests
    alias mahoraga="node $PWD/dist/src/cli.js"

    mahoraga spin <folder>                            # dry run: show the plan
    mahoraga spin <folder> --apply                    # you approve the whole plan
    mahoraga spin <folder> --auto                     # unattended: only trusted rules act
    mahoraga undo <folder>                            # reverse the last spin
    mahoraga status <folder>                          # spins, rules, trust tiers
    mahoraga history <folder>                         # past spins: applied, undone, rolled back
    mahoraga suggest <folder>                         # rules the wheel proposes
    mahoraga approve <folder> <id> [--as FolderName]  # accept one
    mahoraga reject <folder> <id>                     # never suggest it again
    mahoraga trust <folder> <rule> <ask|act|silent>   # set a tier by hand
    mahoraga purge <folder> [--apply] [--days 30]     # delete old quarantine (manual only)
    mahoraga watch <folder> [--dry] [--quiet 5]       # spin --auto whenever new files land
    mahoraga schedule <folder> daily [--at 09:00]     # print the cron/launchd/schtasks line

Exit codes: 0 success, 1 validation problem (spin rolled back), 2 bad input or refused folder.

## The wheel, one file per step

| File | Step |
|---|---|
| src/understand.ts | 1 Load rules, memory, safety policy |
| src/plan.ts | 2 Pick scope and the 25-file batch |
| src/retrieve.ts | 3 Hash files |
| src/reason.ts | 4 Propose moves and renames |
| src/act.ts | 5 Write undo log, then move |
| src/validate.ts | 6 Re-hash; roll back on any mismatch |
| src/deliver.ts | 7 Write the report |
| src/learn.ts | 8 Count unknown types, suggest rules |
| src/wheel.ts | Runs 1 to 8 |
| src/cli.ts | Commands |

State lives in `<folder>/.mahoraga/` (rules.json, memory.json, suggestions.json, hashes.json, spins/, last-report.md). Delete it to reset.

`hashes.json` remembers the hashes of sorted files (by size, modified time and file id), so a big folder isn't re-read on every spin: a repeat spin over 10,000 sorted files (1 GB) went from about 2.3 s to 0.2 s. Files about to move are always hashed fresh, and a cached hash that would mark a file as a duplicate is checked again first.

## Trust tiers

Every rule (each folder, plus `duplicates` and `archive`) starts at **ask**: it acts only when you run `--apply`. After 5 clean applied spins it becomes **act** and also runs on `--auto`. Any undo drops it back to ask. **silent** (act, but the report shows only a count) is only set by you.

## Duplicates and archive

Duplicates (same content hash) are never deleted. The shortest-named copy stays; the others move to `.mahoraga/quarantine/<spin>/`, and undo brings them back.

## Name rules

`rules.json` can also sort by words in the file name. These beat file-type rules:

    "names": { "Screenshots": ["screenshot", "screencast"], "Receipts": ["invoice", "receipt"] }

Words match whole words, with a plural "s" also allowed. The Learn step counts words that keep appearing in file names (4+ letters, skipping noise such as "copy" or "final"), and after 5 files it suggests a name rule (`name-<word>`). A `rules.json` written before name rules existed gets none added.

## Learning from your corrections

If you move a file the wheel sorted into a different folder (say `Documents/tax-return.pdf` to `Taxes/`), the next applied spin notices. The file is matched by its file id and size, so this needs no extra reading. The rule that placed it drops back to the ask tier. After 3 alike corrections, the wheel suggests a fix such as `name-return-to-taxes` or `ext-pdf-to-taxes`. Approving an extension fix moves that extension out of its old folder.

After you approve a rule, files of that type already in `Other/` move to the new folder on the next spin.

Watch mode waits for 5 quiet seconds after new files land, then spins with `--auto`, so only trusted rules act. It never uses `--apply`.

Archiving is off by default. Set `"archiveAfterDays": 180` in `.mahoraga/rules.json` and sorted files untouched that long move to `Archive/<folder>/`.

`rules.json` is checked before every spin. Folder names must be plain names (letters, digits, spaces, `-`, `_`), so a rule can never move files outside your folder. Extensions are tidied (`.PNG` becomes `png`), and a file with the wrong shape stops the tool with a message naming the problem.

Some files are always left alone: OS folder files (`desktop.ini`, `Thumbs.db`), downloads still in progress (`.crdownload`, `.part`, `.download` and similar), and Office or editor lock files (`~$*`, `*.tmp`, `*~`). Add your own patterns with `"ignore": ["*.log"]` in `rules.json` (`*` and `?` wildcards, case-insensitive).

Only one spin runs per folder at a time (`.mahoraga/lock`); a lock left by a crashed run is taken over. If a move fails partway, every earlier move in that spin is put back. A broken state file stops the tool with a clear message instead of a crash.

The tool refuses system folders, the home folder root and any folder holding `.git`.

## Supply chain

`.npmrc` pins exact versions, blocks install scripts, and refuses packages younger than 7 days (`min-release-age`, npm 11.10+). Run `npm audit signatures` to check registry signatures. See DEPENDENCIES.md before adding any package.
