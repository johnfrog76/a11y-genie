# Exit codes and refusals

What `a11y-genie` exits with, and what it says when it refuses. The codes are in `src/exit-codes.ts`.

| Code | Meaning for `scan` |
| --- | --- |
| 0 | Scanned, and no violation at or above `--fail-on` (any violation, by default). |
| 1 | Scanned, and at least one violation at or above `--fail-on`; or a page or state of the run was **not scanned** (below), whatever `--fail-on` says. |
| 2 | A stated refusal: one `Error:` line and one `Hint:` line on stderr, nothing on stdout, nothing scanned or written. |
| 3 | Something unexpected: one `Error:` line and one `Hint:` line saying where to report it. The stack trace prints only when `A11Y_GENIE_DEBUG` is set. |
| 129 | The terminal was closed (`SIGHUP`). Like 130, after the browser is closed. |
| 130 | Ctrl-C. |
| 143 | A plain `kill` (`SIGTERM`). Like 130, after the browser is closed. |

With `--config`, or with `--states`, the run covers several pages or states, and the exit code reads all of them: 1 when any
violation was found in any state, or any page or state was *not scanned*; 0 only when every one was scanned and
none had a violation.

A scan with no findings says how much it checked. It never tells you a site has no problems, or that it meets a standard: automated checks find some problems, not all of them.

**`--fail-on <impact>`** (`critical`, `serious`, `moderate` or `minor`; default `minor`, so any violation fails the
run) sets the lowest impact that makes the exit 1. With `--fail-on serious`, a page whose only findings are
moderate exits 0: the findings are still in `scan.json` and `report.md`, and the command line says
`None is serious or worse, so the exit is 0 (--fail-on serious).` Four things never depend on it:

- A page that was **not scanned** always exits 1.
- *Advice* never changes the exit.
- *Needs review* items (what axe-core or an own check could not decide, so a person looks) never change the exit, with any
  `--fail-on`. They are counted in `summary.needsReview` and listed, and the command line says how many.
- *Ignored* findings (set aside by a person with `a11y-genie ignore`) never change the exit either; every report
  lists them, with the reason.

`scan.json` records the floor in `options.failOn`, and its `exit` is the code the run ends with.

**`check --baseline <scan>`** scans as `scan` does, compares with the baseline (docs/JSON.md, *Compared with an
earlier scan*), and exits on what is new:

| Code | Meaning for `check` |
| --- | --- |
| 0 | Every page and state was scanned, and no **new** violation at or above `--fail-on`. Findings still open from the baseline do not fail it, and neither do fixed ones. |
| 1 | A new violation at or above `--fail-on` (a finding the baseline did not have, or a new element on one it had); or a page or state **not scanned**, whatever `--fail-on` says. The baseline's findings on a page or state not scanned read still open and unverified, never fixed. A finding found only in a state the baseline asked for and did not scan reads unverified, not new, and does not make the exit 1. |
| 2, 3, 130 | As for `scan`. A baseline that cannot be compared is a refusal (below). |

Its first line counts the findings, such as `2 fixed, 0 new, 3 still open (worst: serious, color-contrast on
settings)`, and when it exits 0 with findings still open it says `None of them is new, so the exit is 0: the ones
still open were in the baseline.`, or, when one of them was found only in states the baseline did not scan,
`None of them is new, so the exit is 0: the ones still open were in the baseline, or were found only in states it
did not scan.` Its *Found* line counts only what this run found: a baseline finding on a page or state not scanned
this time is said apart, as `1 more still open, not checked this time.` Plain `scan` compares with the site's last scan only for its first line
(`4 new, 2 fixed since the last scan`, or `Not comparable with the last scan: different pages, states or tags.`):
its exit reads only the scan just run.

