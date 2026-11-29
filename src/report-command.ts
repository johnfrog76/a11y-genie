/**
 * `a11y-genie report [<scan>] [--site <origin>] [--format md,html]`: writes `report.md` and `report.html` again, in
 * the scan folder, from its `scan.json`, with this version's renderers and no browser. `scan.json` is the record the
 * reports are made from, so it is read and never written: `--format json` is a refusal.
 *
 * `<scan>` is a scan folder, or the `scan.json` in it; with none, the latest scan of the site `--site` names, or of
 * the only site in the scans folder (src/baseline.ts). The checklist's answers, `checklist.json` beside it, are in the
 * reports too (src/checklist.ts). The `scan.json` is read as `check --baseline` reads one:
 * held to its size limit, parsed as JSON only and checked against the schema before a field is read. Exit 0, or 2
 * on a refusal, with nothing written.
 */

import { statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readScanFile, scanToRead } from "./baseline.js";
import { readChecklist, withChecklist } from "./checklist.js";
import { shotReader } from "./element-shots.js";
import { renderHtmlReport } from "./html-report.js";
import { printable, printableLine } from "./printable.js";
import { Refusal } from "./refusal.js";
import { renderReport } from "./report.js";
import type { ScanRecord } from "./scan-record.js";
import { parseFlags } from "./scan-command.js";
import { defaultScansDir } from "./scans-folder.js";

export const REPORT_FLAGS = {
  site: { type: "string" },
  format: { type: "string", multiple: true },
} as const;

/** The reports `report` writes, by `--format` name. */
const REPORTS = { md: "report.md", html: "report.html" } as const;
export type ReportFormat = keyof typeof REPORTS;

/** Codes that mean the folder cannot be written here, so the run refuses instead of failing. */
const UNWRITABLE = ["EACCES", "EPERM", "ENOENT", "ENOTDIR", "EROFS", "ENOSPC", "EISDIR"];

function reportFormats(values: string[] | undefined): ReportFormat[] {
  const chosen: ReportFormat[] = [];
  for (const value of values ?? ["md,html"]) {
    for (const name of value.split(",")) {
      if (name === "json") {
        throw new Refusal(
          "report writes report.md and report.html, and scan.json is the record it reads them from: it is never written again.",
          "use --format md, html, or md,html.",
        );
      }
      if (name !== "md" && name !== "html") {
        throw new Refusal(
          `unknown --format: ${printableLine(name).slice(0, 80) || "(empty)"}`,
          "use md or html, or both, separated by a comma.",
        );
      }
      if (!chosen.includes(name)) chosen.push(name);
    }
  }
  return chosen;
}

export function reportCommand(args: string[], helpHint: string): void {
  const { values, positionals } = parseFlags(args, REPORT_FLAGS, helpHint);
  if (positionals.length > 1) {
    throw new Refusal(
      `report takes one scan folder, and got more: ${JSON.stringify(positionals[1]?.slice(0, 80))}`,
      helpHint,
    );
  }
  const formats = reportFormats(values.format as string[] | undefined);
  const path = scanToRead(positionals[0], values.site as string | undefined, defaultScansDir(), "report");
  const record = readScanFile(path, "the scan");
  const folder = statSync(path).isDirectory() ? path : dirname(path);

  const written = writeReports(folder, withChecklist(record, readChecklist(folder, record)), formats);
  console.log(printable(`Wrote ${written.join(" and ")} again in ${folder}, from its scan.json.`));
}

/**
 * Writes the reports of `record` into `folder`, and returns their names. A folder that cannot be written is a refusal
 * while nothing is written yet; after that, a failure is unexpected (exit 3), never a refusal.
 */
export function writeReports(
  folder: string,
  record: ScanRecord,
  formats: readonly ReportFormat[] = ["md", "html"],
): string[] {
  const written: string[] = [];
  try {
    for (const format of formats) {
      const text = format === "md" ? renderReport(record) : renderHtmlReport(record, shotReader(folder));
      writeFileSync(join(folder, REPORTS[format]), text, "utf8");
      written.push(REPORTS[format]);
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (written.length === 0 && UNWRITABLE.includes(code)) {
      throw new Refusal(
        `cannot write the reports in ${folder}: ${code}`,
        "give a scan folder you may write to.",
      );
    }
    throw error;
  }
  return written;
}
