/**
 * The guided checklist's answers: `checklist.json`, beside a scan's `scan.json` in its folder. Each answer is one
 * item (src/checklist-items.ts) on one page of the scan: Pass, Fail, Not applicable or Skip, a note, and the day it
 * was given. `scan.json` is the record of what the scan found and is never written again; the answers live here, and
 * `report`, `cards` and `checklist` read them beside it.
 *
 * A Fail becomes a finding (`checklistFindings`): `rule.source` `manual`, `rule.id` the item's id, kind `violation`,
 * impact `moderate`, set by the checklist and not by the person, with the person's note in its words and no elements.
 * It is in the reports and the cards, and never in `scan.json`, so it never changes a scan's or a check's exit.
 *
 * The file is untrusted input, whoever wrote it, as `--answers` is: held to a size limit, parsed as JSON only, checked
 * against `schema/checklist-1.json` and then field by field, before anything is read from it. Everything in it is
 * pure data here: the terminal is src/checklist-command.ts, so a later caller can give answers some other way.
 */

import { readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHECKLIST_ITEMS, checklistItem } from "./checklist-items.js";
import { IMPACTS } from "./finding.js";
import { type Schema, validate } from "./json-schema.js";
import { wordingOf } from "./plain.js";
import { printableLine } from "./printable.js";
import { Refusal } from "./refusal.js";
import { findingTitle, type RecordFinding, type ScanRecord } from "./scan-record.js";

export const CHECKLIST_FILE = "checklist.json";
const KIND = "a11y-genie-checklist";
const VERSION = 1;

/** The largest answers file read. */
export const CHECKLIST_MAX_BYTES = 1024 * 1024;

/** The longest note kept, in characters. */
export const NOTE_MAX = 500;

/** The impact of a Fail's finding: the checklist sets it, the person does not. */
export const MANUAL_IMPACT = "moderate" as const;

export const ANSWERS = ["pass", "fail", "not-applicable", "skip"] as const;
export type Answer = (typeof ANSWERS)[number];

export interface ChecklistAnswer {
  /** The page's key, as the scan names it. */
  page: string;
  /** The item's id (src/checklist-items.ts). */
  item: string;
  answer: Answer;
  /** The person's note; a Fail always has one: what they found. */
  note?: string;
  /** The day it was given, `YYYY-MM-DD`, in UTC. */
  date: string;
}

export interface Checklist {
  /** When the scan the answers are about began: its `startedAt`. */
  scan: string;
  answers: ChecklistAnswer[];
}

/** The answers of a record, carried on it beside the record's own fields; JSON.stringify leaves it out. */
export const CHECKLIST_ANSWERS: unique symbol = Symbol("checklist answers");

/** A record with the checklist's answers on it: its findings include each Fail's (`withChecklist`). */
export type WithChecklist = ScanRecord & { [CHECKLIST_ANSWERS]?: Checklist };

/** The day `at` is in, `YYYY-MM-DD`, in UTC. */
export function today(at: Date = new Date()): string {
  return at.toISOString().slice(0, 10);
}

/** The pages the checklist asks about: those with a state that was scanned, in the scan's order. */
export function checklistPages(record: ScanRecord): ScanRecord["pages"] {
  return record.pages.filter((page) =>
    page.states.some((state) => !page.notScanned.some((missed) => missed.state === state)),
  );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A note as it may be kept: one line, no controls, at most NOTE_MAX characters. Undefined when it may not. */
export function noteProblem(note: string): string | undefined {
  if ([...note].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)) {
    return "a note is one line, with no control characters";
  }
  if ([...note].length > NOTE_MAX) return `a note is at most ${NOTE_MAX} characters`;
  return undefined;
}

/** `schema/checklist-1.json`, read from the package. */
export function checklistSchema(): Schema {
  return JSON.parse(readFileSync(new URL("../schema/checklist-1.json", import.meta.url), "utf8")) as Schema;
}

/**
 * The answers in `data`, checked against `record`: every page one of its checklist pages, every item one of the
 * checklist's, no page and item answered twice, a note on every Fail. `name` names the file in a refusal. An answer
 * with no `date` is given `date`. With `sameScan`, the file must be about this scan (`checklist.json` in its folder);
 * without it (`--answers`), a file written for another scan of the same pages is taken, and is now about this one.
 */
