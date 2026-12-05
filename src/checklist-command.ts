/**
 * `a11y-genie checklist [<scan> | --site <origin>] [--answers <file>]`: the guided checklist. It asks, page by page,
 * the questions automated rules cannot answer (src/checklist-items.ts): Pass, Fail, Not applicable or Skip, and a
 * note, which a Fail always has. The answers go into `checklist.json` in the scan folder (src/checklist.ts), saved
 * after each page is finished, so an interrupted checklist keeps every page already answered and the next run offers
 * those answers back. When it finishes, it writes `report.md` and `report.html` again with the answers in them.
 *
 * With no terminal it takes the answers from `--answers <file>`, the same JSON it writes, and asks nothing. As at a
 * terminal, each page the file names takes the file's answers, all its earlier ones replaced, and every other page
 * keeps its own; the run's last line says how many were replaced and kept. A file with no answers changes nothing.
 * Without either it refuses. It needs no browser and no network. Exit 0, with Fails or without: a Fail is something
 * a person found, and it never changes a scan's exit. Exit 2: a refusal, and nothing is written.
 */

import { statSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { readScanFile, scanToRead } from "./baseline.js";
import { CHECKLIST_ITEMS, type ChecklistItem } from "./checklist-items.js";
import {
  ANSWER_LABEL,
  type Answer,
  type Checklist,
  type ChecklistAnswer,
  CHECKLIST_FILE,
  checklistPages,
  inChecklistOrder,
  noteProblem,
  parseChecklist,
  readChecklist,
  readChecklistJson,
  today,
  withChecklist,
  writeChecklist,
} from "./checklist.js";
import { printable, printableLine } from "./printable.js";
import { Refusal } from "./refusal.js";
import { writeReports } from "./report-command.js";
import type { ScanRecord } from "./scan-record.js";
import { parseFlags } from "./scan-command.js";
import { defaultScansDir } from "./scans-folder.js";

export const CHECKLIST_FLAGS = {
  answers: { type: "string" },
  site: { type: "string" },
} as const;

/** The person answering: whether there is a terminal, and one question asked there. Tests pass their own. */
export interface Asker {
  present: boolean;
  /** The line typed, or null when the input ended (Ctrl-D). */
  ask(question: string): Promise<string | null>;
  /** Lines said to the person, between questions. */
  say(line: string): void;
  close(): void;
}

/** The terminal: questions and lines on stderr, so stdout keeps the run's own lines. */
function terminalAsker(): Asker {
  const present = process.stdin.isTTY === true && process.stderr.isTTY === true;
  let rl: ReturnType<typeof createInterface> | undefined;
  let ended = false;
  return {
    present,
    async ask(question) {
      if (ended) return null;
      if (rl === undefined) {
        rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
        // Ctrl-C at a question ends the run as Ctrl-C anywhere does (src/interrupt.ts): exit 130, pages kept.
        rl.on("SIGINT", () => process.kill(process.pid, "SIGINT"));
        rl.on("close", () => {
          ended = true;
        });
      }
      const closed = new Promise<null>((done) => rl?.once("close", () => done(null)));
      return Promise.race([rl.question(question), closed]).catch(() => null);
    },
    say(line) {
      process.stderr.write(`${printable(line)}\n`);
    },
    close() {
      rl?.close();
    },
  };
}

const KEYS: Record<string, Answer> = {
  p: "pass",
  pass: "pass",
  f: "fail",
  fail: "fail",
  n: "not-applicable",
  na: "not-applicable",
  "not applicable": "not-applicable",
  s: "skip",
  skip: "skip",
};

const ANSWERS_HINT =
  "give a file as checklist.json holds it: docs/JSON.md (*checklist.json*) shows its shape.";

/** "3 Pass, 1 Fail, 2 Not applicable, 1 Skip, 37 not asked yet". */
export function answerCounts(checklist: Checklist, record: ScanRecord): string {
  const counts = (["pass", "fail", "not-applicable", "skip"] as const).map(
    (answer) => `${checklist.answers.filter((a) => a.answer === answer).length} ${ANSWER_LABEL[answer]}`,
  );
  const asked = checklistPages(record).length * CHECKLIST_ITEMS.length;
  return `${counts.join(", ")}, ${asked - checklist.answers.length} not asked yet`;
}

/** One item's answer from the person, or null when the input ended. */
async function askItem(
  asker: Asker,
  item: ChecklistItem,
  index: number,
  earlier: ChecklistAnswer | undefined,
): Promise<ChecklistAnswer | null | "keep"> {
  asker.say("");
  asker.say(`${index + 1} of ${CHECKLIST_ITEMS.length}. ${item.question} (WCAG ${item.wcag.join(", ")})`);
  if (earlier !== undefined) {
    const note = earlier.note === undefined ? "" : ` Note: ${printableLine(earlier.note)}`;
    asker.say(
      `  Earlier: ${ANSWER_LABEL[earlier.answer]}, on ${earlier.date}.${note} Press Enter to keep it.`,
    );
  }
  let answer: Answer | undefined;
  while (answer === undefined) {
    const typed = await asker.ask("  [p] Pass  [f] Fail  [n] Not applicable  [s] Skip: ");
    if (typed === null) return null;
    const key = typed.trim().toLowerCase();
    if (key === "" && earlier !== undefined) return "keep";
    answer = KEYS[key];
    if (answer === undefined) asker.say("  Type p, f, n or s, then Enter.");
  }
  for (;;) {
    const typed = await asker.ask(
      answer === "fail" ? "  What did you find? " : "  A note, or Enter for none: ",
    );
    if (typed === null) return null;
    const note = typed.trim();
    const problem = noteProblem(note);
    if (problem !== undefined) {
      asker.say(`  The note was not kept: ${problem}. Type it again.`);
      continue;
    }
    if (answer === "fail" && note === "") {
      asker.say("  A Fail needs a note: what you found, for whoever fixes it.");
      continue;
    }
    return { page: "", item: item.id, answer, ...(note === "" ? {} : { note }), date: today() };
  }
}

/** Asks every item of every page, saving after each page. Returns the answers, and whether it went to the end. */
async function askAll(
  asker: Asker,
  record: ScanRecord,
  folder: string,
  start: Checklist,
): Promise<{ checklist: Checklist; finished: boolean; pagesDone: number }> {
  const pages = checklistPages(record);
  let checklist = start;
  asker.say(
    `The checklist: ${CHECKLIST_ITEMS.length} questions for each of ${pages.length === 1 ? "1 page" : `${pages.length} pages`}, ` +
      "which automated rules cannot answer. Look at the page in a browser as you answer. " +
      `Each page's answers are saved in ${CHECKLIST_FILE} when the page is done.`,
  );
  let pagesDone = 0;
  for (const [p, page] of pages.entries()) {
    asker.say("");
    asker.say(`Page ${p + 1} of ${pages.length}: ${page.key} (${page.url})`);
    const answers: ChecklistAnswer[] = [];
    for (const [i, item] of CHECKLIST_ITEMS.entries()) {
      const earlier = checklist.answers.find((a) => a.page === page.key && a.item === item.id);
      const got = await askItem(asker, item, i, earlier);
      if (got === null) return { checklist, finished: false, pagesDone };
      answers.push(got === "keep" ? (earlier as ChecklistAnswer) : { ...got, page: page.key });
    }
    checklist = {
      scan: record.startedAt,
      answers: inChecklistOrder(
        [...checklist.answers.filter((a) => a.page !== page.key), ...answers],
        record,
      ),
    };
    writeChecklist(folder, checklist);
    pagesDone += 1;
  }
  return { checklist, finished: true, pagesDone };
}

export async function checklistCommand(
  args: string[],
  helpHint: string,
  asker: Asker = terminalAsker(),
): Promise<void> {
  const { values, positionals } = parseFlags(args, CHECKLIST_FLAGS, helpHint);
  if (positionals.length > 1) {
    throw new Refusal(
      `checklist takes one scan folder, and got more: ${JSON.stringify(printableLine(positionals[1] ?? "").slice(0, 80))}`,
      helpHint,
    );
  }
  const answersFile = values.answers as string | undefined;
  if (answersFile === undefined && !asker.present) {
    throw new Refusal(
      "checklist asks a person its questions, and there is no terminal here.",
      "run it in a terminal, or give the answers in a file with --answers <file>, the same JSON checklist.json holds.",
    );
  }
  const path = scanToRead(positionals[0], values.site as string | undefined, defaultScansDir(), "checklist");
  const record = readScanFile(path, "the scan");
  const folder = statSync(path).isDirectory() ? path : dirname(path);
  if (checklistPages(record).length === 0) {
    throw new Refusal(
      "the scan has no page that was scanned, so the checklist has nothing to ask about.",
      "scan the site again, then run checklist on that scan.",
    );
  }

  let checklist: Checklist;
  /** With --answers: what the file did to the answers already saved, or "unreadable" for a file that did not read. */
  let merged: Merged | "unreadable" | undefined;
  if (answersFile !== undefined) {
    const data = readChecklistJson(answersFile, "--answers", ANSWERS_HINT);
    if (data === undefined) {
      throw new Refusal(
        `--answers cannot be read: ${printableLine(answersFile).slice(0, 200)} (ENOENT)`,
        ANSWERS_HINT,
      );
    }
    const given = parseChecklist(data, record, "--answers", ANSWERS_HINT, { sameScan: false, date: today() });
    // A file with no answers changes nothing: checklist.json is not touched, and the reports are not written again.
    if (given.answers.length === 0) {
      console.log("No answers in the file; nothing changed.");
      return;
    }
    // As at a terminal (#261): each page the file names takes the file's answers, all its earlier ones replaced, and
    // every other page keeps its own. A saved file that does not read is replaced whole: nothing can be kept from it.
    let earlier: Checklist | undefined;
    try {
      earlier = readChecklist(folder, record);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      merged = "unreadable";
    }
    if (merged === "unreadable") {
      checklist = given;
    } else {
      const named = new Set(given.answers.map((a) => a.page));
      const before = earlier?.answers ?? [];
      const kept = before.filter((a) => !named.has(a.page));
      checklist = { scan: given.scan, answers: inChecklistOrder([...kept, ...given.answers], record) };
      merged = {
        replaced: before.length - kept.length,
        named: named.size,
        kept: kept.length,
        keptPages: new Set(kept.map((a) => a.page)).size,
      };
    }
    writeChecklist(folder, checklist);
  } else {
    const start = readChecklist(folder, record) ?? { scan: record.startedAt, answers: [] };
    try {
      const run = await askAll(asker, record, folder, start);
      checklist = run.checklist;
      if (!run.finished) {
        asker.say("");
        console.log(
          printable(
            `Stopped before the end. ${run.pagesDone === 0 ? "No page was finished this time, so nothing new was saved" : `${run.pagesDone === 1 ? "1 finished page's answers are" : `${run.pagesDone} finished pages' answers are`} saved in ${CHECKLIST_FILE}`}; ` +
              "run checklist again to go on. The reports are written again when the checklist is finished.",
          ),
        );
        return;
      }
    } finally {
      asker.close();
    }
  }

  const written = writeReports(folder, withChecklist(record, checklist));
  console.log(printable(`Checklist answers: ${answerCounts(checklist, record)}.`));
  console.log(
    "Each Fail is a finding in the reports and a card for a11y-genie cards; it never changes a scan's exit.",
  );
  console.log(printable(`Wrote ${CHECKLIST_FILE}, ${written.join(" and ")} in ${folder}.`));
  if (merged === "unreadable") {
    console.log(`The file's answers replaced a ${CHECKLIST_FILE} that could not be read.`);
  } else if (merged !== undefined) {
    const line = mergedLine(merged);
    if (line !== undefined) console.log(printable(line));
  }
}

/** What an --answers file did to the answers already saved. */
interface Merged {
  /** Earlier answers on the pages the file names, all replaced. */
  replaced: number;
  /** Pages the file names. */
  named: number;
  /** Earlier answers on the pages the file does not name, all kept. */
  kept: number;
  /** Pages with at least one kept answer. */
  keptPages: number;
}

const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The run's last line after an --answers file, or undefined when there were no earlier answers. */
function mergedLine(merged: Merged): string | undefined {
  const replaced = `replaced ${counted(merged.replaced, "earlier answer", "earlier answers")} on the ${counted(merged.named, "page", "pages")} it names`;
  if (merged.replaced > 0 && merged.kept > 0) {
    return `The file's answers ${replaced}, and kept ${merged.kept} on ${counted(merged.keptPages, "other page", "other pages")}, in ${CHECKLIST_FILE}.`;
  }
  if (merged.replaced > 0) return `The file's answers ${replaced}, in ${CHECKLIST_FILE}.`;
  if (merged.kept > 0) {
    return `The file's answers kept ${counted(merged.kept, "earlier answer", "earlier answers")} on ${counted(merged.keptPages, "other page", "other pages")}, in ${CHECKLIST_FILE}.`;
  }
  return undefined;
}
