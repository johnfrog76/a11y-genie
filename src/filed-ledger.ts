/**
 * The ledger of cards filed in ToolKit: `filed.json`, in the site's folder, beside its scan folders. Each entry is
 * one finding filed in one Space: the finding's id, ToolKit's card, the Space, the scan it came from and the date.
 * A later `cards --toolkit` does not file a finding already on it for the same Space, whatever its elements are
 * now; `--refile` files it again. The card is about the condition; a rescan saying *fixed* is its acceptance.
 *
 * The file is read as untrusted input, as a baseline is: held to a size limit, parsed as JSON only and checked
 * field by field before anything is used. It is written after each card is filed, whole, by writing a new file
 * and renaming it over the old one, so a run stopped part-way never loses a card already filed.
 */

import { readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Refusal } from "./refusal.js";

export const LEDGER_FILE = "filed.json";

/** What the file says it is, and its version. A file of another version is refused, never overwritten. */
const LEDGER_KIND = "a11y-genie-filed";
const LEDGER_VERSION = 1;

/** The largest ledger read: about 20,000 entries. */
export const LEDGER_MAX_BYTES = 5 * 1024 * 1024;

export interface LedgerEntry {
  /** The finding's id, `<source>/<rule>@<page key>`. */
  id: string;
  /** ToolKit's card, `<Type> <id>`, or `unknown` when its line did not say. */
  card: string;
  /** The Space it was filed in. */
  space: string;
  /** The scan folder's name, its start time. */
  scan: string;
  /** The day it was filed, `YYYY-MM-DD`, in UTC. */
  date: string;
}

/** The ledger's path for a scan folder: the folder above it, the site's. */
export function ledgerPath(scanFolder: string): string {
  return join(dirname(scanFolder), LEDGER_FILE);
}

const HINT = `move ${LEDGER_FILE} aside to start a new one, or run the version that wrote it.`;
/** A text field: 1 to 200 characters, none of them a control character. */
const TEXT_MAX = 200;
const isText = (value: string): boolean =>
  value.length >= 1 &&
  value.length <= TEXT_MAX &&
  ![...value].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The ledger at `path`: its entries, or none when there is no file. A file that does not read is a refusal. */
export function readLedger(path: string): LedgerEntry[] {
  let size: number;
  try {
    size = statSync(path).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new Refusal(
      `${LEDGER_FILE} cannot be read: ${(error as NodeJS.ErrnoException).code ?? "error"}`,
      HINT,
    );
  }
  if (size > LEDGER_MAX_BYTES) {
    throw new Refusal(`${LEDGER_FILE} is over the ${LEDGER_MAX_BYTES} byte limit on a ledger.`, HINT);
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Refusal(`${LEDGER_FILE} is not JSON.`, HINT);
  }
  const ledger = data as { kind?: unknown; version?: unknown; filed?: unknown };
  if (
    typeof data !== "object" ||
    data === null ||
    ledger.kind !== LEDGER_KIND ||
    !Array.isArray(ledger.filed)
  ) {
    throw new Refusal(`${LEDGER_FILE} is not a ledger A11y Genie wrote.`, HINT);
  }
  if (ledger.version !== LEDGER_VERSION) {
    throw new Refusal(
      `${LEDGER_FILE} is a ledger of version ${String(ledger.version).slice(0, 20)}, and this version of A11y Genie reads version ${LEDGER_VERSION}.`,
      HINT,
    );
  }
  return ledger.filed.map((entry: unknown, i: number) => {
    const e = entry as Partial<Record<keyof LedgerEntry, unknown>>;
    const ok =
      typeof entry === "object" &&
      entry !== null &&
      (["id", "card", "space", "scan"] as const).every((k) => typeof e[k] === "string" && isText(e[k])) &&
      typeof e.date === "string" &&
      DATE.test(e.date);
    if (!ok)
      throw new Refusal(`${LEDGER_FILE} is not a ledger A11y Genie wrote: entry ${i} does not read.`, HINT);
    return { id: e.id, card: e.card, space: e.space, scan: e.scan, date: e.date } as LedgerEntry;
  });
}

/** Writes the whole ledger: a new file beside it, renamed over the old one in one step. */
export function writeLedger(path: string, entries: readonly LedgerEntry[]): void {
  const next = `${path}.${process.pid}.next`;
  writeFileSync(
    next,
    `${JSON.stringify({ kind: LEDGER_KIND, version: LEDGER_VERSION, filed: entries }, null, 2)}\n`,
  );
  renameSync(next, path);
}

/** The entry for a finding in a Space, when it is on the ledger. */
export function filedEntry(
  entries: readonly LedgerEntry[],
  id: string,
  space: string,
): LedgerEntry | undefined {
  return entries.find((entry) => entry.id === id && entry.space === space);
}
