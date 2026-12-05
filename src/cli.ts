#!/usr/bin/env node
import { shouldShowBanner, withBanner } from "./banner.js";
import { cardsCommand } from "./cards-command.js";
import { checkCommand } from "./check-command.js";
import { checklistCommand } from "./checklist-command.js";
import { packageInfo } from "./package-info.js";
import { installInterruptHandler } from "./interrupt.js";
import { printableLine } from "./printable.js";
import { usePrivateTemp } from "./private-temp.js";
import { narrateCommand } from "./narrate-command.js";
import { ignoreCommand } from "./ignore-command.js";
import { promptCommand } from "./prompt-command.js";
import { reportCommand } from "./report-command.js";
import { Refusal, reportFailure } from "./refusal.js";
import { rulesCommand } from "./rules-command.js";
import { scanCommand } from "./scan-command.js";

const HELP = `A11y Genie: an accessibility scanner for agents and people.

It gives you a list of suggested improvements for your HTML:
automated checks find many problems with HTML,
but they are no substitute for a full accessibility audit.

Usage:
  a11y-genie --version
  a11y-genie --help
  a11y-genie rules [--tags <list>] [--json]
  a11y-genie prompt
  a11y-genie scan <url> [--states "<name>: <steps>"]... [--json] [--out <folder>] [--format md,json,html]
                  [--browser-channel chrome|msedge|chromium] [--no-download] [--no-shots] [--allow-private]
                  [--tags <list>] [--fail-on <impact>] [--same-origin] [--offline]
                  [--timeout <seconds>] [--max-tabs <n>] [--storage-state <file>] [--no-ignores]
                  [--commit <sha>]
  a11y-genie scan [<url>] --config <file> [the same flags, but not --states]
  a11y-genie narrate <url> --flow "<steps>" [--json] [--out <folder>] [--format md,json,html]
                  [--browser-channel chrome|msedge|chromium] [--no-download] [--allow-private]
                  [--fail-on <impact>] [--same-origin] [--offline] [--timeout <seconds>]
                  [--max-tabs <n>] [--storage-state <file>] [--commit <sha>]
  a11y-genie check --baseline <scan> [<url>] [scan's flags]
  a11y-genie cards [<scan> | --site <origin>] [--offline]
  a11y-genie cards [<scan> | --site <origin>] --toolkit [--yes] [--refile]
                  [--toolkit-prefix <p>] [--toolkit-space <s>]
  a11y-genie report [<scan> | --site <origin>] [--format md,html]
  a11y-genie ignore <finding-id> (--reason <text> | --remove) [<scan> | --site <origin>]
  a11y-genie checklist [<scan> | --site <origin>] [--answers <file>]

Flags:
  --states           a state of the page beside the default one, as "<name>: <steps>" (steps are
                     separated by ";"): --states "menu-open: click button 'Menu'; wait menu"
                     Repeat the flag for more states. Each state is scanned from a fresh load
  --config <file>    scan the pages and states a YAML file lists, and narrate its workflows
                     (docs/CONFIG.md); the address is optional when the file has a baseUrl, and one given
                     here takes its place
  --flow "<steps>"   narrate only: the keys to press, separated by ";" (docs/STEPS.md):
                     --flow "Tab; Tab; Enter". A step may also be "Tab to button 'Save'" or "click ..."
  --timeout          seconds one page in one state may take, from its first request to the end of
                     its scan; default 60. Past it, that state reads "not scanned"
  --max-tabs <n>     the most Tab presses in the keyboard walk of each state, and in a "Tab to" step;
                     default 200, up to 1000. A walk that reaches it is recorded as cut
  --storage-state    a Playwright storage state file, for signed-in pages. It is read and never
                     copied into the scan
  --no-ignores       scan and check: read no ignores; every finding counts, as with no ignored.json
  --json             print scan.json on stdout; everything else goes to stderr
  --out <folder>     where the scan folder goes; default is the per-user scans folder
  --format           which files to write, comma-separated: md (report.md), json (scan.json alone)
                     and html (report.html, one file that opens from disk); default md,json,html. For
                     report: md and html only, default both
                     scan.json is always written
  --browser-channel  which browser to launch: chrome (the default) or msedge, installed on this machine,
                     or chromium, Playwright's own, downloaded once if it is not there yet
  --no-download      never download Playwright's Chromium: with no Chrome, refuse instead (--offline does too)
  --no-shots         take no pictures of the elements. Without it, the reports show each finding's first
                     three elements as the scan saw them.
  --allow-private    let a public page reach loopback, link-local and private addresses, which
                     are blocked by default. A target that is itself one of them is never limited
  --tags <list>      run exactly these axe-core tags, comma-separated, such as wcag2a,wcag2aa,best-practice.
                     Without it, axe-core's default rule set runs. The landmark rules, and the page-level
                     no-landmarks finding, need best-practice: a list without it runs none of them
  --fail-on <impact> the lowest impact that makes the exit 1: critical, serious, moderate or minor (the
                     default, so any violation does). Findings below it are still listed, and the exit is 0.
                     Advice and needs review items never change the exit, and a page that could not be
                     scanned always exits 1
  --same-origin      abort every request to an origin other than the page's own, and say so in the report
                     (some of the page's content may then be missing)
  --offline          only a page on this machine (127.0.0.1, ::1, localhost) can be scanned; every request
                     off this machine is aborted and noted; no browser is downloaded. For cards: do not
                     look for ToolKit
  --commit <sha>     the commit the scan is of, recorded in scan.json; default GITHUB_SHA when it is set
  --baseline <scan>  check only: the scan.json to compare with, or the scan folder it is in
  --site <origin>    cards, report, ignore and checklist: read the latest scan of this site, such as
                     http://localhost:5173, instead of naming a scan folder
  --reason <text>    ignore only: why the finding is set aside, one line, at most 500 characters
  --remove           ignore only: take an ignore back
  --answers <file>   checklist only: take the answers from this file, the same JSON checklist.json holds,
                     and ask nothing (needed when there is no terminal). It replaces the answers of each
                     page it names, and keeps every other page's
  --toolkit          cards only: also file each card in ToolKit, through its own NewPrompt, worst first.
                     It asks once before filing, and files nothing already filed in that Space
  --yes              cards --toolkit: file without asking (needed when there is no terminal)
  --refile           cards --toolkit: file again the cards already filed in that Space
  --toolkit-prefix   cards --toolkit: ToolKit's command prefix; default tk
  --toolkit-space    cards --toolkit: the Space to file in; default the one ToolKit files in

With no Chrome, and no --browser-channel, A11y Genie says so and downloads Playwright's Chromium once.

Commands:
  scan       load each page, in each state, in a browser with a new, empty profile, run axe-core on
             it, and write scan.json, report.md and report.html. Exit 0: no finding at or above
             --fail-on. Exit 1: a finding at or above it, or a page or state could not be scanned (the scan
             says why). When the site was scanned before, the first line says what is new and what is fixed
             since then, or why the two cannot be compared; the exit reads only this scan.

  check      scan as scan does, with the same flags, and compare with --baseline by finding id and
             element: each finding is new, still open or fixed, and the first line counts them:
             "2 fixed, 0 new, 3 still open (worst: serious, color-contrast on settings)". Exit 0: no new
             violation at or above --fail-on (findings still open from the baseline do not fail it).
             Exit 1: a new one, or a page or state not scanned, whose findings read still open and
             unverified, never fixed. A baseline of another site, or of other pages, states or --tags,
             is refused (exit 2).

  narrate    load the page in a browser with a new, empty profile, press the keys of --flow one at a time,
             and after each say what a screen reader would: the focused element's name, then its role and
             state, read from the browser's accessibility tree. After Enter, Space or a click it also says
             where focus went, the name of a dialog that opened, and text added to a live region. The
             transcript is printed, and written to narration/flow.txt in the scan folder beside scan.json
             (a config's workflows each get narration/<name>.txt on scan --config). A step that leaves
             focus on a control with no name is genie/unnamed-step (serious, WCAG 4.1.2). Exit 0: none.
             Exit 1: one, or a flow that stopped early (the transcript says why). Exit 2: a refusal.

  cards      write one card per finding into the scan folder, worst first, as cards/<name>.md, a name
             made from the finding's id. A finding is one rule on one page, with every element it hit. Each
             card has a title, a type (Bug for a violation, Task for advice or a checklist Fail), the rule,
             the fix and the elements, quoted from the page, in a body of at most 3,500 characters that ends
             with the line a11y-genie:<finding-id>. <scan> is a scan folder, or its scan.json; without it,
             the latest scan of the site --site names, or of the only site in the scans folder. Then it
             looks for ToolKit, by asking PowerShell, and its last line says what it found. With --toolkit,
             it files each card in ToolKit too, and filed.json, beside the scan folders, remembers each one.
             It needs no browser and no network. Exit 0. Exit 2: a refusal, and nothing is written or
             filed. Exit 3: something unexpected, such as ToolKit failing; the cards filed before it stay
             recorded in filed.json. Exit 4: ToolKit refused a card after others were filed.

  report     write report.md and report.html again, in the scan folder, from its scan.json, with this
             version of A11y Genie: no browser, no network, nothing scanned. <scan> and --site are as for
             cards. scan.json is never written again. Exit 0. Exit 2: a refusal, and nothing is written.

  ignore     set one finding of a site aside, with a reason: a11y-genie ignore <finding-id> --reason <text>.
             From the next scan or check it never changes the exit and gets no card, and every report lists
             it under Ignored with its reason and its age. --remove takes it back. Meant for a person: it
             refuses with no terminal, which stops a plain CI step or a piped run, though a terminal does not
             prove a person is there. <scan> and --site are as for cards. Exit 0. Exit 2: a refusal, and
             nothing is written.

  checklist  ask, page by page, what automated rules cannot answer: 11 questions, each answered Pass,
             Fail, Not applicable or Skip, with a note, which a Fail needs. The answers are saved in
             checklist.json in the scan folder after each page, and an earlier answer is offered back.
             When it finishes it writes report.md and report.html again with the answers in them. Each Fail
             is a finding at moderate, in the reports and a card; scan.json is never written again, and a
             Fail never changes a scan's exit. With no terminal it needs --answers. <scan> and --site are as
             for cards. Exit 0. Exit 2: a refusal, and nothing is written.

  rules      list every rule A11y Genie runs: axe-core's, at the version it pins, and its own genie/ rules,
             with impact, WCAG criteria and tags. --tags <list> keeps the rules with one of those tags;
             --json prints them as one JSON document (docs/JSON.md). It needs no browser and no network.
             Exit 0.

  prompt     print the prompt file for a coding agent: how to run scan, fix, rescan on a project it can
             edit, and when to stop. It needs no browser and no network. Exit 0.

Exit codes: 0 no finding at or above --fail-on (for check, no new one), 1 one at or above it (for check,
a new one) or a page or state not scanned, 2 a refusal (one Error: line and one Hint: line, nothing
written), 3 something unexpected, 129 terminal closed, 130 Ctrl-C, 143 kill. Advice never changes the exit.
`;

