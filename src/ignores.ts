/**
 * Applying a site's ignores (src/ignored-ledger.ts) to a scan's record. An ignored finding moves from `findings` to
 * `ignored`, with its reason and day and every element this scan found: it never changes the exit, gets no card,
 * and every report lists it. The key is the finding's id alone, so a new element under an ignored rule on the same
 * page stays ignored, and the report shows it.
 */

import { IMPACTS, type Impact } from "./finding.js";
import type { IgnoreEntry } from "./ignored-ledger.js";
import { atOrAbove, DEFAULT_FAIL_ON } from "./rule-flags.js";
import type { RecordIgnored, ScanRecord } from "./scan-record.js";

/** `record` with the findings `entries` name moved to `ignored`, and its counts and exit read again. */
export function applyIgnores(record: ScanRecord, entries: readonly IgnoreEntry[]): ScanRecord {
  if (entries.length === 0) return record;
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const kept = record.findings.filter((finding) => !byId.has(finding.id));
  const ignored: RecordIgnored[] = record.findings.flatMap((finding) => {
    const entry = byId.get(finding.id);
    return entry === undefined ? [] : [{ ...entry, finding }];
  });
  if (ignored.length === 0) return record;
  const violations = kept.filter((finding) => finding.kind === "violation");
  const count = (impact: Impact): number => violations.filter((finding) => finding.impact === impact).length;
  const [critical, serious, moderate, minor] = IMPACTS.map(count) as [number, number, number, number];
  const failOn = record.options?.failOn ?? DEFAULT_FAIL_ON;
  return {
    ...record,
    // Advice, needs-review items and ignored findings never change the exit.
    exit:
      violations.some((finding) => atOrAbove(finding.impact, failOn)) || record.summary.notScanned > 0
        ? 1
        : 0,
    summary: {
      ...record.summary,
      critical,
      serious,
      moderate,
      minor,
      advice: kept.filter((finding) => finding.kind === "advice").length,
    },
    findings: kept,
    ignored: [...record.ignored, ...ignored],
  };
}

/** `record` without the findings `entries` name: an earlier scan, so an ignored finding never reads as fixed or new. */
export function withoutIgnored(record: ScanRecord, entries: readonly IgnoreEntry[]): ScanRecord {
  const ids = new Set(entries.map((entry) => entry.id));
  return { ...record, findings: record.findings.filter((finding) => !ids.has(finding.id)) };
}

/**
 * The ignores that were found in `baseline` (as a finding, or already ignored) and are found no longer in `now`:
 * on a `check`, these read as fixed under *Ignored*.
 */
export function fixedIgnores(
  entries: readonly IgnoreEntry[],
  baseline: ScanRecord,
  now: ScanRecord,
): RecordIgnored[] {
  const before = new Set([...baseline.findings.map((f) => f.id), ...baseline.ignored.map((i) => i.id)]);
  const found = new Set([...now.findings.map((f) => f.id), ...now.ignored.map((i) => i.id)]);
  return entries
    .filter((entry) => before.has(entry.id) && !found.has(entry.id))
    .map((entry) => ({ ...entry, status: "fixed" as const }));
}