**`narrate <url> --flow "<steps>"`** exits as `scan` does, over the flow: 0 when every step ran and none left focus on a
control with no name (`genie/unnamed-step`, serious) at or above `--fail-on`; 1 when one did, or when the flow stopped
before its last step (a step that fails on the page, a page a network rule stopped, the time limit), whatever
`--fail-on` says, so a flow nobody heard to the end never exits 0. Its refusals (2) are below. The same holds for
the `workflows` of a `scan --config`: a flow not narrated to its end makes the scan exit 1.

`rules` exits 0 on success and 2 on a refusal; it scans nothing. So does `prompt`, which prints the prompt file
and takes no argument, and so does `ignore`, which sets a finding aside, and so does `report`, which writes the reports of a stored scan again, and so does `checklist`, which exits 0 with
Fails or without, and so does `cards`, which writes the cards of a stored scan: 0 when it wrote them, or when
the scan has no open finding and there is no card to write; 2 on a refusal, with no card written. A failure to write
after the first card was written is not a refusal: it is exit 3.

`cards --toolkit` files the cards in ToolKit too, and adds one exit:

- **Exit 4**, a refusal after something was already written: ToolKit refused a card after one or more were filed.
  The cards filed before it stay filed and on `filed.json`; the same command run again files the rest. Its two
  lines are a refusal's, `Error:` and `Hint:`.
- When ToolKit refuses the first card, nothing was filed, and the exit is 2, though the card files were written:
  for filing, "something was written" means "something was filed".
- When ToolKit fails (anything but a stated refusal: it exits 1, its shell times out or cannot start), the exit is 3,
  and the cards filed before it stay on `filed.json`.

`--version` wins anywhere on the line: `a11y-genie rules --version` and `a11y-genie scan <url> --version` print the
version and exit 0, before the command reads its other arguments. (It is not only a top-level flag, so a
person who adds it to any command line gets the answer, not a refusal.)

## Refusals the command can reach

Every refusal is exit 2 and leaves the scans folder and `--out` as they were. All but one come before anything is
written; the one that comes at the write, `cannot write the scan under <folder>` (below), leaves nothing either.
`check` takes every flag `scan` does, with the same refusals, and `--baseline`; its own refusals come before a
browser opens, too.