const HELP_HINT = "run a11y-genie --help to see what exists so far.";

async function main(args: string[]): Promise<void> {
  // `--version` anywhere on the line wins, before any command reads its arguments (docs/EXIT-CODES.md).
  if (args.includes("--version")) {
    console.log(packageInfo().version);
    return;
  }
  // `--help` anywhere on the line prints the same help as `a11y-genie --help`, before any command reads its arguments.
  if (args.length === 0 || args.includes("--help")) {
    const show = shouldShowBanner({
      isTTY: process.stdout.isTTY,
      columns: process.stdout.columns,
      env: process.env,
      json: false,
    });
    process.stdout.write(withBanner(HELP, show));
    return;
  }
  // Only the commands that launch a browser need a temp folder of their own; it is made before they read anything.
  if (["scan", "check", "narrate"].includes(args[0] ?? "")) usePrivateTemp();
  if (args[0] === "scan") return scanCommand(args.slice(1), HELP_HINT);
  if (args[0] === "check") return checkCommand(args.slice(1), HELP_HINT);
  if (args[0] === "narrate") return narrateCommand(args.slice(1), HELP_HINT);
  if (args[0] === "cards") return cardsCommand(args.slice(1), HELP_HINT);
  if (args[0] === "report") return reportCommand(args.slice(1), HELP_HINT);
  if (args[0] === "ignore") return ignoreCommand(args.slice(1), HELP_HINT);
  if (args[0] === "checklist") return checklistCommand(args.slice(1), HELP_HINT);
  if (args[0] === "rules") return rulesCommand(args.slice(1), HELP_HINT);
  if (args[0] === "prompt") return promptCommand(args.slice(1), HELP_HINT);
  throw new Refusal(`unknown command or flag: ${printableLine(args[0] ?? "").slice(0, 80)}`, HELP_HINT);
}

try {
  // Inside the try, so that whatever they throw is one Error: line and one Hint: line, as every failure is.
  installInterruptHandler();
  await main(process.argv.slice(2));
} catch (error) {
  reportFailure(error);
}
