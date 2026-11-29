/**
 * `a11y-genie ignore <finding-id> --reason <text> [<scan> | --site <origin>]`, and `--remove`: sets one finding of
 * one site aside, with a reason, or takes an ignore back (src/ignored-ledger.ts). It takes effect from the next
 * `scan` or `check`: a stored `scan.json` is the record of what was found, and is never written again.
 *
 * An ignore is meant to be a person's decision. With no terminal it refuses, and nothing overrides that: a plain CI
 * step or a piped run cannot use it. A terminal does not prove a person is there (a pseudo-terminal gets through), and
 * `ignored.json` is a file anyone who can write the scans folder can change, so this is a speed bump, not a boundary
 * (docs/KNOWN-GAPS.md, G9). What holds is that an ignore is never silent: every report lists it.
 *
 * The finding must be one the scan found (or one already ignored). The scan is found as `cards` finds it: `<scan>`,
 * `--site`, or the only site (src/baseline.ts).
 */

import { statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { readScanFile, scanToRead } from "./baseline.js";
import { IGNORED_FILE, type IgnoreEntry, readIgnored, REASON_MAX, writeIgnored } from "./ignored-ledger.js";
import { printableLine } from "./printable.js";
import { Refusal } from "./refusal.js";
import { parseFlags } from "./scan-command.js";
import { defaultScansDir } from "./scans-folder.js";

export const IGNORE_FLAGS = {
  reason: { type: "string" },
  remove: { type: "boolean" },
  site: { type: "string" },
} as const;

/** Whether a person is at a terminal to make the decision. Tests pass their own. */
export interface Person {
  present: boolean;
}

const TERMINAL: Person = { present: process.stdin.isTTY === true && process.stdout.isTTY === true };

const shown = (text: string, max = 120): string => printableLine(text).slice(0, max);

export function ignoreCommand(args: string[], helpHint: string, person: Person = TERMINAL): void {
  const { values, positionals } = parseFlags(args, IGNORE_FLAGS, helpHint);
  const [id, given, extra] = positionals;
  if (extra !== undefined) {
    throw new Refusal(
      `ignore takes a finding id and one scan folder, and got more: ${JSON.stringify(shown(extra, 80))}`,
      helpHint,
    );
  }
  if (id === undefined || id === "") {
    throw new Refusal(
      "ignore needs the id of the finding to set aside.",
      'give it as report.md shows it, such as: a11y-genie ignore "axe/color-contrast@home" --reason "<why>"',
    );
  }
  const remove = values.remove === true;
  const reason = (values.reason as string | undefined)?.trim();
  if (remove && reason !== undefined) {
    throw new Refusal(
      "ignore takes --reason to set a finding aside, or --remove to take it back, and got both.",
      "give one of the two.",
    );
  }
  if (!remove && (reason === undefined || reason === "")) {
    throw new Refusal(
      "ignore needs --reason: why this finding is set aside, for whoever reads the report.",
      'give one in your own words, such as --reason "the vendor widget is replaced in March"',
    );
  }
  if (
    reason !== undefined &&
    (reason.length > REASON_MAX ||
      [...reason].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f))
  ) {
    throw new Refusal(
      `--reason is one line of at most ${REASON_MAX} characters.`,
      "give a shorter reason, on one line.",
    );
  }
  // Checked last of the arguments and first of everything else, so a person who mistyped hears that first.
  if (!person.present) {
    throw new Refusal(
      "ignore is a person's decision, and there is no terminal here.",
      "run it yourself, in a terminal, or fix the finding instead.",
    );
  }

  const path = scanToRead(given, values.site as string | undefined, defaultScansDir(), "ignore");
  const record = readScanFile(path, "the scan");
  const folder = statSync(path).isDirectory() ? path : dirname(path);
  const ledger = join(dirname(folder), IGNORED_FILE);
  const entries = readIgnored(ledger);

  if (remove) {
    if (!entries.some((entry) => entry.id === id)) {
      const ignored = entries.slice(0, 3).map((entry) => entry.id);
      throw new Refusal(
        `${shown(id)} is not ignored on this site.`,
        ignored.length === 0
          ? "nothing is ignored on this site."
          : `the ignored findings: ${ignored.join(", ")}${entries.length > 3 ? `, and ${entries.length - 3} more` : ""}.`,
      );
    }
    writeIgnored(
      ledger,
      entries.filter((entry) => entry.id !== id),
    );
    console.log(shown(`No longer ignored: ${id}. From the next scan or check, it counts again.`, 400));
    return;
  }

  const found = record.findings.some((finding) => finding.id === id && finding.status !== "fixed");
  if (!found && !record.ignored.some((item) => item.id === id) && !entries.some((entry) => entry.id === id)) {
    // A checklist Fail is a person's answer, in checklist.json, never in scan.json: it changes by answering again (#285).
    if (id.startsWith("manual/")) {
      throw new Refusal(
        `${shown(id)} is a checklist answer: run checklist again to change it.`,
        `a11y-genie checklist "${shown(folder, 200)}" offers each earlier answer back.`,
      );
    }
    const first = record.findings.find((finding) => finding.status !== "fixed")?.id;
    throw new Refusal(
      `the scan has no finding ${shown(id)}: ${shown(folder, 200)}`,
      first === undefined
        ? "the scan has no open findings to set aside."
        : `give an id from its findings, such as ${shown(first)}; report.md lists each one.`,
    );
  }
  const entry: IgnoreEntry = {
    id,
    reason: reason as string,
    date: new Date().toISOString().slice(0, 10),
    scan: basename(folder),
  };
  const again = entries.some((e) => e.id === id);
  writeIgnored(ledger, [...entries.filter((e) => e.id !== id), entry]);
  console.log(
    shown(
      `${again ? "Ignored again, with the new reason" : "Ignored"}: ${id}, from the next scan or check. The reason: ${entry.reason}`,
      800,
    ),
  );
  console.log(
    "Every report lists it under Ignored, with its reason. This scan's own scan.json is not changed.",
  );
}
