# The command line

Every command and flag that `a11y-genie --help` lists today. `--help` is the short form of this page; where the
two ever differ, `--help` is right, and a test (`test/unit/cli-doc.test.ts`) fails when a command or flag is
missing here or named here without being real.

```sh
a11y-genie --help
a11y-genie --version
a11y-genie <command> [<url>] [flags]
```

`--version` prints the version and exits 0, wherever it is on the line. So does `--help`: with no arguments at all,
or anywhere on the line (`a11y-genie scan --help`), it prints the same help. There is no help of its own for a
command.

A flag takes its value after a space or an equals sign (`--timeout 30` or `--timeout=30`). A flag that is not in
the table below, or a flag a command does not take, is a refusal (exit 2): one `Error:` line, one `Hint:` line,
nothing scanned or written.

## The commands

| Command | What it does | Needs a browser |
| --- | --- | --- |
| [`scan`](#scan) | Loads each page, in each state, runs axe-core and A11y Genie's own checks, and writes a scan | yes |
| [`check`](#check) | Scans as `scan` does, then compares with an earlier scan: new, still open, fixed | yes |
| [`narrate`](#narrate) | Presses the keys of a flow and writes what a screen reader would say after each | yes |
| [`cards`](#cards) | Writes one card per finding of a stored scan, worst first | no |
| [`report`](#report) | Writes `report.md` and `report.html` again from a stored scan | no |
| [`ignore`](#ignore) | Sets one finding of a site aside, with a reason; a person's decision | no |
| [`checklist`](#checklist) | Asks a person, page by page, what automated rules cannot answer, and keeps the answers with the scan | no |
| [`rules`](#rules) | Lists every rule A11y Genie runs | no |
| [`prompt`](#prompt) | Prints the prompt file for a coding agent | no |

### `scan`

Loads each page in a browser with a new, empty profile, in each state it is asked for, runs axe-core and the
keyboard checks on it, and writes `scan.json`, `report.md` and `report.html` to a new folder (see *Where output goes*, below).

```sh
a11y-genie scan <url> [flags]
a11y-genie scan [<url>] --config <file> [flags, but not --states]
```

```sh
a11y-genie scan http://localhost:5173
a11y-genie scan http://localhost:5173 --states "menu-open: click button 'Menu'; wait menu" --fail-on serious
a11y-genie scan --config a11y-genie.yaml
```

It takes one address, which must start with `http://` or `https://`. To scan a built site, serve it first. With
`--config`, the address is optional when the file has a `baseUrl`; one given here takes its place. `--states` and
`--config` cannot be used together.

It prints how many problems it found, by impact, then each one, worst first: its impact, the report's short title,
the page and how many elements. It lists 10 at most, then says how many more, and which file of this run lists
every one: `report.md`, or `report.html` when `--format` leaves Markdown out, or `scan.json` when it leaves both
out. Advice and *needs review* items are counted on lines of their own, not listed. Under `--json` these lines go
to stderr.

```text
Found 3 problems on http://localhost:5173/, worst first: 2 critical, 1 serious, 0 moderate, 0 minor.
  critical  Button with no name, on home (1 element)
  critical  Image with no text alternative, on home (2 elements)
  serious   Text too faint to read, on home (3 elements)
```

Exit 0: no violation at or above `--fail-on`. Exit 1: a violation, or a page or state that could not be scanned.
Exit 2: a refusal. When the site was scanned before, the first line says what is new and what is fixed since
then, or why the two cannot be compared; the exit reads only this scan. See [EXIT-CODES.md](EXIT-CODES.md).

### `check`

Scans as `scan` does, with the same flags, then compares with an earlier scan, by finding and element: each
finding is *new*, *still open* or *fixed*. Its first line counts them, such as `2 fixed, 0 new, 3 still open
(worst: serious, color-contrast on settings)`. Then it lists the open findings as `scan` does; a new one's
line ends `, new`, and a fixed one is not listed.

```sh
a11y-genie check --baseline <scan> [<url>] [scan's flags]
```

```sh
a11y-genie scan http://localhost:5173
a11y-genie check --baseline "<the folder or the scan.json that was written>" http://localhost:5173
```

`--baseline` is required. Exit 0: no new violation at or above `--fail-on` (findings still open from the baseline
do not fail it). Exit 1: a new one, or a page or state that was not scanned; the baseline's findings there read
*still open* and *unverified*, never *fixed*. A baseline of another site, or of other pages, states or `--tags`,
is a refusal (exit 2), as is a baseline that is a narration. The comparison itself is in [JSON.md](JSON.md).

### `narrate`

Loads the page, presses the keys of `--flow` one at a time, and after each says what a screen reader would: the
focused element's name, then its role and state, read from the browser's accessibility tree. After Enter, Space
or a click it also says where focus went, the name of a dialog that opened, and text added to a live region.

```sh
a11y-genie narrate <url> --flow "<steps>" [flags]
```

```sh
a11y-genie narrate http://localhost:5173 --flow "Tab; Tab; Enter"
```

The transcript is printed, and written to `narration/flow.txt` in the scan folder beside `scan.json`. A step that
leaves focus on a control with no name is a finding, `genie/unnamed-step` (see [CHECKS.md](CHECKS.md)). `narrate`
runs no axe-core and no keyboard walk. It takes `scan`'s flags, except `--states`, `--config` and `--tags`, which
are about pages and rules, and it adds `--flow`. A flow is at most 200 steps.

Exit 0: no unnamed step. Exit 1: one, or a flow that stopped before its last step (the transcript says why).
Exit 2: a refusal. The step grammar is in [STEPS.md](STEPS.md).

### `cards`

Writes one card per finding of a stored scan into its folder, as `cards/<name>.md`, worst first. A finding is one
rule on one page, with every element it hit. Each card has a title (the reports' short title and the page), a type
(`Bug` for a violation, `Task` for advice or a checklist Fail), the rule, the fix and the elements, quoted from the page, and ends with the line
`a11y-genie:<finding-id>`.

```sh
a11y-genie cards [<scan> | --site <origin>] [--offline]
a11y-genie cards [<scan> | --site <origin>] --toolkit [--yes] [--refile] [--toolkit-prefix <p>] [--toolkit-space <s>]
```

```sh
a11y-genie cards "<the folder scan wrote>"
a11y-genie cards --site http://localhost:5173
a11y-genie cards
```

`<scan>` is a scan folder, or the `scan.json` in it. Without it, `cards` reads the latest scan of the site `--site`
names (an origin, such as `http://localhost:5173`), or of the only site in the scans folder, and refuses when the
folder holds scans of more than one site and `--site` names none of them. `<scan>` and `--site` together are a
refusal. It needs no browser and no network.

Once the cards are written, `cards` looks for ToolKit: it asks PowerShell (`pwsh`, else `powershell`) to run the
package's `toolkit/handoff.ps1 -Probe`, and its last line says what that found, such as
`ToolKit: found, tkNewPrompt in the Space 'widget'. Add --toolkit to file these cards there.` or `ToolKit: not found (no PowerShell on the PATH).`
`--offline` does not look, and the line says so. A scan with no open findings writes no card and does not look.

With `--toolkit`, `cards` also files each card in ToolKit, worst first, through ToolKit's own `NewPrompt`: one card
per finding, each value its own argument. It asks once (`File 4 cards in ToolKit, in the Space 'widget'? [y/N]`),
unless `--yes`; with no terminal to ask on and no `--yes`, it refuses. The Space is ToolKit's own, or the one
`--toolkit-space` names, which ToolKit must declare. `filed.json`, in the site's folder beside the scan folders,
records each card filed; a later run files nothing already on it for that Space, and says so, unless `--refile`.
Everything that can refuse is asked before a card file is written: the flags, ToolKit, the Space, `filed.json`
and the terminal.

Exit 0; 2 on a refusal, with nothing written or filed; 2 too when ToolKit refuses the first card, with nothing
filed and the card files written; 4 when ToolKit refuses a card after others were filed, which stay filed and on
`filed.json` ([EXIT-CODES.md](EXIT-CODES.md)). The card's shape and its file name are in
[ARCHITECTURE.md](ARCHITECTURE.md), *Cards*; filing is in *Filing in ToolKit*.

### `report`

Writes `report.md` and `report.html` again, into the scan folder, from its `scan.json`, with the version of
A11y Genie that runs it: nothing is scanned, and no browser or network is used. Use it after an upgrade, to see a
stored scan in this version's reports, or when a report was deleted.

```sh
a11y-genie report [<scan> | --site <origin>] [--format md,html]
```

```sh
a11y-genie report "<the folder scan wrote>"
a11y-genie report --site http://localhost:5173 --format html
```

`<scan>` and `--site` are as for `cards`. `--format` takes `md` and `html`, both by default; `json` is a refusal,
since `scan.json` is the record the reports are made from and is never written again. The reports it writes
replace those in the folder. Exit 0, or 2 on a refusal, with nothing written ([EXIT-CODES.md](EXIT-CODES.md)).

### `ignore`

Sets one finding of a site aside, with a reason, or takes an ignore back. From the next `scan` or `check`, an
ignored finding never changes the exit and gets no card, and every report lists it under *Ignored*, with its reason,
how long ago it was set, and every element the scan found, so a new element under the same rule is seen.

```sh
a11y-genie ignore <finding-id> --reason <text> [<scan> | --site <origin>]
a11y-genie ignore <finding-id> --remove [<scan> | --site <origin>]
```

```sh
a11y-genie ignore "axe/color-contrast@home" --reason "the vendor widget is replaced in March"
a11y-genie ignore "axe/color-contrast@home" --remove
```

The id is a finding's, as `report.md` and `scan.json` give it (`<source>/<rule>@<page key>`), and the scan must have
found it. `<scan>` and `--site` are as for `cards`. The ignore goes into `ignored.json`, in the site's folder beside
its scan folders, keyed by the id alone; it has no expiry. A stored `scan.json` is never written again, so an
ignore counts from the next scan or check.

**An ignore is meant to be a person's decision, and it is never silent.** With no terminal, `ignore` refuses, and
nothing overrides that, so a plain CI step or a piped run cannot use it. A terminal does not prove a person is
there, though: a process given a pseudo-terminal gets through. And an ignore is an entry in `ignored.json`, a file in the
scans folder: whoever can write that folder can add one, by the command or by hand. It is not a security boundary
([KNOWN-GAPS.md](KNOWN-GAPS.md), G9). What does hold: an ignored finding is never silent. Every report lists it
under *Ignored*, with its reason, its age and every element found now. The prompt file tells a coding agent never
to run `ignore`. In CI, keep the scans folder (or `--out`) where a pull request cannot write it, or, where
`ignored.json` is committed, review it like code. Or run `check` with `--no-ignores`, so the result depends only on
the code under test.

Exit 0, or 2 on a refusal, with nothing written ([EXIT-CODES.md](EXIT-CODES.md)).

### `checklist`

Asks a person, page by page, the 11 questions automated rules cannot answer: focus order, the focus indicator,
alternative text, headings and labels, color alone, 200% zoom, 320 px width, error messages, captions, motion, and
the page's main task with a real screen reader. Each is answered Pass, Fail, Not applicable or Skip, with a note; a
Fail needs one, saying what was found.

```sh
a11y-genie checklist [<scan> | --site <origin>]
a11y-genie checklist [<scan> | --site <origin>] --answers <file>
```

`<scan>` and `--site` are as for `cards`. The answers go into `checklist.json` in the scan folder, each with the day
it was given ([JSON.md](JSON.md), *checklist.json*). They are saved when each page is finished, so Ctrl-C keeps every
page already answered, and the next run offers each earlier answer back: Enter keeps it. When the checklist
finishes, it writes `report.md` and `report.html` again, with a *The checklist* section that lists every answer. A
stored `scan.json` is never written again.

**A Fail is a finding.** It is listed with the scan's findings at moderate, an impact the checklist sets, with
the person's note, and `cards` writes it as a Task card. It never changes a scan's or a check's exit: `scan` and
`check` never read `checklist.json`.

With no terminal, `checklist` takes the answers from `--answers <file>`, the same JSON `checklist.json` holds, and
asks nothing; without `--answers`, it refuses. In an `--answers` file, `scan` and each answer's `date` may be left
out: the answers are then about the scan named, and dated the day they are read. An answer for a page the scan does
not have, an item the checklist does not have, the same item twice, or a Fail with no note is refused, and nothing
is written. The file's answers replace all the earlier answers on each page it names; every other page keeps its own,
as at a terminal. The run's last line says how many were replaced and kept. A file with no answers changes nothing,
where it used to clear every answer: to start the checklist over, delete `checklist.json`.

What a file does to the answers already saved:

| The file has answers for | Pages it names | Pages it does not name |
| --- | --- | --- |
| some pages | each takes the file's answers, and its earlier ones go | keep their answers |
| every page | each takes the file's answers, and its earlier ones go | (none) |
| no page: no answers at all | (none) | keep their answers; nothing is written |
| a page, for fewer items than before | that page's other earlier answers go too | keep their answers |

Exit 0, with Fails or without, or 2 on a refusal, with nothing written ([EXIT-CODES.md](EXIT-CODES.md)).

### `rules`

Lists every rule A11y Genie runs: axe-core's, at the version it pins, and its own `genie/` rules, each with its
impact, its WCAG criteria and its tags.

```sh
a11y-genie rules [--tags <list>] [--json]
```

```sh
a11y-genie rules
a11y-genie rules --tags wcag2aa
a11y-genie rules --json
```

It needs no browser and no network, and takes no address. `--tags` keeps the rules that carry at least one of the
tags. `--json` prints one JSON document instead of the table ([JSON.md](JSON.md), *`rules --json`*). Exit 0, or 2
on a refusal. What the rules check is in [CHECKS.md](CHECKS.md).

### `prompt`

Prints the prompt file for a coding agent: how to run scan, fix, rescan on a project it can edit, and when to
stop.

```sh
a11y-genie prompt
```

It takes no flag and no argument, and needs no browser and no network. Exit 0, or 2 if given an argument.

## The flags

One row for each flag. The last column says which commands take it. A flag a command does not take is a refusal
there. `scan` takes every flag that lists `scan`; `check` takes those and `--baseline`.

| Flag | Takes | Default | What it does | Commands |
| --- | --- | --- | --- | --- |
| `--states` | `"<name>: <steps>"`, repeatable | none | A state of the page beside the default one. Steps are separated by `;` (see [STEPS.md](STEPS.md)). Each state is scanned from a fresh load. Cannot be used with `--config` | scan, check |
| `--config` | a file | none | Scan the pages and states a YAML file lists, and narrate its workflows ([CONFIG.md](CONFIG.md)) | scan, check |
| `--flow` | `"<steps>"` | none, required | The keys to press, separated by `;`, such as `"Tab; Tab; Enter"`. A step may also be `Tab to button 'Save'` or `click ...` ([STEPS.md](STEPS.md)) | narrate |
| `--baseline` | a `scan.json`, or the scan folder it is in | none, required | The earlier scan to compare with | check |
| `--timeout` | seconds, above 0 and up to 3600 | 60 | How long one page in one state may take, from its first request to the end of its scan. Past it, that state reads *not scanned* | scan, check, narrate |
| `--max-tabs` | a whole number, 1 to 1000 | 200 | The most Tab presses in the keyboard walk of each state, and in a `Tab to` step. A walk that reaches it is recorded as cut | scan, check, narrate |
| `--storage-state` | a file | none | A Playwright storage state file, for signed-in pages. It is read, never copied into the scan, and never printed | scan, check, narrate |
| `--no-ignores` | none | off: ignores are read | Read no ignores: every finding counts, as with no `ignored.json`, and the reports say ignores were not read | scan, check |
| `--json` | none | off | Print `scan.json` on stdout. Everything else goes to stderr | scan, check, narrate, rules |
| `--out` | a folder | the per-user scans folder | Where the scan folder goes | scan, check, narrate |
| `--format` | `md`, `json` or `html`, or several separated by commas; repeatable | `md,json,html` | Which reports to write beside `scan.json`, which is always written. For `report`: `md` and `html` only, both by default | scan, check, narrate, report |
| `--browser-channel` | `chrome`, `msedge` or `chromium` | `chrome` | Which browser to launch. `chrome` and `msedge` are the ones installed on this machine; `chromium` is Playwright's own, downloaded once if it is not there yet | scan, check, narrate |
| `--no-download` | none | off | Never download Playwright's Chromium: with no Chrome, refuse instead | scan, check, narrate |
| `--no-shots` | none | off | Take no element shots. Without it, the first three elements of each finding are pictured as the scan saw them, padded 8 px, in `shots/` in the scan folder; `report.html` shows them and `report.md` links them. None for the page itself, an element taller than 800 pixels, or one inside a frame. `shots: false` in the config file does the same; this flag wins over the file | scan, check |
| `--allow-private` | none | off | Let a public page reach loopback, link-local and private addresses, which are blocked by default. A target that is itself one of them is never limited | scan, check, narrate |
| `--tags` | a comma-separated list | none | Run exactly these axe-core tags, such as `wcag2a,wcag2aa,best-practice`. Without it, axe-core's default rule set runs. The landmark rules and `genie/no-landmarks` need `best-practice`. On `rules`, keep only the rules with one of these tags | scan, check, rules |
| `--fail-on` | `critical`, `serious`, `moderate` or `minor` | `minor` | The lowest impact that makes the exit 1. Findings below it are still listed, and the exit is 0. Advice and *needs review* items never change the exit, and a page that could not be scanned always exits 1 | scan, check, narrate |
| `--same-origin` | none | off | Abort every request to an origin other than the page's own, and say so in the report. Some of the page's content may then be missing. Not stopped: a WebSocket opened from a dedicated worker, a shared worker's requests, and WebRTC ([SECURITY.md](../SECURITY.md), *Known gaps*) | scan, check, narrate |
| `--offline` | none | off | Only a page on this machine (`127.0.0.1`, `::1`, `localhost`, `*.localhost`) can be scanned. Every request the page makes off this machine is aborted and noted. The browser is also launched so that what it starts on its own stays on the machine: every connection off it goes to a proxy on this machine that refuses it, WebRTC sends no UDP, and no name is looked up but `localhost` and `*.localhost` ([ARCHITECTURE.md](ARCHITECTURE.md), *--offline at the launch*). No browser is downloaded. For `cards`, ToolKit is not looked for | scan, check, narrate, cards |
| `--commit` | a sha, tag or branch name | `GITHUB_SHA` when it is set | The commit the scan is of, recorded in `scan.json`. Letters, digits, `.`, `_`, `/` and `-`, up to 100 | scan, check, narrate |
| `--site` | an origin, such as `http://localhost:5173` | the only site in the scans folder | Read the latest scan of this site instead of naming a scan folder | cards, report, ignore, checklist |
| `--reason` | one line, at most 500 characters | none, required to set a finding aside | Why the finding is set aside, for whoever reads the report | ignore |
| `--remove` | none | off | Take an ignore back | ignore |
| `--answers` | a file, the JSON `checklist.json` holds | none: asks at the terminal | Take the checklist's answers from this file, and ask nothing; needed with no terminal. It replaces the answers of each page it names, and keeps every other page's | checklist |
| `--toolkit` | none | off | Also file each card in ToolKit, through its own `NewPrompt`, worst first; it asks once, and files nothing already on `filed.json` for that Space | cards |
| `--yes` | none | off | With `--toolkit`: file without asking. Needed when there is no terminal | cards |
| `--refile` | none | off | With `--toolkit`: file again the cards already filed in that Space | cards |
| `--toolkit-prefix` | letters and digits, at most 16 | `tk` | With `--toolkit`: ToolKit's command prefix | cards |
| `--toolkit-space` | a Space's name | the Space ToolKit files in | With `--toolkit`: the Space to file in; ToolKit must declare it | cards |

Notes on the flags:

- **The browser.** With no Chrome, and no `--browser-channel`, A11y Genie says so and downloads Playwright's
  Chromium once. With `--browser-channel` named, it uses that browser or refuses. `--offline` and
  `--no-download` both stop the download.
- **`--tags`** takes the tags axe-core's own rules carry (`wcag2a`, `wcag2aa`, `wcag21aa`, `best-practice`,
  `cat.aria` and the rest); an unknown one is a refusal that gives examples. The tags go in as given: `wcag2a` alone
  does not also run `wcag2aa`. A11y Genie's own rules run under the tags they carry (`a11y-genie rules` shows
  them).
- **`--out`** is checked before anything is scanned. Without it, a scan goes under the per-user folder:
  `~/Library/Application Support/a11y-genie` on macOS, `$XDG_DATA_HOME/a11y-genie` or `~/.local/share/a11y-genie`
  on Linux, `%LOCALAPPDATA%\a11y-genie` on Windows.
- **`--storage-state`** is a JSON file with `cookies` and `origins` lists, as Playwright writes one. It is never
  copied into the scan folder.
- The private-network and origin rules (`--allow-private`, `--same-origin`, `--offline`) are two of the defences
  against a hostile page. [ARCHITECTURE.md](ARCHITECTURE.md) (*Hostile pages*) lists them all.

## Where output goes

- **Standard output** holds what a command is asked to print: the table of `rules`, the prompt file of `prompt`,
  the version, the help, and, under `--json`, the one `scan.json` document. Nothing else is on stdout under
  `--json`, so it can be piped.
- **Standard error** holds the refusals (`Error:` and `Hint:`) and, under `--json`, the lines a person reads.
- **The lines for a person** of `scan`, `check` and `narrate` go to stdout without `--json`: what is new or
  fixed, anything not scanned, how many problems, what the page tried and was stopped from doing, how many items
  need review, and the folder written.
- **The files** go in a new folder for each scan, outside the project that is scanned: `scan.json`; `report.md`
  and `report.html`, unless `--format` leaves them out; and `narration/` for a narrated flow. Nothing is written inside a scanned project. A
  scan folder appears whole or not at all: a write that fails part way, such as on a full disk, is a refusal and
  leaves nothing behind, in `--out` as in the scans folder.
  Their fields are in [JSON.md](JSON.md).
- A refusal prints nothing to stdout and writes nothing.

## The genie

At a terminal, A11y Genie draws its genie and his bottle once: above the help, and at the start of a `scan`,
`check` or `narrate`, on stderr, after the arguments are accepted. It is shown only when all of these hold:

- the stream it would go to is a terminal (stdout for `--help`, stderr for a run);
- `--json` is not given;
- the `CI` environment variable is not set to a true value (unset, empty, `0` and `false` count as not CI);
- the terminal is at least as wide as the drawing, or does not report its width.

It is never in a file, in a pipe, or in `--json` output. `NO_COLOR` does not hide it, since it has no colour.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | No finding at or above `--fail-on` (for `check`, no new one). Findings below it are still listed |
| 1 | A finding at or above `--fail-on` (for `check`, a new one), or a page or state that was not scanned |
| 2 | A refusal: one `Error:` line, one `Hint:` line, nothing written |
| 3 | Something unexpected |
| 129, 130, 143 | The terminal was closed, Ctrl-C, or a plain `kill`, after the browser is closed |

[EXIT-CODES.md](EXIT-CODES.md) has every refusal's words, and how a page that does not answer is decided.

## Where to read more

- [EXIT-CODES.md](EXIT-CODES.md): exit codes, every refusal, and what *not scanned* means.
- [STEPS.md](STEPS.md): the grammar of `--states`, `--flow` and a config's steps.
- [CONFIG.md](CONFIG.md): the YAML file of `--config`.
- [JSON.md](JSON.md): `scan.json`, `report.md`, `report.html`, `rules --json` and the comparison `check` makes.
- [CHECKS.md](CHECKS.md): what each rule finds, and what a scan cannot see.
- [KNOWN-GAPS.md](KNOWN-GAPS.md): what A11y Genie does not do yet, and its known limits.
