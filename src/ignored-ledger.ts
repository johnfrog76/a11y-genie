/**
 * The ignores of a site: `ignored.json`, in the site's folder beside its scan folders and `filed.json`. Each entry is
 * one finding a person set aside, by its id, with the reason they gave, the day, and the scan it was made against. It
 * has no expiry: every report shows how long ago it was set. `a11y-genie ignore` writes it; `scan` and `check` read
 * it and move those findings to the record's `ignored`, where they never change the exit and every report lists them.
 *
 * Read as untrusted input, as `filed.json` is: held to a size limit, parsed as JSON only, every field checked. Written
 * whole, by renaming a new file over the old one.
 */

import { readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "./refusal.js";
import { originKey } from "./scans-folder.js";

export const IGNORED_FILE = "ignored.json";
const KIND = "a11y-genie-ignored";
const VERSION = 1;

/** The largest ledger read. */
export const IGNORED_MAX_BYTES = 5 * 1024 * 1024;

/** The longest reason kept, in characters. */
export const REASON_MAX = 500;

export interface IgnoreEntry {
  /** The finding's id, `<source>/<rule>@<page key>`: the finding is ignored whatever its elements become. */
  id: string;
  /** Why, in the person's words. */
  reason: string;
  /** The day it was set, `YYYY-MM-DD`, in UTC. */
  date: string;
  /** The scan folder's name it was set against, its start time. */
  scan: string;
}

/** The ledger's path for the site `origin` under the scans folder `root`. */
export function ignoredPath(root: string, origin: string): string {
  return join(root, originKey(origin), IGNORED_FILE);
}

const HINT = `move ${IGNORED_FILE} aside to start again, or run the version that wrote it.`;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const hasControl = (value: string): boolean =>
  [...value].some((c) => (c.charCodeAt(0) < 0x20 && c !== "\n") || c.charCodeAt(0) === 0x7f);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length >= 1 && value.length <= max && !hasControl(value);

/** The ignores at `path`, or none when there is no file. A file that does not read is a refusal. */
export function readIgnored(path: string): IgnoreEntry[] {
  let size: number;
  try {
    size = statSync(path).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Refusal(
      `${IGNORED_FILE} cannot be read: ${(error as NodeJS.ErrnoException).code ?? "error"}`,
      HINT,
    );
  }
  if (size > IGNORED_MAX_BYTES) {
    throw new Refusal(`${IGNORED_FILE} is over the ${IGNORED_MAX_BYTES} byte limit on a ledger.`, HINT);
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Refusal(`${IGNORED_FILE} is not JSON.`, HINT);
  }
  const ledger = data as { kind?: unknown; version?: unknown; ignored?: unknown };
  if (typeof data !== "object" || data === null || ledger.kind !== KIND || !Array.isArray(ledger.ignored)) {
    throw new Refusal(`${IGNORED_FILE} is not a ledger A11y Genie wrote.`, HINT);
  }
  if (ledger.version !== VERSION) {
    throw new Refusal(
      `${IGNORED_FILE} is a ledger of version ${String(ledger.version).slice(0, 20)}, and this version of A11y Genie reads version ${VERSION}.`,
      HINT,
    );
  }
  return ledger.ignored.map((entry: unknown, i: number) => {
    const e = (typeof entry === "object" && entry !== null ? entry : {}) as Partial<
      Record<keyof IgnoreEntry, unknown>
    >;
    if (!(
      isText(e.id, 200) &&
      isText(e.reason, REASON_MAX) &&
      isText(e.scan, 200) &&
      typeof e.date === "string" &&
      DATE.test(e.date)
    )) {
      throw new Refusal(`${IGNORED_FILE} is not a ledger A11y Genie wrote: entry ${i} does not read.`, HINT);
    }
    return { id: e.id, reason: e.reason, date: e.date, scan: e.scan };
  });
}

/** Writes the whole ledger: a new file beside it, renamed over the old one in one step. */
export function writeIgnored(path: string, entries: readonly IgnoreEntry[]): void {
  const next = `${path}.${process.pid}.next`;
  writeFileSync(next, `${JSON.stringify({ kind: KIND, version: VERSION, ignored: entries }, null, 2)}\n`);
  renameSync(next, path);
}
