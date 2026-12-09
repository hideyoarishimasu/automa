# Dependencies

Runtime: none. `dependencies` in package.json must stay empty.

Every dev package needs a note here: why, the built-in we rejected, provenance, age, and install scripts.

## typescript 7.0.2
- Why: strict type checking and compiling. Node's built-in type stripping does not type-check.
- Published 2026-07-08 by Microsoft. Ships native `tsc` binaries as optional per-platform packages (@typescript/typescript-<platform>).
- Install scripts: none.

## @types/node 24.19.4
- Why: types for Node built-ins. No built-in alternative.
- Published 2026-11-25 by DefinitelyTyped. Pulls in undici-types.
- Install scripts: none.
