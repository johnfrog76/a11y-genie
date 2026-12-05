import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { cardsOf } from "../../src/cards.js";
import { type Asker, checklistCommand } from "../../src/checklist-command.js";
import { CHECKLIST_ITEMS } from "../../src/checklist-items.js";
import {
  answersOf,
  type Checklist,
  checklistFindings,
  checklistJson,
  parseChecklist,
  withChecklist,
} from "../../src/checklist.js";
import { Refusal } from "../../src/refusal.js";
import { renderReport } from "../../src/report.js";
import { CANNOT_SEE, type ScanRecord } from "../../src/scan-record.js";
import { neverClaimViolations } from "../helpers/never-claim.js";
import { readGoldenRecord } from "../helpers/goldens.js";

// The guided checklist without a terminal: its items, the answers file as untrusted input, a Fail as a finding and a
// card, and the asking itself, with an Asker of the test's own.

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

/** The everything golden with a second page, `two.html`, so the checklist has two pages to ask about. */
function twoPages(): ScanRecord {
  const record = readGoldenRecord("everything");
  const first = record.pages[0] as ScanRecord["pages"][number];
  record.pages.push({ ...first, key: "two.html", url: first.url.replace("everything.html", "two.html") });
  return record;
}

function scanFolder(record: ScanRecord): string {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-checklist-unit-"));
  made.push(folder);
  writeFileSync(join(folder, "scan.json"), JSON.stringify(record, null, 2));
  return folder;
}

/** A person who types `lines`, one per question, then stops (the end of input). */
function person(lines: string[]): Asker & { said: string[]; asked: string[] } {
  const queue = [...lines];
  const said: string[] = [];
  const asked: string[] = [];
  return {
    present: true,
    said,
    asked,
    ask: async (question) => {
      asked.push(question);
      return queue.length === 0 ? null : (queue.shift() as string);
    },
    say: (line) => said.push(line),
    close: () => undefined,
  };
}

const parse = (data: unknown, record = readGoldenRecord("everything")): Checklist =>
  parseChecklist(data, record, "--answers", "hint", { sameScan: false, date: "2026-11-28" });

const file = (answers: unknown[]) => ({ kind: "a11y-genie-checklist", version: 1, answers });

describe("the checklist's items", () => {
  it("are the spec's eleven, with distinct ids, each in CANNOT_SEE in the checklist's order", () => {
    expect(CHECKLIST_ITEMS).toHaveLength(11);
    expect(new Set(CHECKLIST_ITEMS.map((item) => item.id)).size).toBe(11);
    const lines = CHECKLIST_ITEMS.map((item) => CANNOT_SEE.indexOf(item.cannotSee));
    expect(lines.every((at) => at >= 0)).toBe(true);
    expect([...lines].sort((a, b) => a - b)).toEqual(lines);
    expect(CANNOT_SEE).toHaveLength(12);
  });

  it("never claim a site is accessible, in a question or a Fail's words", () => {
    const words = CHECKLIST_ITEMS.flatMap((item) => [
      item.question,
      item.cannotSee,
      item.words.title,
      item.words.plain,
      item.words.fix,
    ]);
    expect(neverClaimViolations(words.join("\n"))).toEqual([]);
  });
});

describe("an answers file", () => {
  it("is taken, dated where it has no date, and put in the checklist's order", () => {
    const checklist = parse(
      file([
        { page: "everything.html", item: "motion", answer: "skip" },
        {
          page: "everything.html",
          item: "focus-order",
          answer: "pass",
          note: "  fine  ",
          date: "2026-11-01",
        },
      ]),
    );
    expect(checklist.answers).toEqual([
      { page: "everything.html", item: "focus-order", answer: "pass", note: "fine", date: "2026-11-01" },
      { page: "everything.html", item: "motion", answer: "skip", date: "2026-11-28" },
    ]);
  });

  it.each([
    ["not a checklist", { kind: "other", version: 1, answers: [] }, /is not a checklist A11y Genie reads/],
    ["another version", { kind: "a11y-genie-checklist", version: 2, answers: [] }, /of version 2/],
    ["an unknown page", file([{ page: "x.html", item: "motion", answer: "skip" }]), /no page "x\.html"/],
    ["an unknown item", file([{ page: "everything.html", item: "x", answer: "skip" }]), /no item "x"/],
    [
      "one item twice",
      file([
        { page: "everything.html", item: "motion", answer: "skip" },
        { page: "everything.html", item: "motion", answer: "pass" },
      ]),
      /answered twice/,
    ],
    [
      "a Fail with no note",
      file([{ page: "everything.html", item: "motion", answer: "fail" }]),
      /a Fail needs a note/,
    ],
    [
      "a Fail with a blank note",
      file([{ page: "everything.html", item: "motion", answer: "fail", note: "   " }]),
      /a Fail needs a note/,
    ],
    [
      "a note on two lines",
      file([{ page: "everything.html", item: "motion", answer: "pass", note: "a\nb" }]),
      /one line/,
    ],
    [
      "a note too long",
      file([{ page: "everything.html", item: "motion", answer: "pass", note: "x".repeat(501) }]),
      /at most 500/,
    ],
    [
      "a date not a day",
      file([{ page: "everything.html", item: "motion", answer: "pass", date: "28/11" }]),
      /does not match/,
    ],
  ])("with %s is refused", (_what, data, error) => {
    expect(() => parse(data)).toThrow(Refusal);
    expect(() => parse(data)).toThrow(error);
  });

  it("in the scan folder must be about that scan", () => {
    const record = readGoldenRecord("everything");
    const data = { ...file([]), scan: "2026-01-01T00:00:00Z" };
    expect(() =>
      parseChecklist(data, record, "checklist.json", "hint", { sameScan: true, date: "2026-11-28" }),
    ).toThrow(/answers of another scan/);
  });
});

