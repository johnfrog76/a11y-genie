import { describe, expect, it } from "vitest";
import { renderHtmlReport } from "../../src/html-report.js";
import { applyIgnores, fixedIgnores, withoutIgnored } from "../../src/ignores.js";
import type { IgnoreEntry } from "../../src/ignored-ledger.js";
import { daysSince, renderReport } from "../../src/report.js";
import { cardsOf } from "../../src/cards.js";
import { readGoldenRecord } from "../helpers/goldens.js";
import { validate } from "../helpers/json-schema.js";
import { neverClaimViolations } from "../helpers/never-claim.js";
import { readFileSync } from "node:fs";

const schema = JSON.parse(
  readFileSync(new URL("../../schema/scan-1.json", import.meta.url), "utf8"),
) as Record<string, never>;
const golden = readGoldenRecord("impact-mix");
const ids = golden.findings.map((finding) => finding.id);
const entry = (id: string, date = "2026-11-10"): IgnoreEntry => ({
  id,
  reason: "the vendor widget is replaced in March",
  date,
  scan: "2026-11-09T10-00-00Z",
});

describe("applying a site's ignores to a scan", () => {
  it("moves the finding to ignored with its elements, and counts it no more", () => {
    const critical = golden.findings.find((finding) => finding.impact === "critical");
    expect(critical).toBeDefined();
    const record = applyIgnores(golden, [entry(critical?.id ?? "")]);
    expect(record.findings.map((f) => f.id)).not.toContain(critical?.id);
    expect(record.ignored).toEqual([{ ...entry(critical?.id ?? ""), finding: critical }]);
    expect(record.summary.critical).toBe(golden.summary.critical - 1);
    expect(validate(schema, record)).toEqual([]);
  });

  it("never lets an ignored finding change the exit", () => {
    expect(golden.exit).toBe(1);
    const all = applyIgnores(
      golden,
      ids.map((id) => entry(id)),
    );
    expect(all.findings).toEqual([]);
    expect(all.exit).toBe(0);
    expect(all.ignored).toHaveLength(ids.length);
  });

  it("gives an ignored finding no card", () => {
    const record = applyIgnores(golden, [entry(ids[0] ?? "")]);
    expect(cardsOf(record).map((card) => card.id)).not.toContain(ids[0]);
  });

  it("leaves a record with no ignores as it is", () => {
    expect(applyIgnores(golden, [])).toBe(golden);
    expect(applyIgnores(golden, [entry("axe/nothing@nowhere")])).toBe(golden);
  });

  it("takes ignored findings out of an earlier scan, and finds the ones a check no longer finds", () => {
    const earlier = withoutIgnored(golden, [entry(ids[0] ?? "")]);
    expect(earlier.findings.map((f) => f.id)).toEqual(ids.slice(1));
    const now = { ...golden, findings: golden.findings.slice(1) };
    expect(fixedIgnores([entry(ids[0] ?? ""), entry("axe/never@found")], golden, now)).toEqual([
      { ...entry(ids[0] ?? ""), status: "fixed" },
    ]);
  });
});

describe("the Ignored section of each report", () => {
  const record = applyIgnores({ ...golden, startedAt: "2026-11-19T20:14:03Z" }, [entry(ids[0] ?? "")]);
  const fixed = {
    ...record,
    ignored: [...record.ignored, { ...entry("axe/gone@home"), status: "fixed" as const }],
  };

  it("lists each with its reason, how long ago it was set, and the elements found now, in report.md", () => {
    const md = renderReport(fixed);
    const section = md.slice(md.indexOf("## Ignored"));
    expect(section).toContain(`- Finding: \`${ids[0]}\``);
    expect(section).toContain("- Reason: the vendor widget is replaced in March");
    expect(section).toContain("- Ignored on 2026-11-10, 9 days before this scan");
    expect(section).toContain("- Element: ");
    expect(section).toContain("- Fixed: this check no longer finds it.");
    expect(neverClaimViolations(md)).toEqual([]);
  });

  it("has the same section, linked from the contents, in report.html", () => {
    const html = renderHtmlReport(fixed);
    expect(html).toContain('<li><a href="#ignored">Ignored</a></li>');
    expect(html).toContain('<h2 id="ignored">Ignored</h2>');
    expect(html).toContain("on 2026-11-10, 9 days before this scan");
    expect(html).toContain("Fixed: this check no longer finds it.");
    expect(neverClaimViolations(html)).toEqual([]);
  });

  it("counts whole days, and never below zero", () => {
    expect(daysSince("2026-11-19", "2026-11-19T23:59:00Z")).toBe(0);
    expect(daysSince("2026-11-18", "2026-11-19T00:01:00Z")).toBe(1);
    expect(daysSince("2026-12-01", "2026-11-19T00:00:00Z")).toBe(0);
  });
});