export function parseChecklist(
  data: unknown,
  record: ScanRecord,
  name: string,
  hint: string,
  options: { sameScan: boolean; date: string },
): Checklist {
  const problems = validate(checklistSchema(), data);
  if (problems.length > 0) {
    throw new Refusal(
      `${name} is not a checklist A11y Genie reads: ${printableLine(problems[0] ?? "").slice(0, 200)}`,
      hint,
    );
  }
  const file = data as { kind: string; version: number; scan?: string; answers: Record<string, unknown>[] };
  if (file.version !== VERSION) {
    throw new Refusal(
      `${name} is a checklist of version ${String(file.version).slice(0, 20)}, and this version of A11y Genie reads version ${VERSION}.`,
      hint,
    );
  }
  if (options.sameScan && file.scan !== record.startedAt) {
    throw new Refusal(`${name} holds the answers of another scan, not this one.`, hint);
  }
  const pages = new Set(checklistPages(record).map((page) => page.key));
  const seen = new Set<string>();
  const answers = file.answers.map((entry, i): ChecklistAnswer => {
    const page = entry.page as string;
    const item = entry.item as string;
    const answer = entry.answer as Answer;
    const note = entry.note as string | undefined;
    const date = (entry.date as string | undefined) ?? options.date;
    const where = `${name}, answer ${i + 1}`;
    if (!pages.has(page)) {
      throw new Refusal(
        `${where}: the scan has no page ${JSON.stringify(printableLine(page).slice(0, 120))} to answer for.`,
        `give a page key as report.md names it: ${[...pages].slice(0, 3).join(", ")}${pages.size > 3 ? ", …" : ""}`,
      );
    }
    if (checklistItem(item) === undefined) {
      throw new Refusal(
        `${where}: the checklist has no item ${JSON.stringify(printableLine(item).slice(0, 80))}.`,
        `give one of: ${CHECKLIST_ITEMS.map((known) => known.id).join(", ")}.`,
      );
    }
    const key = `${page}\u0000${item}`;
    if (seen.has(key)) throw new Refusal(`${where}: ${item} on ${page} is answered twice.`, hint);
    seen.add(key);
    const problem = note === undefined ? undefined : noteProblem(note);
    if (problem !== undefined) throw new Refusal(`${where}: ${problem}.`, hint);
    if (answer === "fail" && (note === undefined || note.trim() === "")) {
      throw new Refusal(`${where}: a Fail needs a note: what was found.`, hint);
    }
    if (!DATE.test(date)) throw new Refusal(`${where}: the date is not YYYY-MM-DD.`, hint);
    const trimmed = note?.trim();
    return {
      page,
      item,
      answer,
      ...(trimmed === undefined || trimmed === "" ? {} : { note: trimmed }),
      date,
    };
  });
  return { scan: record.startedAt, answers: inChecklistOrder(answers, record) };
}

/** The answers in the order the checklist asks them: by page in the scan's order, then by item. */
export function inChecklistOrder(answers: ChecklistAnswer[], record: ScanRecord): ChecklistAnswer[] {
  const pageOrder = record.pages.map((page) => page.key);
  const itemOrder = CHECKLIST_ITEMS.map((item) => item.id);
  return [...answers].sort(
    (a, b) =>
      pageOrder.indexOf(a.page) - pageOrder.indexOf(b.page) ||
      itemOrder.indexOf(a.item) - itemOrder.indexOf(b.item),
  );
}

/** Parses the bytes of an answers file as JSON, held to its size limit; a refusal names `name`. */
export function readChecklistJson(path: string, name: string, hint: string): unknown | undefined {
  let size: number;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) throw new Refusal(`${name} is not a file.`, hint);
    size = stat.size;
  } catch (error) {
    if (error instanceof Refusal) throw error;
    const code = (error as NodeJS.ErrnoException).code ?? "error";
    if (code === "ENOENT") return undefined;
    throw new Refusal(`${name} cannot be read: ${code}`, hint);
  }
  if (size > CHECKLIST_MAX_BYTES) {
    throw new Refusal(`${name} is over the ${CHECKLIST_MAX_BYTES} byte limit on a checklist.`, hint);
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path)));
  } catch {
    throw new Refusal(`${name} is not JSON.`, hint);
  }
}

const FOLDER_HINT = `move ${CHECKLIST_FILE} aside to answer again, or run the version that wrote it.`;

/** The answers of the scan in `folder`, or undefined when it has none. A file that does not read is a refusal. */
export function readChecklist(folder: string, record: ScanRecord): Checklist | undefined {
  const data = readChecklistJson(join(folder, CHECKLIST_FILE), CHECKLIST_FILE, FOLDER_HINT);
  if (data === undefined) return undefined;
  return parseChecklist(data, record, CHECKLIST_FILE, FOLDER_HINT, { sameScan: true, date: today() });
}

/** `checklist.json` as it is written: two-space JSON and a newline. */
export function checklistJson(checklist: Checklist): string {
  return `${JSON.stringify({ kind: KIND, version: VERSION, scan: checklist.scan, answers: checklist.answers }, null, 2)}\n`;
}

