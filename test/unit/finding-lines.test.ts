import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TERMINAL_FINDINGS_LISTED } from "../../src/cards.js";
import { findingLines } from "../../src/scan-command.js";
import type { RecordFinding, ScanRecord } from "../../src/scan-record.js";

// The lines `scan` and `check` print under *Found*: each open violation, worst first, at most
// TERMINAL_FINDINGS_LISTED (#264). Built from the committed golden of the page with every kind of finding; no browser.

const golden = JSON.parse(
  readFileSync(new URL("../goldens/everything/scan.json", import.meta.url), "utf8"),
) as ScanRecord;

function withFindings(findings: RecordFinding[], command: ScanRecord["command"] = "scan"): ScanRecord {
  return { ...golden, command, findings };
}

const violation = golden.findings.find((f) => f.kind === "violation") as RecordFinding;

describe("findingLines", () => {
  it("lists each open violation of the golden, worst first, by the report's short title", () => {
    const lines = findingLines(golden, []);
    const violations = golden.findings.filter((f) => f.kind === "violation");
    expect(lines).toHaveLength(Math.min(violations.length, TERMINAL_FINDINGS_LISTED));
    expect(lines[0]).toBe("  critical  Image with no text alternative, on everything.html (1 element)");
    for (const line of lines) expect(line).toMatch(/^ {2}(critical|serious |moderate|minor {3}) {2}\S/);
  });

  it(`stops at ${TERMINAL_FINDINGS_LISTED} and counts the rest`, () => {
    const many = Array.from({ length: TERMINAL_FINDINGS_LISTED + 1 }, (_, i) => ({
      ...violation,
      id: `${violation.id}-${i}`,
    }));
    const lines = findingLines(withFindings(many), []);
    expect(lines).toHaveLength(TERMINAL_FINDINGS_LISTED + 1);
    expect(lines.at(-1)).toBe("  and 1 more: report.md lists every one.");
  });

  it("leaves out advice, fixed findings and those carried over unchecked", () => {
    const advice = { ...violation, id: "advice", kind: "advice" as const };
    const fixed = { ...violation, id: "fixed", status: "fixed" as const };
    const carried = { ...violation, id: "carried" };
    const lines = findingLines(withFindings([advice, fixed, carried, violation], "check"), [carried]);
    expect(lines).toHaveLength(1);
  });

  it('marks a new finding ", new" on a check only, and counts the elements not listed', () => {
    const fresh = { ...violation, status: "new" as const, elementsCut: 4 };
    expect(findingLines(withFindings([fresh], "check"), [])[0]).toMatch(/\(5 elements, new\)$/);
    expect(findingLines(withFindings([fresh], "scan"), [])[0]).toMatch(/\(5 elements\)$/);
    expect(findingLines(withFindings([{ ...fresh, status: "still" as const }], "check"), [])[0]).toMatch(
      /\(5 elements\)$/,
    );
  });
});