| Refused | `Error:` | `Hint:` |
| --- | --- | --- |
| An unknown command | `unknown command or flag: scna` | `run a11y-genie --help to see what exists so far.` |
| An unknown flag after `rules` (or `--tags` with an unknown or empty tag, as for `scan`) | the words of Node's argument parser, such as `Unknown option '--nope'. ...` | `run a11y-genie --help to see what exists so far.` (for `--tags`, the hints below) |
| An argument after `rules` | `rules takes no argument, and got: "extra"` | the same hint |
| An argument after `prompt` | `prompt takes no argument, and got: "extra"` | the same hint |
| An unknown flag after `scan` | the words of Node's argument parser, such as `Unknown option '--nope'. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- "--nope"` | the same hint |
| An extra argument | `scan takes one page, and got more: two` | the same hint |
| No address | `scan needs a page address to scan.` | `run: a11y-genie scan <url>` |
| `--config` with no address anywhere | `scan --config needs a base address: the file has no baseUrl, and none was given.` | `add baseUrl: http://localhost:5173 to the file, or run: a11y-genie scan <url> --config <file>` |
| `--states` with `--config` | `--states and --config cannot be used together.` | `put the states under their pages in the config file, or drop --config.` |
| A state name given twice in `--states` | `--states gives the state "dark" twice.` | `each --states names one state, and no two may share a name: rename one, or join their steps into one state.` |
| A `--states` value or config step that does not parse | `--states step 2 "clik", column 11: "clik" is not a step.` (a config step: `<file> line 6 "clik", column 1: ...`); every message is in `docs/STEPS.md` | what a step is, or how to fix this one |
| A CSS selector that starts with an engine prefix (`xpath=`, `text=`, `id=`) or holds `>>` | `--states step 1 "click css 'xpath=//a'", column 12: a selector cannot start with "xpath=", which Playwright reads as another kind of selector.` | `write one CSS selector, such as css '#menu', or name the element by role and name.` |
| A config that does not read or validate | `<file>, line 3: unknown key "title" in a page; the keys it takes are key, path, states.` (also a missing key, a wrong kind of value, a repeated key, a page key or state name given twice, a path that is not on the site, a YAML feature the file does not take); every one names the file and the line | `see docs/CONFIG.md for the config file: ...` |
| A `--config` that is missing, a folder, or over 1 MB | `--config cannot be read: <path> (ENOENT)` | `give the path to a YAML file you may read.` |
| A `--timeout` that is not a number of seconds above 0 and up to 3600 | `--timeout takes a number of seconds above 0 and up to 3600, not "soon".` (a number under half a millisecond, such as `0.0004`, adds `: that is under one millisecond.` after the quoted value) | `for example --timeout 30. The default is 60.` |
| A `--max-tabs` that is not a whole number from 1 to 1000 | `--max-tabs takes a whole number of Tab presses from 1 to 1000, not "lots".` | `for example --max-tabs 500. The default is 200.` |
| A `--storage-state` that is missing or is not a Playwright storage state | `--storage-state cannot be read: <path> (ENOENT)`, or `... is not a Playwright storage state: <path>` | `give the path to a Playwright storage state file.` |
| `narrate` with no `--flow` | `narrate needs --flow: the steps to drive.` | `run: a11y-genie narrate <url> --flow "Tab; Tab; Enter"` |
| `narrate` with no address | `narrate needs a page address to narrate.` | `run: a11y-genie narrate <url> --flow "<steps>"` |
| A `--flow` that does not parse, is empty, or sets media (`colorScheme`, `viewport`, `reducedMotion`) | `--flow step 2 "clik", column 6: "clik" is not a step.`; every message is in `docs/STEPS.md` | what a step is, or how to fix this one |
| A `--flow` of more than 200 steps, or a config workflow of more than 200 | `--flow has 201 steps, and narrate takes at most 200.` | `narrate one task at a time: split the flow in two.` (a config: `a11y-genie.yaml, line 12: the workflow "checkout" has 201 steps, and a flow may have at most 200.` with the hint `split it into workflows of their own.`; the line is where the workflow's `steps` start) |
| `--states`, `--config` or `--tags` after `narrate` | the words of Node's argument parser, such as `Unknown option '--states'. ...` | the same hint |
| `check --baseline` given a `narrate` record | `--baseline is a narration, which has no axe-core results to compare with.` | `give the scan.json of a scan: a11y-genie scan <url>, then a11y-genie check --baseline <scan> <url>` |
| A target that is not `http:` or `https:` | `only http: and https: addresses can be scanned, and this one is file:` (or `javascript:`, `data:`) | `give a full address that starts with http:// or https://. To scan a built site, serve it first, for example: npx serve dist` |
| An unknown `--fail-on` impact | `unknown --fail-on impact: "severe"` | `use one of: critical, serious, moderate, minor.` |
| An unknown `--tags` tag | `unknown --tags value: "nope"` | `use axe-core tags separated by commas, such as wcag2a, wcag2aa, wcag21aa or best-practice. The landmark rules need best-practice.` |
| An empty part of `--tags` (`--tags wcag2a,` or `--tags ""`) | `--tags needs one or more axe-core tags, separated by commas, and one is empty.` | `use axe-core tags separated by commas, such as wcag2a,wcag2aa,best-practice.` |
| `--offline` with a target that is not loopback (`127.0.0.0/8`, `::1`, `localhost`, `*.localhost`) | `--offline allows only a page on this machine, and http://example.com is not one.` | `serve the page on localhost, 127.0.0.1 or [::1], or run without --offline.` |
| A target that is not an address | `not a web address: "example"` | the same hint |
| A target that does not answer | `http://127.0.0.1:5173 did not answer: the connection was refused.`, `... the host name was not found.`, `... no answer within 30 seconds.` (or the page time limit, `--timeout`, when that is shorter: the number is always the limit that bound), or `... the browser reported ERR_<NAME>.` | `check the address, and that the server is running.` |
| No Chrome, with `--no-download` | `Chrome was not found on this machine, and --no-download stops A11y Genie from downloading Playwright's Chromium.` | `Install Chrome, or run with --browser-channel msedge if that one is installed, or download Playwright's Chromium yourself: npx playwright-core@1.65.1 install --no-shell chromium` |
| No Chrome, with `--offline` (and no `--no-download`) | `Chrome was not found on this machine, and --offline stops A11y Genie from downloading Playwright's Chromium.` | the same hint as `--no-download` |
| `--browser-channel chromium --offline`, with no Chromium in Playwright's cache | `Playwright's Chromium is not installed on this machine, and --offline stops A11y Genie from downloading it.` | the same hint as `--no-download` |
| `--browser-channel chromium --no-download`, with no Chromium in Playwright's cache | `Playwright's Chromium is not installed on this machine, and --no-download stops A11y Genie from downloading it.` | `download it yourself: npx playwright-core@1.65.1 install --no-shell chromium, or run with another --browser-channel.` |
| A named `--browser-channel chrome` that is not installed (never replaced) | `Chrome was not found on this machine.` | `Install Chrome, or run with --browser-channel chromium to use Playwright's Chromium (downloaded once), or msedge if that one is installed.` |
| A `--browser-channel msedge` that is not installed (never replaced) | `Microsoft Edge was not found on this machine.` | `Install Microsoft Edge, or run with --browser-channel chrome, or chromium to use Playwright's Chromium (downloaded once).` |
| The Chromium download did not finish | `the download of Playwright's Chromium did not finish: the installer exited with code <n>.` (or `... was stopped by <signal>`) | `check the network and run again, or download it yourself: npx playwright-core@1.65.1 install --no-shell chromium` |
| A temp folder that cannot be made (`TMPDIR` missing, read-only or full), for `scan`, `check` and `narrate` | `cannot make a temp folder in /nonexistent (ENOENT)` | `point TMPDIR at a folder that exists and that you may write to.` (`TEMP` on Windows) |
| An `--out` that is empty (`--out ""`) | `--out is empty.` | `give a folder, or leave --out off to use the per-user scans folder.` |
| An `--out` that is a file | `--out is not a folder: <path>` | `give a folder, or a new name inside a folder that exists.` |
| An `--out` whose parent is missing, or a file | `--out cannot be made, because the folder above it does not exist: <path>` (or `the path above it is not a folder`) | `make the folder above it first, or choose another --out.` |
| An `--out` with no permission | `--out cannot be written to: <path>` (or `... because the folder above it cannot be written to`) | `choose a folder you may write to.` |
| A `--commit`, or a `GITHUB_SHA` with no `--commit`, that is not a sha, tag or branch name | `--commit is not a commit: "a b".` (or `GITHUB_SHA is not a commit: ...`) | `give a commit sha, or a tag or branch name: letters, digits, '.', '_', '/' and '-', up to 100.` |
| `check` with no `--baseline` | `check needs --baseline: the scan to compare with.` | `scan first, then give its scan.json or its folder: a11y-genie check --baseline <scan> <url>` |
| `check` with no address and no `--config`, or more than one | `check needs a page address to scan.`, `check takes one page, and got more: two` | as for `scan` |
| A `--baseline` that is missing, unreadable, or a folder with no `scan.json` | `--baseline cannot be read: <path> (ENOENT)` | `give a scan.json that a11y-genie scan wrote, or the scan folder it is in, such as <scans>/http_localhost-5173/2026-11-19T20-14-03Z.` |
| A `--baseline` that is not a file (a device, a pipe) | `--baseline is not a file: <path>` | the same hint |
| A `--baseline` over 50 MB, the limit on `scan.json` | `--baseline is over the 52428800 byte limit on scan.json: <path>` | the same hint |
| A `--baseline` that is not JSON (or not UTF-8), or has no `schema` | `--baseline is not a scan.json: <path> is not JSON.` (or `... has no schema version.`) | the same hint |
| A `--baseline` of another `schema` major | `--baseline is a scan.json of schema 2, and this version of A11y Genie reads schema 1 (1.x).` | `scan again with this version, or run the version that wrote it.` |
| A `--baseline` the schema does not hold, or that lists a finding id twice | `--baseline is not a scan.json A11y Genie wrote: <path> does not match schema/scan-1.json at .findings[0].impact.` (and `, and 2 more` when there are more); `... lists the finding <id> twice.` It names where, never the value the file held | the same hint |
| An argument after `cards`'s first | `cards takes one scan folder, and got more: "b"` | `run a11y-genie --help to see what exists so far.` |
| An unknown flag after `cards` | the words of Node's argument parser, such as `Unknown option '--nope'. ...` | the same hint |
| `--yes`, `--refile`, `--toolkit-prefix` or `--toolkit-space` without `--toolkit` | `--yes goes with --toolkit, which was not given.` | `add --toolkit to file the cards in ToolKit.` |
| `--toolkit` with `--offline` | `--toolkit files the cards through ToolKit on this machine, and --offline starts no PowerShell.` | `drop one of the two.` |
| A `--toolkit-prefix` that is not letters and digits, or longer than 16 | `--toolkit-prefix is ToolKit's command prefix, letters and digits only: "t k"` | `give the prefix ToolKit's commands start with, such as tk.` |
| A `--toolkit-space` that is not a Space's name | `--toolkit-space is the name of one of ToolKit's Spaces: "../x"` | `give a Space's name: letters, digits, '.', '_' or '-', at most 64.` |
| `--toolkit` with no ToolKit | `--toolkit needs ToolKit, and it was not found (no PowerShell on the PATH).` (or the probe's other reason) | `install ToolKit, or write the cards without --toolkit.` |
| `--toolkit` on Windows under an execution policy that refuses the hand-off | `--toolkit needs ToolKit, and PowerShell's execution policy (Restricted) would not run A11y Genie's hand-off.` | `A11y Genie does not change the policy; whether to is yours to decide.` |
| A `--toolkit-space` ToolKit does not declare, or a ToolKit that names no Space | `ToolKit does not confirm the Space 'nosuch': it declares widget, docs.` (or `ToolKit did not say which Space it files in.`) | `name a Space ToolKit declares with --toolkit-space.` (or `name one with --toolkit-space.`) |
| A `filed.json` that is over 5 MB, not JSON, not a ledger A11y Genie wrote, or of another version | `filed.json is not JSON.` (and the like) | `move filed.json aside to start a new one, or run the version that wrote it.` |
| `--toolkit` with no terminal to ask on, and no `--yes` | `--toolkit asks before it files, and there is no terminal to ask on.` | `add --yes to file without asking.` |
| ToolKit refuses the first card (exit 2, the card files written) | `ToolKit refused the card "<title>": <ToolKit's sentence>` | `nothing was filed. The cards are written in <folder>/cards.` |
| ToolKit refuses a later card (exit 4) | `ToolKit refused the card "<title>" after 2 cards were filed: <ToolKit's sentence>` | `the filed cards are on <site>/filed.json; run the same command again to file the rest.` |
| `cards` with no `<scan>`, and no scan in the scans folder | `there is no scan in the scans folder for cards to read: <scans>` | `scan first: a11y-genie scan <url>. A scan written under --out is read by giving its folder: a11y-genie cards <scan>` |
| `cards` or `report` with no `<scan>` and no `--site`, and scans of more than one site in the scans folder | `the scans folder holds scans of 2 sites, so cards cannot tell which one to read.` | `name one with --site <origin>, or give the scan folder to read, such as a11y-genie cards "<scans>/http_127.0.0.1-4173/2026-11-19T20-14-03Z". The sites: http://127.0.0.1:4173, http://localhost:5173.` (three at most, then `, and 2 more`; each by the origin its latest scan is of) |
| `--site` with a `<scan>` as well | `cards takes a scan folder or --site, and got both.` | `give one: the scan folder to read, or --site <origin> for that site's latest scan.` |
| A `--site` that is not an `http:` or `https:` origin | `--site is a site's origin, such as http://localhost:5173, and got: "localhost:5173"` | `give the scheme, the host and the port the site was scanned at.` |
| A `--site` with no scan in the scans folder | `there is no scan of http://example.com in the scans folder for cards to read.` | `the sites with scans: http://localhost:5173.` (or, with none, `scan it first: a11y-genie scan http://example.com`) |
| `report --format json` | `report writes report.md and report.html, and scan.json is the record it reads them from: it is never written again.` | `use --format md, html, or md,html.` |
| `report` with an unknown `--format` | `unknown --format: pdf` | `use md or html, or both, separated by a comma.` |
| An argument after `report`'s first | `report takes one scan folder, and got more: "b"` | `run a11y-genie --help to see what exists so far.` |
| A `report` `<scan>` it cannot read | as for `cards` | as for `cards` |
| A scan folder `report` cannot write in | `cannot write the reports in <folder>: EACCES` | `give a scan folder you may write to.` |
| `ignore` with no finding id | `ignore needs the id of the finding to set aside.` | `give it as report.md shows it, such as: a11y-genie ignore "axe/color-contrast@home" --reason "<why>"` |
| `ignore` with no `--reason` (or only spaces), and no `--remove` | `ignore needs --reason: why this finding is set aside, for whoever reads the report.` | `give one in your own words, such as --reason "the vendor widget is replaced in March"` |
| `ignore` with both `--reason` and `--remove` | `ignore takes --reason to set a finding aside, or --remove to take it back, and got both.` | `give one of the two.` |
| A `--reason` over 500 characters, or on more than one line | `--reason is one line of at most 500 characters.` | `give a shorter reason, on one line.` |
| `ignore` with no terminal (an agent, a pipe, CI) | `ignore is a person's decision, and there is no terminal here.` | `run it yourself, in a terminal, or fix the finding instead.` |
| `ignore` of an id the scan did not find | `the scan has no finding axe/nothing@home: <folder>` | `give an id from its findings, such as axe/image-alt@home; report.md lists each one.` |
| `ignore` of a checklist Fail's id | `manual/color-alone@home is a checklist answer: run checklist again to change it.` | `a11y-genie checklist "<folder>" offers each earlier answer back.` |
| `ignore --remove` of an id not ignored | `axe/image-alt@home is not ignored on this site.` | `the ignored findings: …` (or `nothing is ignored on this site.`) |
| An `ignored.json` over 5 MB, not JSON, not a ledger A11y Genie wrote, or of another version (`ignore`, `scan` and `check`, before anything is scanned) | `ignored.json is not JSON.` (and the like) | `move ignored.json aside to start again, or run the version that wrote it.` |
| `checklist` with no terminal and no `--answers` (an agent, a pipe, CI) | `checklist asks a person its questions, and there is no terminal here.` | `run it in a terminal, or give the answers in a file with --answers <file>, the same JSON checklist.json holds.` |
| `checklist` on a scan with no page that was scanned | `the scan has no page that was scanned, so the checklist has nothing to ask about.` | `scan the site again, then run checklist on that scan.` |
| An `--answers` file that is missing, not a file, over 1 MB, not JSON, or not held by `schema/checklist-1.json` | `--answers cannot be read: <path> (ENOENT)`, `--answers is not JSON.`, `--answers is not a checklist A11y Genie reads: <problem>` (and the like) | `give a file as checklist.json holds it: docs/JSON.md (*checklist.json*) shows its shape.` |
| An `--answers` answer for a page the scan does not have | `--answers, answer 1: the scan has no page "other.html" to answer for.` | `give a page key as report.md names it: home, settings, …` |
| An `--answers` answer for an item the checklist does not have | `--answers, answer 1: the checklist has no item "color".` | `give one of: focus-order, focus-indicator, …` |
| An `--answers` answer given twice, a Fail with no note, a note of more than 500 characters or more than one line, or a date not `YYYY-MM-DD` | `--answers, answer 2: a Fail needs a note: what was found.` (and the like) | as for any `--answers` file |
| A `checklist.json` in the scan folder that does not read, or is another scan's (`checklist`, `report` and `cards`) | `checklist.json holds the answers of another scan, not this one.` (and the like, naming `checklist.json`) | `move checklist.json aside to answer again, or run the version that wrote it.` |
| A `cards` `<scan>` that is missing, unreadable, not JSON, over 50 MB, of another `schema` major, or not held by the schema | as for `--baseline`, naming `the scan`: `the scan cannot be read: <path> (ENOENT)`, `the scan is not a scan.json: <path> is not JSON.`, `the scan is not a scan.json A11y Genie wrote: ...` | as for `--baseline` |
| A scan folder `cards` cannot write in | `cannot write the cards in <folder>/cards: EACCES` | `give a scan folder you may write to.` |
| A `--baseline` of another site | `--baseline is a scan of http://127.0.0.1:9, and this check is of http://127.0.0.1:8.` | `comparing two sites' findings means nothing: give a baseline of the same site, or scan this one first for one.` |
| A `--baseline` of other pages, states or tags than the check | `--baseline is not comparable with this check: it scanned the pages home, and this check scans settings.` (or `it scanned the page home in the states default, and this check scans it in dark, default.`, or `it ran axe-core's default rule set, and this check runs the tags wcag2a.`) | `run check with the arguments the baseline was scanned with: the same pages, the same states and the same --tags.` |

Given both `--offline` and `--no-download`, the refusal names `--no-download`. `--offline` never downloads; a
Chromium already in Playwright's cache is used.

With no Chrome and no `--browser-channel`, the run does not refuse: it says so in one line on stderr and downloads
Playwright's Chromium once (docs/ARCHITECTURE.md). That line comes before the download, so a download that then
fails prints it, and then its `Error:` and `Hint:`: three lines on stderr. Every other refusal prints two.
The version in the hints is the installed playwright-core's.

`--out` may name a folder that exists, or a new folder whose parent exists. A scan folder that turns out not to be
writable when the write is tried (a race, or the default scans folder) is the same refusal, `cannot write the
scan under <folder>: <code>`. So is a write that fails part way, such as a full disk (`ENOSPC`): a scan is written
whole or not at all, in the scans folder and in `--out` alike. Its files go into an unfinished folder beside the
scan's place, which is renamed into place in one step once every file is written. On a failure the unfinished
folder is removed, and so are the site's folder and `--out` when this write made them; folders that were there
before are left as they were, earlier scans in them included.

## How a page that does not answer is decided

The browser gets 30 seconds (`NAVIGATION_TIMEOUT_MS` in `src/run-scan.ts`) for the first page to answer. Only the
first page's first load can refuse: a page of a config that does not answer after it, or a state that does not
answer, reads *not scanned* instead (below), with the same words after `it did not answer:`. A refused
connection, a host name that does not resolve, a timeout, and any other `net::ERR_*` error not listed below are all a
refusal. A page that answers with an error status, such as 404, is scanned: the server did answer.
Tests shorten the wait with `A11Y_GENIE_TEST_NAV_TIMEOUT_MS`, which can only make the wait shorter.

## Not scanned: a page that answered, and then could not be scanned

A page that answers and then breaks one of the hostile-page rules (`src/context.ts`, listed in
`docs/ARCHITECTURE.md` under *Hostile pages*) is not a refusal. The scan still writes `scan.json` and its reports,
the page's `notScanned` says why, the summary says so in place of any count of problems, and the exit is 1. A
page nobody saw never exits 0. The reasons, in the scan's own words:

| When | Reason |
| --- | --- |
| a redirect to `file:`, `chrome:`, `data:`, `about:` or another scheme the browser refuses (`net::ERR_UNSAFE_REDIRECT`) | `it redirected to an address that is not http: or https: (such as file:, chrome: or data:), and the browser stopped it` |
| a redirect to `javascript:`, or an empty answer (`net::ERR_ABORTED`) | `the browser stopped loading it (net::ERR_ABORTED), as it does for a redirect to javascript: or an empty answer` |
| an invalid redirect, or an unknown scheme (`ERR_INVALID_REDIRECT`, `ERR_UNKNOWN_URL_SCHEME`, `ERR_DISALLOWED_URL_SCHEME`) | `it redirected to an address that is not valid ...`, or `it went to an address that is not http: or https: ...` |
| more than 10 redirects | `it redirected more than 10 times, so the scan stopped following it` |
| the page answers with a file to download | `it answered with a file to download, and downloads are refused` |
| the page moves itself to a scheme that is not `http:` or `https:`, such as `about:blank` | `it went to an about: address, which is not http: or https:` |
| a page after the first, or a state, does not answer (connection refused, host not found, no answer in time) | `it did not answer: the connection was refused`, `... the host name was not found`, `... no answer within 30 seconds` (or `--timeout`, when that is shorter), or `... the browser reported ERR_<NAME>` |
| a step of a state fails | `step 2 (click button 'Menu') failed: <why>`; the reasons are in `docs/STEPS.md` |
| the steps of a state have not finished by its limit | `its steps did not finish within 60 seconds` |
| the page has not finished loading 60 seconds after the first request | `it did not finish loading within 60 seconds` |
| axe-core has not finished 60 seconds after the first request | `the scan did not finish within 60 seconds` |
| the page moves to another address while axe-core reads it | `it went to another address while it was being scanned` |
| the page's own frame went to an address a private-network rule stopped | `it went to a loopback, link-local or private address, which a public page may not reach, and the scan stopped it (--allow-private lets it through)` |
| with `--offline`, the page's own frame went (or was redirected) to an address that is not on this machine | `it went to an address that is not on this machine, and --offline stopped it` |
| with `--same-origin`, the page's own frame went (or was redirected) to another origin | `it went to another origin, and --same-origin stopped it` |
| `scan.json` would be over 50 MB even with one element per finding and no walk stops | `its results were larger than the 52428800 byte limit on scan.json, even cut down` |

The 60 seconds are the limit for one state, from its first request to the end of axe-core; `--timeout <seconds>`
sets it. On the command line the line reads `<address> was not scanned: <reason>.` for the default state, and
`<address> was not scanned in the state "menu-open": <reason>.` for another. The run goes on with every other page
and state, and the exit is 1.

## Ctrl-C

Ctrl-C closes the browser, which deletes its temporary profile folder, and exits 130. A plain `kill`
(`SIGTERM`) and a closed terminal (`SIGHUP`) do the same and exit 143 and 129. A second signal while the browser
is closing exits at once, and a browser that has not closed after five seconds is left to the system: the run exits
with the signal's code anyway, and its temporary folder goes with it. Ctrl-C prints no `Error:` line of its own: closing the browser
makes whatever the run was waiting on in it fail, and that failure is not reported (no "something unexpected",
no exit 3). During the download of Playwright's Chromium, Ctrl-C stops the installer and waits for it, at most
three seconds, then kills it, so it is never left writing into the temporary folder the run removes. On Windows `SIGTERM` is not delivered, and `SIGHUP` arrives when the console window is
closed.

Once the signal arrives, `scan`, `check` and `narrate` write nothing more and print nothing more: a page whose load
the closing browser cut short is not written down as *not scanned*. A scan's folder is written whole, in one unbroken
step, under a hidden `.unfinished-` name that becomes the scan's own name only once every file is in it, so a signal
never leaves part of one. The signal comes before that step, and the run leaves no scan folder; or after it, and the
whole scan folder stays where its `Wrote` line said.