/** Writes the answers into `folder`: a new file beside it, renamed over the old one in one step. */
export function writeChecklist(folder: string, checklist: Checklist): void {
  const path = join(folder, CHECKLIST_FILE);
  const next = `${path}.${process.pid}.next`;
  writeFileSync(next, checklistJson(checklist), "utf8");
  renameSync(next, path);
}

/** The finding of one Fail. */
function failFinding(answer: ChecklistAnswer): RecordFinding {
  const item = checklistItem(answer.item);
  if (item === undefined) throw new Error(`no checklist item ${answer.item}`);
  const rule = {
    source: "manual" as const,
    id: item.id,
    help: item.question,
    helpUrl: "",
    wcag: [...item.wcag],
  };
  const words = wordingOf(rule, "violation") ?? item.words;
  return {
    id: `manual/${item.id}@${answer.page}`,
    rule,
    kind: "violation",
    impact: MANUAL_IMPACT,
    page: answer.page,
    title: findingTitle(words.title, answer.page),
    plain: `${words.plain} What the person found, answering the checklist on ${answer.date}: ${answer.note ?? ""}`,
    fix: words.fix,
    elements: [],
    status: "new",
  };
}

/** The findings of the checklist's Fails, in the checklist's order. */
export function checklistFindings(checklist: Checklist): RecordFinding[] {
  return checklist.answers.filter((answer) => answer.answer === "fail").map(failFinding);
}

/**
 * The record as the reports and cards read it with the checklist's answers: a copy, with each Fail's finding among
 * its findings, after the automated ones of the same impact, and counted in its summary, and the answers on it under
 * CHECKLIST_ANSWERS. `scan.json` is never written from it.
 */
export function withChecklist(record: ScanRecord, checklist: Checklist | undefined): WithChecklist {
  if (checklist === undefined) return record;
  const manual = checklistFindings(checklist);
  const findings = [...record.findings];
  const after = findings.findIndex(
    (finding) =>
      IMPACTS.indexOf(finding.impact) > IMPACTS.indexOf(MANUAL_IMPACT) && finding.status !== "fixed",
  );
  findings.splice(after === -1 ? findings.length : after, 0, ...manual);
  const copy: WithChecklist = {
    ...record,
    findings,
    summary: { ...record.summary, [MANUAL_IMPACT]: record.summary[MANUAL_IMPACT] + manual.length },
  };
  copy[CHECKLIST_ANSWERS] = checklist;
  return copy;
}

/** The answers a record carries, if any. */
export function answersOf(record: ScanRecord): Checklist | undefined {
  return (record as WithChecklist)[CHECKLIST_ANSWERS];
}

/** How many of a record's findings came from the checklist. */
export function manualCount(record: ScanRecord): number {
  return record.findings.filter((finding) => finding.rule.source === "manual").length;
}

/** One row of the reports' checklist section: the item's question, and its answer on the page, if it has one. */
export interface ChecklistRow {
  question: string;
  answer?: ChecklistAnswer;
}

/** The reports' checklist section, page by page in the scan's order, every item in the checklist's order. */
export function checklistRows(
  record: ScanRecord,
  checklist: Checklist,
): { page: string; rows: ChecklistRow[] }[] {
  return checklistPages(record).map((page) => ({
    page: page.key,
    rows: CHECKLIST_ITEMS.map((item) => {
      const answer = checklist.answers.find((a) => a.page === page.key && a.item === item.id);
      return answer === undefined ? { question: item.question } : { question: item.question, answer };
    }),
  }));
}

export const ANSWER_LABEL: Record<Answer, string> = {
  pass: "Pass",
  fail: "Fail",
  "not-applicable": "Not applicable",
  skip: "Skip",
};

/**
 * The words the reports use about the checklist, the same in both. A sentence with a command or a file in it is a list
 * of pieces: every second piece is code, shown as code by each report.
 */
export const CHECKLIST_WORDS = {
  heading: "The checklist",
  intro: [
    "A person's answers to the questions automated rules cannot answer, given with ",
    "a11y-genie checklist",
    " and kept in ",
    "checklist.json",
    " beside this report. Each Fail is also a finding above, at moderate, an impact the checklist sets. The notes are the person's own words, quoted as data.",
  ],
  notAsked: "Not asked yet.",
  summary: (n: number): string =>
    `${n === 1 ? "1 of these findings" : `${n} of these findings`} came from the checklist, where a person answered Fail. A Fail never changes the exit.`,
  cannotSeeAsk: [
    "Automated rules find only some problems. A person has to check what they cannot: ",
    "a11y-genie checklist",
    " asks these questions page by page, and keeps the answers beside this scan.",
  ],
  cannotSeeAnswered: [
    "Automated rules find only some problems. A person has to check what they cannot: the checklist above holds the answers given so far, and ",
    "a11y-genie checklist",
    " asks the rest.",
  ],
} as const;