describe("a Fail", () => {
  const record = readGoldenRecord("everything");
  const checklist = parse(
    file([
      { page: "everything.html", item: "color-alone", answer: "fail", note: "Red alone marks the sale." },
      { page: "everything.html", item: "focus-order", answer: "pass" },
    ]),
  );

  it("is a manual finding: a violation at moderate, with the note and no elements", () => {
    const [finding] = checklistFindings(checklist);
    expect(finding).toMatchObject({
      id: "manual/color-alone@everything.html",
      rule: { source: "manual", id: "color-alone", wcag: ["1.4.1"], helpUrl: "" },
      kind: "violation",
      impact: "moderate",
      elements: [],
      status: "new",
    });
    expect(finding?.plain).toMatch(/Red alone marks the sale\.$/);
  });

  it("is among the findings the reports and cards read, after the automated moderate ones, and counted", () => {
    const read = withChecklist(record, checklist);
    const ids = read.findings.map((finding) => finding.id);
    const at = ids.indexOf("manual/color-alone@everything.html");
    expect(at).toBeGreaterThan(-1);
    for (const finding of read.findings.slice(0, at))
      expect(["critical", "serious", "moderate"]).toContain(finding.impact);
    for (const finding of read.findings.slice(at + 1)) expect(finding.impact).toBe("minor");
    expect(read.summary.moderate).toBe(record.summary.moderate + 1);
    expect(answersOf(read)).toBe(checklist);
    // The answers ride on a symbol: what is written as scan.json from the copy holds none of them.
    expect(JSON.stringify(read)).not.toContain("a11y-genie-checklist");
    expect(record.findings.some((finding) => finding.rule.source === "manual")).toBe(false);
  });

  it("is a Task card with no elements, its fingerprint last", () => {
    const card = cardsOf(withChecklist(record, checklist)).find((c) => c.id.startsWith("manual/"));
    expect(card?.type).toBe("Task");
    expect(card?.body).not.toContain("**Elements");
    expect(card?.body.split("\n").at(-1)).toBe("a11y-genie:manual/color-alone@everything.html");
  });

  it("shows in report.md with its note, and the checklist section lists every item", () => {
    const report = renderReport(withChecklist(record, checklist));
    expect(report).toContain("Moderate: Shown by color alone");
    expect(report).toContain("1 of these findings came from the checklist");
    expect(report).toContain(
      "- Is everything shown by more than color alone? **Fail**, 2026-11-28. Note: Red alone marks the sale.",
    );
    expect(report.match(/ Not asked yet\./g)).toHaveLength(9);
    expect(neverClaimViolations(report)).toEqual([]);
  });
});

