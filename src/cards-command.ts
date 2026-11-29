/**
 * `a11y-genie cards [<scan>]`: writes `cards/<name>.md` into the scan folder, one card per finding,
 * worst first (src/cards.ts). It needs no browser and no network.
 *
 * `<scan>` is a scan folder, or the `scan.json` in it; the cards go into the folder that holds the `scan.json`. With
 * none, it reads the latest scan of the site `--site` names, or of the only site in the scans folder, and refuses
 * when the folder holds more than one site (src/baseline.ts, `scanToRead`). The `scan.json` is a file this run did not write, so it is read as `check --baseline` reads one
 * (src/baseline.ts): held to its size limit, parsed as JSON only and checked against the schema before a field is
 * read. Exit 0 on success, 2 on a refusal, with nothing written.
 *
 * Once the cards are written, it looks for ToolKit (src/toolkit-probe.ts) and ends with one line saying what it
 * found. `--offline` skips the look. A scan with no open findings writes no card and does not look.
 *
 * With `--toolkit`, it files the cards in ToolKit too (src/toolkit-file.ts), worst first, each finding not already
 * on the ledger for that Space (src/filed-ledger.ts). Everything that can refuse is asked before a card file is
 * written: the flags, ToolKit, the Space, the ledger, and whether there is a terminal to ask on. It asks once,
 * unless `--yes`. ToolKit's first refusal stops the batch: exit 4 when cards were filed before it, else exit 2.
 */

