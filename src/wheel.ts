/** Turns the wheel once: steps 1 to 8 in order. A failed Validate rolls back and skips Learn. */
import { act } from "./act.js";
import { deliver } from "./deliver.js";
import { learn } from "./learn.js";
import { withLock } from "./lock.js";
import { plan } from "./plan.js";
import { reason } from "./reason.js";
import { retrieve } from "./retrieve.js";
import { understand } from "./understand.js";
import { validate } from "./validate.js";
import type { Mode, SpinState } from "./types.js";

export function spin(root: string, mode: Mode, batchSize?: number): SpinState {
  // A dry run only reads, so it needs no lock.
  return mode === "dry" ? turn(root, mode, batchSize) : withLock(root, () => turn(root, mode, batchSize));
}

function turn(root: string, mode: Mode, batchSize?: number): SpinState {
  let s = understand(root, mode);
  s = plan(s, batchSize);
  s = retrieve(s);
  s = reason(s);
  s = act(s);
  s = validate(s);
  s = deliver(s);
  s = learn(s);
  return s;
}
