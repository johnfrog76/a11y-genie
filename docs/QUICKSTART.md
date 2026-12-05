# Quick start

This carries the README's *Quick start* further: a first scan, the reports, cards, setting a finding aside, CI,
the checklist and a config file. `a11y-genie --help` lists every command and flag, and [CLI.md](CLI.md) says what
each does.

## Install

A11y Genie is not on npm yet, so build it from a clone. You need Git and Node 24 or newer.

```sh
git clone https://github.com/johnfrog76/a11y-genie.git
cd a11y-genie
npm ci && npm run build && npm link
a11y-genie --version
```

It uses the Chrome already installed on your machine. With no Chrome, it says so and downloads Playwright's
Chromium once.

## A first scan

Start the site you want to scan, then give A11y Genie one of its pages:

```sh
a11y-genie scan http://localhost:5173/
```

It prints how many problems it found, by impact, then each one, worst first, and the last line names the folder it wrote: `scan.json`,
`report.md` and `report.html`. By default that folder is in your user's own scans folder, outside the project
(on macOS, under `~/Library/Application Support/a11y-genie/`); `--out <folder>` writes it there instead
([JSON.md](JSON.md), *Where a scan is written*). The folder's name can hold a space, so quote it when you paste
it into a command. The exit is 1 when it found a violation or could not scan the page, and 0 when it found none.
Advice and *needs review* items never change it ([EXIT-CODES.md](EXIT-CODES.md)). Finding none does not mean
there are none: the report says what a scan cannot see.

## Read the reports

- `report.html` is one file that opens from your disk. It has the findings, worst first, with a picture of each
  finding's first elements.
- `report.md` holds the same findings as Markdown, for a pull request or a chat. Its pictures are the PNG
  files in `shots/` beside it; `--no-shots` takes none.
- `scan.json` is the record for programs ([JSON.md](JSON.md)).

Each finding says what is wrong, who it hurts, and what to change. Every report ends with what a scan cannot see.
To write the reports again later, run `a11y-genie report`.

## Cards

To hand the findings to whoever fixes them, write one card per finding, as Markdown files in `cards/` in the scan
folder:

```sh
a11y-genie cards "<the folder it wrote>"
```

With no folder named, `cards` reads the latest scan, when your scans folder holds one site, and so does each
command below that takes a scan. A scan written with `--out` has to be named. If you use ToolKit, [TOOLKIT.md](TOOLKIT.md) says how to file them there.

## Set a finding aside

For a finding you have decided not to fix now, give its id and a reason. The id is `<rule>@<page>`: each
finding's *Finding id* in `report.md`, and under *Technical details* in `report.html`, the `id` in `scan.json`,
and the last line of its card.

```sh
a11y-genie ignore "axe/color-contrast@home" --reason "the vendor widget is replaced in March"
```

From the next `scan` or `check`, it never changes the exit and gets no card, and every report lists it under
*Ignored* with its reason. The ignore is kept for the site, beside its scans in the scans folder. `--remove` takes it back. `ignore` is meant for a person: it refuses with no terminal.

## Rescan, and use it in CI

Fix something, then rescan against the first scan. It says what is fixed, new and still open:

```sh
a11y-genie check --baseline "<the folder it wrote>" http://localhost:5173/
```

The exit is 0 when there is no new violation, so findings still open do not fail it. In CI, keep a `scan.json` from
your main branch, run this on each pull request, and let the exit decide. Add `--no-ignores` there, so no ignore set
aside in the scans folder changes the result. With `--fail-on serious`, minor and moderate findings are still
listed, and do not fail the run. To have an agent do the fixing, see [FIX-LOOP.md](FIX-LOOP.md).

## The checklist

Automated rules cannot judge alt text, zoom, or whether a task works with a screen reader. The checklist asks
those questions, page by page, at your terminal:

```sh
a11y-genie checklist
```

Each is answered Pass, Fail, Not applicable or Skip, and a Fail takes a note. A Fail becomes a finding in the
reports and a card. Answers are saved in the scan folder, and an earlier answer is offered back. With no terminal,
give them from a file:

```sh
a11y-genie checklist --answers answers.json
```

The file is the same JSON `checklist.json` holds ([JSON.md](JSON.md), *checklist.json*, has its shape and the
11 questions by id). It replaces the answers of each page it names, and keeps every other page's.

## A config file

To scan several pages, each in several states, list them in a file ([CONFIG.md](CONFIG.md)):

```sh
a11y-genie scan --config a11y-genie.yaml
```

A state is a page after some steps, such as a menu open. A config's `workflows` are narrated too: their
transcripts are in `narration/` in the scan folder. The steps are in [STEPS.md](STEPS.md), and what a scan
checks is in [CHECKS.md](CHECKS.md).