import { mkdirSync, readSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { readScanFile, scanToRead } from "./baseline.js";
import { type Card, cardFile, cardsOf, CARDS_DIR } from "./cards.js";
import { readChecklist, withChecklist } from "./checklist.js";
import { filedEntry, type LedgerEntry, ledgerPath, readLedger, writeLedger } from "./filed-ledger.js";
import { printable, printableLine } from "./printable.js";
import { PartialStop, Refusal } from "./refusal.js";
import { parseFlags } from "./scan-command.js";
import { defaultScansDir } from "./scans-folder.js";
import { fileCard } from "./toolkit-file.js";
import { toolkitLine } from "./toolkit-line.js";
import { confirmsSpace, probeToolkit, type ToolkitState } from "./toolkit-probe.js";

/** Codes that mean the folder cannot be written here, so the run refuses instead of failing. */
const UNWRITABLE = ["EACCES", "EPERM", "ENOENT", "ENOTDIR", "EROFS", "ENOSPC", "EEXIST", "EISDIR"];

export const CARDS_FLAGS = {
  offline: { type: "boolean" },
  site: { type: "string" },
  toolkit: { type: "boolean" },
  yes: { type: "boolean" },
  refile: { type: "boolean" },
  "toolkit-prefix": { type: "string" },
  "toolkit-space": { type: "string" },
} as const;

const PREFIX = /^[A-Za-z0-9]{1,16}$/;
const SPACE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** How the run asks its one question. Tests pass their own; a run reads the terminal. */
export interface Asker {
  /** True when there is a person at a terminal to answer. */
  canAsk: boolean;
  /** Prints the question and reads one line of answer. */
  ask(question: string): string;
}

/** The terminal: the question on stderr, the answer from stdin, one line. */
const TERMINAL: Asker = {
  canAsk: process.stdin.isTTY === true && process.stderr.isTTY === true,
  ask(question) {
    process.stderr.write(question);
    const buffer = Buffer.alloc(1);
    let answer = "";
    for (;;) {
      let read: number;
      try {
        read = readSync(0, buffer, 0, 1, null);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EAGAIN") continue;
        throw error;
      }
      if (read === 0 || buffer[0] === 0x0a) break;
      answer += buffer.toString("utf8");
      if (answer.length > 100) break;
    }
    return answer.trim();
  },
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The plan for filing, made before anything is written. */
interface FilingPlan {
  found: Extract<ToolkitState, { state: "found" }>;
  space: string;
  ledger: string;
  entries: LedgerEntry[];
  toFile: Card[];
  skipped: { card: Card; entry: LedgerEntry }[];
}

export function cardsCommand(args: string[], helpHint: string, asker: Asker = TERMINAL): void {
  const { values, positionals } = parseFlags(args, CARDS_FLAGS, helpHint);
  if (positionals.length > 1) {
    throw new Refusal(
      `cards takes one scan folder, and got more: ${JSON.stringify(positionals[1]?.slice(0, 80))}`,
      helpHint,
    );
  }
  const toolkit = values.toolkit === true;
  const offline = values.offline === true;
  const prefix = values["toolkit-prefix"] as string | undefined;
  const spaceGiven = values["toolkit-space"] as string | undefined;
  for (const flag of ["yes", "refile", "toolkit-prefix", "toolkit-space"] as const) {
    if (!toolkit && values[flag] !== undefined) {
      throw new Refusal(
        `--${flag} goes with --toolkit, which was not given.`,
        "add --toolkit to file the cards in ToolKit.",
      );
    }
  }
  if (toolkit && offline) {
    throw new Refusal(
      "--toolkit files the cards through ToolKit on this machine, and --offline starts no PowerShell.",
      "drop one of the two.",
    );
  }
  if (prefix !== undefined && !PREFIX.test(prefix)) {
    throw new Refusal(
      `--toolkit-prefix is ToolKit's command prefix, letters and digits only: ${JSON.stringify(prefix.slice(0, 40))}`,
      "give the prefix ToolKit's commands start with, such as tk.",
    );
  }
  if (spaceGiven !== undefined && !SPACE.test(spaceGiven)) {
    throw new Refusal(
      `--toolkit-space is the name of one of ToolKit's Spaces: ${JSON.stringify(spaceGiven.slice(0, 80))}`,
      "give a Space's name: letters, digits, '.', '_' or '-', at most 64.",
    );
  }

  const given = positionals[0];
  const path = scanToRead(given, values.site as string | undefined, defaultScansDir(), "cards");
  const scanned = readScanFile(path, "the scan");
  const folder = statSync(path).isDirectory() ? path : dirname(path);
  // The checklist's Fails are cards too: each is a finding of the record as the reports read it (src/checklist.ts).
  const record = withChecklist(scanned, readChecklist(folder, scanned));
  const cards = cardsOf(record);
  if (cards.length === 0) {
    console.log(printable(`The scan has no open findings, so there is no card to write: ${folder}`));
    return;
  }

  const plan = toolkit
    ? planFiling(
        cards,
        folder,
        { prefix, space: spaceGiven, refile: values.refile === true },
        values.yes === true,
        asker,
      )
    : undefined;

  const dir = join(folder, CARDS_DIR);
  let written = 0;
  try {
    mkdirSync(dir, { recursive: true });
    for (const card of cards) {
      writeFileSync(join(dir, card.file), printable(cardFile(card)), "utf8");
      written++;
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    // A refusal writes nothing; once a card is written, a failure is unexpected (exit 3), never a refusal.
    if (written === 0 && UNWRITABLE.includes(code)) {
      throw new Refusal(`cannot write the cards in ${dir}: ${code}`, "give a scan folder you may write to.");
    }
    throw error;
  }

  console.log(
    printable(`Wrote ${cards.length} ${cards.length === 1 ? "card" : "cards"} in ${dir}, worst first:`),
  );
  for (const card of cards) console.log(printableLine(`${card.type}: ${card.title} (${card.file})`));

  if (plan === undefined) {
    // The probe's values are ToolKit's, not ours: printed as one line, with no escapes.
    console.log(printableLine(toolkitLine(probeToolkit({ env: process.env, offline }))));
    return;
  }
  fileCards(plan, folder, values.yes === true, asker);
}

/**
 * Everything that can refuse `--toolkit`, asked before any card file is written: ToolKit itself, the Space, the
 * ledger, and a terminal to ask on.
 */
function planFiling(
  cards: Card[],
  folder: string,
  options: { prefix: string | undefined; space: string | undefined; refile: boolean },
  yes: boolean,
  asker: Asker,
): FilingPlan {
  const state = probeToolkit({
    env: process.env,
    ...(options.prefix === undefined ? {} : { prefix: options.prefix }),
    ...(options.space === undefined ? {} : { space: options.space }),
  });
  if (state.state === "blocked") {
    throw new Refusal(
      `--toolkit needs ToolKit, and PowerShell's execution policy (${state.policy}) would not run A11y Genie's hand-off.`,
      "A11y Genie does not change the policy; whether to is yours to decide.",
    );
  }
  if (state.state !== "found") {
    const reason = state.state === "absent" ? state.reason : "it was not looked for";
    throw new Refusal(
      `--toolkit needs ToolKit, and it was not found (${reason}).`,
      "install ToolKit, or write the cards without --toolkit.",
    );
  }
  let space: string;
  if (options.space !== undefined) {
    if (!confirmsSpace(state, options.space)) {
      throw new Refusal(
        `ToolKit does not confirm the Space '${options.space}': ${
          state.spaces === null || state.spaces.length === 0
            ? "it declares no Spaces it would say."
            : `it declares ${state.spaces.join(", ")}.`
        }`,
        "name a Space ToolKit declares with --toolkit-space.",
      );
    }
    space = options.space;
  } else if (state.space === null) {
    throw new Refusal("ToolKit did not say which Space it files in.", "name one with --toolkit-space.");
  } else {
    space = state.space;
  }

  const ledger = ledgerPath(folder);
  const entries = readLedger(ledger);
  const toFile: Card[] = [];
  const skipped: { card: Card; entry: LedgerEntry }[] = [];
  for (const card of cards) {
    const entry = options.refile ? undefined : filedEntry(entries, card.id, space);
    if (entry === undefined) toFile.push(card);
    else skipped.push({ card, entry });
  }
  if (toFile.length > 0 && !yes && !asker.canAsk) {
    throw new Refusal(
      "--toolkit asks before it files, and there is no terminal to ask on.",
      "add --yes to file without asking.",
    );
  }
  return { found: state, space, ledger, entries, toFile, skipped };
}

/** Files the plan's cards, worst first, putting each on the ledger as it is filed. */
function fileCards(plan: FilingPlan, folder: string, yes: boolean, asker: Asker): void {
  const { found, space } = plan;
  const found_ = `ToolKit: found, ${found.prefix}NewPrompt in the Space '${space}'`;
  for (const { card, entry } of plan.skipped) {
    console.log(
      printableLine(
        `Already filed: ${card.title}, as ${entry.card} on ${entry.date}; --refile to file it again.`,
      ),
    );
  }
  const already =
    plan.skipped.length > 0 ? `; ${plural(plan.skipped.length, "card", "cards")} already filed` : "";
  if (plan.toFile.length === 0) {
    console.log(printableLine(`${found_}; nothing new to file${already}.`));
    return;
  }
  if (!yes) {
    // One line, with no escapes; the space after the question is put back after the line is cleaned.
    const answer = asker.ask(
      `${printableLine(`File ${plural(plan.toFile.length, "card", "cards")} in ToolKit, in the Space '${space}'? [y/N]`)} `,
    );
    if (!/^y(es)?$/i.test(answer)) {
      console.log(printableLine(`${found_}; nothing filed${already}.`));
      return;
    }
  }

  const entries = [...plan.entries];
  const filed: string[] = [];
  const scan = basename(folder);
  for (const card of plan.toFile) {
    const result = fileCard(
      found,
      { title: printableLine(card.title), type: card.type, body: printable(card.body) },
      {
        env: process.env,
        space,
      },
    );
    if (result.status === "filed") {
      filed.push(result.card);
      entries.push({
        id: card.id,
        card: result.card,
        space,
        scan,
        date: new Date().toISOString().slice(0, 10),
      });
      writeLedger(plan.ledger, entries);
      continue;
    }
    const title = printableLine(card.title).slice(0, 120);
    if (filed.length > 0) console.log(printableLine(`${found_}; filed ${filedList(filed)}${already}.`));
    if (result.status === "refused") {
      if (filed.length === 0) {
        throw new Refusal(
          `ToolKit refused the card "${title}": ${result.sentence}`,
          `nothing was filed. The cards are written in ${join(folder, CARDS_DIR)}.`,
        );
      }
      throw new PartialStop(
        `ToolKit refused the card "${title}" after ${plural(filed.length, "card was", "cards were")} filed: ${result.sentence}`,
        `the filed cards are on ${plan.ledger}; run the same command again to file the rest.`,
      );
    }
    throw new Error(`ToolKit could not file the card "${title}": ${result.sentence}`);
  }
  console.log(printableLine(`${found_}; filed ${filedList(filed)}${already}.`));
}

function filedList(cards: string[]): string {
  return `${plural(cards.length, "card", "cards")} (${cards.join(", ")})`;
}