describe("a11y-genie checklist, asking", () => {
  const all = (key: string) => CHECKLIST_ITEMS.flatMap(() => [key, ""]);

  it("refuses with no terminal and no --answers", async () => {
    const folder = scanFolder(readGoldenRecord("everything"));
    await expect(checklistCommand([folder], "hint", { ...person([]), present: false })).rejects.toThrow(
      /no terminal here/,
    );
  });

  it("saves each page when it is done, so stopping on the second keeps the first, and writes no report", async () => {
    const folder = scanFolder(twoPages());
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await checklistCommand([folder], "hint", person([...all("p"), "f"]));
    log.mockRestore();
    const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
    expect(saved.answers).toHaveLength(11);
    expect(new Set(saved.answers.map((a) => a.page))).toEqual(new Set(["everything.html"]));
    expect(existsSync(join(folder, "report.md"))).toBe(false);
  });

  it("asks again for a key it does not know, and for a Fail's note until there is one", async () => {
    const folder = scanFolder(readGoldenRecord("everything"));
    const asker = person(["x", "f", "", "The order jumps.", ...all("n").slice(2)]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await checklistCommand([folder], "hint", asker);
    log.mockRestore();
    expect(asker.said).toContain("  Type p, f, n or s, then Enter.");
    expect(asker.said).toContain("  A Fail needs a note: what you found, for whoever fixes it.");
    const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
    expect(saved.answers[0]).toMatchObject({ item: "focus-order", answer: "fail", note: "The order jumps." });
    expect(readFileSync(join(folder, "report.md"), "utf8")).toContain("## The checklist");
  });

  it("offers an earlier answer back, and Enter keeps it, its note and its day", async () => {
    const record = twoPages();
    const folder = scanFolder(record);
    const earlier: Checklist = {
      scan: record.startedAt,
      answers: [
        { page: "everything.html", item: "focus-order", answer: "fail", note: "Jumps.", date: "2026-11-01" },
      ],
    };
    writeFileSync(join(folder, "checklist.json"), checklistJson(earlier));
    const asker = person(["", ...all("s").slice(2), ...all("s")]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await checklistCommand([folder], "hint", asker);
    const lines = log.mock.calls.map((call) => String(call[0]));
    log.mockRestore();
    expect(asker.said.some((line) => line.includes("Earlier: Fail, on 2026-11-01. Note: Jumps."))).toBe(true);
    const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
    expect(saved.answers).toHaveLength(22);
    expect(saved.answers[0]).toEqual(earlier.answers[0]);
    expect(lines[0]).toBe("Checklist answers: 0 Pass, 1 Fail, 0 Not applicable, 21 Skip, 0 not asked yet.");
  });

  it("with --answers, replaces the answers of each page the file names, keeps every other page's, and says how many, as its last line", async () => {
    const record = twoPages();
    const answers = join(scanFolder(record), "answers.json");
    writeFileSync(
      answers,
      JSON.stringify(file([{ page: "everything.html", item: "motion", answer: "skip" }])),
    );
    const lastLine = async (folder: string): Promise<string> => {
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
      await checklistCommand([folder, "--answers", answers], "hint", { ...person([]), present: false });
      const lines = log.mock.calls.map((call) => String(call[0]));
      log.mockRestore();
      return lines.at(-1) ?? "";
    };

    // Two answers given earlier, one on the page the file names, which goes, and one on a page it does not, kept.
    const folder = scanFolder(record);
    const earlier: Checklist = {
      scan: record.startedAt,
      answers: [
        { page: "everything.html", item: "focus-order", answer: "pass", date: "2026-11-01" },
        { page: "two.html", item: "motion", answer: "fail", note: "It never stops.", date: "2026-11-01" },
      ],
    };
    writeFileSync(join(folder, "checklist.json"), checklistJson(earlier));
    expect(await lastLine(folder)).toBe(
      "The file's answers replaced 1 earlier answer on the 1 page it names, and kept 1 on 1 other page, in checklist.json.",
    );
    const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
    expect(saved.answers.map((a) => [a.page, a.item])).toEqual([
      ["everything.html", "motion"],
      ["two.html", "motion"],
    ]);

    // A saved file that does not read is replaced, and said so.
    const broken = scanFolder(record);
    writeFileSync(join(broken, "checklist.json"), "{");
    expect(await lastLine(broken)).toBe(
      "The file's answers replaced a checklist.json that could not be read.",
    );

    // Nothing saved before: nothing replaced, and no line about it.
    expect(await lastLine(scanFolder(record))).toMatch(/^Wrote checklist\.json/);
  });

  describe("with --answers, what the file does to the answers already saved", () => {
    const day = "2026-11-01";
    const said = (page: string, item: string, answer: "pass" | "skip" = "pass") => ({
      page,
      item,
      answer,
      date: day,
    });
    const given = (page: string, item: string) => ({
      page,
      item,
      answer: "not-applicable" as const,
      date: "2026-12-01",
    });

    it.each([
      {
        row: "some pages",
        earlier: [
          said("everything.html", "focus-order"),
          said("everything.html", "alt-text"),
          said("two.html", "captions"),
          said("two.html", "motion", "skip"),
        ] as Checklist["answers"],
        file: [given("everything.html", "motion")],
        answers: [
          given("everything.html", "motion"),
          said("two.html", "captions"),
          said("two.html", "motion", "skip"),
        ],
        line: "The file's answers replaced 2 earlier answers on the 1 page it names, and kept 2 on 1 other page, in checklist.json.",
      },
      {
        row: "every page",
        earlier: [
          said("everything.html", "focus-order"),
          said("everything.html", "alt-text"),
          said("two.html", "captions"),
        ] as Checklist["answers"],
        file: [given("two.html", "focus-order"), given("everything.html", "motion")],
        answers: [given("everything.html", "motion"), given("two.html", "focus-order")],
        line: "The file's answers replaced 3 earlier answers on the 2 pages it names, in checklist.json.",
      },
      {
        row: "a page, for fewer items than before",
        earlier: [
          said("everything.html", "focus-order"),
          said("everything.html", "alt-text"),
          said("everything.html", "motion"),
          said("two.html", "captions"),
        ] as Checklist["answers"],
        file: [given("everything.html", "focus-order")],
        answers: [given("everything.html", "focus-order"), said("two.html", "captions")],
        line: "The file's answers replaced 3 earlier answers on the 1 page it names, and kept 1 on 1 other page, in checklist.json.",
      },
      {
        row: "a page with no earlier answers",
        earlier: [said("two.html", "captions"), said("two.html", "motion")] as Checklist["answers"],
        file: [given("everything.html", "focus-order")],
        answers: [
          given("everything.html", "focus-order"),
          said("two.html", "captions"),
          said("two.html", "motion"),
        ],
        line: "The file's answers kept 2 earlier answers on 1 other page, in checklist.json.",
      },
    ])("$row", async ({ earlier, file: answersInFile, answers, line }) => {
      const record = twoPages();
      const folder = scanFolder(record);
      writeFileSync(
        join(folder, "checklist.json"),
        checklistJson({ scan: record.startedAt, answers: earlier }),
      );
      const answersFile = join(folder, "answers.json");
      writeFileSync(answersFile, JSON.stringify(file(answersInFile)));
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
      await checklistCommand([folder, "--answers", answersFile], "hint", { ...person([]), present: false });
      const lines = log.mock.calls.map((call) => String(call[0]));
      log.mockRestore();
      const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
      expect(saved.scan).toBe(record.startedAt);
      expect(saved.answers).toEqual(answers);
      expect(lines.at(-1)).toBe(line);
      expect(existsSync(join(folder, "report.md"))).toBe(true);
    });

    it("no page: no answers at all, so nothing is written and the reports are not written again", async () => {
      const record = twoPages();
      const folder = scanFolder(record);
      const before = checklistJson({
        scan: record.startedAt,
        answers: [said("everything.html", "focus-order"), said("two.html", "captions")],
      });
      writeFileSync(join(folder, "checklist.json"), before);
      const answersFile = join(folder, "answers.json");
      writeFileSync(answersFile, JSON.stringify(file([])));
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
      await checklistCommand([folder, "--answers", answersFile], "hint", { ...person([]), present: false });
      const lines = log.mock.calls.map((call) => String(call[0]));
      log.mockRestore();
      expect(readFileSync(join(folder, "checklist.json"), "utf8")).toBe(before);
      expect(existsSync(join(folder, "report.md"))).toBe(false);
      expect(existsSync(join(folder, "report.html"))).toBe(false);
      expect(lines.at(-1)).toBe("No answers in the file; nothing changed.");
    });

    it("a checklist.json that does not read: the file's answers replace it, as nothing can be kept from it", async () => {
      const record = twoPages();
      const folder = scanFolder(record);
      writeFileSync(join(folder, "checklist.json"), "{");
      const answersFile = join(folder, "answers.json");
      writeFileSync(answersFile, JSON.stringify(file([given("two.html", "motion")])));
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
      await checklistCommand([folder, "--answers", answersFile], "hint", { ...person([]), present: false });
      const lines = log.mock.calls.map((call) => String(call[0]));
      log.mockRestore();
      const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as Checklist;
      expect(saved.answers).toEqual([given("two.html", "motion")]);
      expect(lines.at(-1)).toBe("The file's answers replaced a checklist.json that could not be read.");
    });
  });

  it("writes nothing in a folder with a checklist.json it cannot read", async () => {
    const folder = scanFolder(readGoldenRecord("everything"));
    writeFileSync(join(folder, "checklist.json"), "{");
    await expect(checklistCommand([folder], "hint", person(["p"]))).rejects.toThrow(
      /checklist\.json is not JSON/,
    );
    expect(existsSync(join(folder, "report.md"))).toBe(false);
  });
});
