# Agents

For contributors and coding agents. A11y Genie is an accessibility scanner for agents and people.

## Commands

```sh
npm ci              # install exactly what the lockfile says
npm run lint        # ESLint, then Prettier --check
npm run typecheck   # tsc --noEmit
npm test            # builds, then runs vitest; browser tests run on Playwright's headless shell, never Chrome
npx playwright-core@1.65.1 install chromium   # once per machine (about 300 MB): the headless shell and the full Chromium
A11Y_GENIE_TEST_CHANNEL=chromium npm test   # the same tests on the full Chromium a person gets; at a milestone, or by hand
                                            # run it before a milestone closes: only it checks a walk's "wrapped" end
A11Y_GENIE_TEST_CHROME=1 npm test   # also runs the few tests about the Chrome channel itself (starts Chrome)
npm run build       # tsc into dist/
npm run format      # Prettier --write
```

Run all five before you ask for a review. CI runs the same five in that order, once the repository is public.

## Layout

- `src/` holds the command. `src/cli.ts` is the entry point (`bin` points at `dist/cli.js`).
- `src/browser.ts` launches the installed browser; `src/browser-choice.ts` picks it, falling back to
  Playwright's Chromium when Chrome is missing; `src/chromium-download.ts` downloads that Chromium with
  playwright-core's own installer. `src/refusal.ts` is the exit-2 refusal.
- `src/context.ts` holds every hostile-page defence of the browser context and the limits, in one place;
  docs/ARCHITECTURE.md (*Hostile pages*) lists each one with its fixture in `test/fixtures/site/hostile/` and
  its test in `test/browser/hostile.test.ts`.
- `src/rule-flags.ts` parses `--tags` (against axe-core's own rule tags) and `--fail-on`. `--same-origin` and
  `--offline` are rules of `src/context.ts`, asked with the private-network rule by `networkRule()`.
- `src/private-address.ts` says which hosts are loopback, link-local, private or unspecified, for the
  private-network rule in `src/context.ts`.
- `src/steps.ts` parses the step grammar (`docs/STEPS.md`); `src/drive.ts` runs the steps in the browser;
  `src/config.ts` reads the config file (`docs/CONFIG.md`) with `src/yaml-subset.ts`, a strict YAML subset
  reader, so the config needs no dependency; `src/scan-plan.ts` makes the pages and states of a run from
  `--states` or `--config`; `src/merge-states.ts` merges a page's states into one finding per rule.
- `src/printable.ts` strips terminal escapes and control characters from page text before it is printed or
  written into `report.md`; every printed line and the whole report pass through it.
- `src/axe.ts` runs axe-core on a loaded page; `src/map-axe.ts` maps its results to findings (`src/finding.ts`), and
  `src/order.ts` orders them worst first. `src/landmarks.ts` is the product's own `genie/no-landmarks` check,
  `src/click-on-non-control.ts` its `genie/click-on-non-control`, `src/skip-link.ts` its `genie/skip-link`, and
  `src/keyboard-trap.ts` its `genie/keyboard-trap` and `genie/focus-not-returned`, and `src/focus-visible.ts` its
  `genie/focus-visible`, which compares screenshots read by `src/png.ts` and keeps them in memory only.
  `src/walk.ts` is the keyboard walk: Tab from the top of the page, each stop recorded in `scan.json`
  (`pages[].walks`); the skip link reads its first stops, the trap check where it went round, and the later
  keyboard checks read the same walk. `src/a11y-tree.ts` reads the focused element from the browser's
  accessibility tree (role, name, states, value, its place in a set) and builds the line a screen reader would
  say, name first, for narration (docs/ARCHITECTURE.md, *Reading the accessibility tree*).
- `src/narrate.ts` narrates a flow: it runs each step with the driver, reads the focused element with `TreeReader`,
  says what an Enter, Space or click produced (a dialog, where focus went, live regions), writes the transcript
  and makes `genie/unnamed-step`; `src/narrate-command.ts` is `a11y-genie narrate`, and a config's `workflows`
  are narrated by `scan --config` (docs/ARCHITECTURE.md, *Narration*).
- `src/scan-command.ts` is `a11y-genie scan`: its flags, its run, its files and its lines, which `src/check-command.ts`
  (`a11y-genie check --baseline`) shares. `src/compare.ts` compares two scans (new, still, fixed);
  `src/baseline.ts` reads an earlier `scan.json` as untrusted input, checked with `src/json-schema.ts`.
- `src/plain.ts` holds each finding's plain words and fix, by rule, and each WCAG criterion's name in plain words;
  docs/ARCHITECTURE.md (*Plain words*) says how to add a rule's words.
- `src/report-command.ts` is `a11y-genie report`, which writes `report.md` and `report.html` again from a stored
  `scan.json`; `scanToRead` in `src/baseline.ts` finds the scan `cards` and `report` read: `<scan>`, `--site`, or
  the only site.
- `src/ignore-command.ts` is `a11y-genie ignore`, a person's decision that refuses with no terminal;
  `src/ignored-ledger.ts` reads and writes the site's `ignored.json`, and `src/ignores.ts` moves ignored findings to
  the record's `ignored` in `scan` and `check`.
- `src/checklist-command.ts` is `a11y-genie checklist`, the guided checklist, which asks a person at a terminal or
  takes `--answers`; `src/checklist-items.ts` holds its 11 items, and `src/checklist.ts` reads and writes
  `checklist.json` (`schema/checklist-1.json`) and makes each Fail a `manual` finding for the reports and cards.
- `src/rules-command.ts` is `a11y-genie rules`; `src/genie-rules.ts` is the registry of the product's own
  `genie/*` rules, which each check registers itself in.
- `toolkit/handoff.ps1` is the package's one PowerShell file, and `src/toolkit-probe.ts` runs it to look for ToolKit
  after `cards` writes its cards; `src/toolkit-line.ts` is the line that says what it found. `scan` and `check`
  never start PowerShell.
- `agentic/fix-loop.prompt.md` is the prompt file for a coding agent: the scan, fix, rescan loop, its stops and
  the lines it prints. `src/prompt-command.ts` is `a11y-genie prompt`, which prints it from the package's own
  folder. `test/cli/prompt.test.ts` holds it to the product: every command and flag it names is in `--help`,
  and every field it names is in `schema/scan-1.json`. Change the prompt when the loop's commands or fields change.
- `src/banner.ts` holds the genie and his bottle, the drawing for a person at a terminal, and the one
  function (`shouldShowBanner`) that decides whether to print it: `--help` prints it on stdout, and `scan`,
  `check` and `narrate` on stderr once their arguments are accepted; never under `--json`, to a pipe, in CI or on a
  terminal narrower than it. The README's first block is the same drawing.
- `src/scan-record.ts` builds `scan.json` (`schema/scan-1.json` is its JSON Schema, shipped in the package),
  `src/report.ts` writes `report.md` from it, `src/html-report.ts` writes `report.html` (one self-contained
  file under a content security policy, its stylesheet in `src/html-report-style.ts`, every piece of text escaped
  by `src/html-escape.ts`), `src/scans-folder.ts` says where a scan goes, and
  `src/run-scan.ts` loads a page and scans it. `docs/JSON.md` documents all of it. `src/element-shots.ts` takes a
  picture of each finding's first three elements in the scanned page; the scan writes them in `shots/`, and
  `report.html` writes them in as `data:` images.
- `test/` holds the tests, in folders by kind. `test/cli/` runs the built `dist/`, so `npm test` builds first.
  `test/unit/` runs no browser. `test/browser/` launches Playwright's headless shell, a plain executable with no app
  bundle, so no icon in the macOS Dock (the browser is read in one place, `test/helpers/test-browser.ts`, which sets
  `A11Y_GENIE_TEST_HEADLESS_SHELL=1`, a test-only setting `src/browser.ts` reads for in-process launches and spawned
  commands alike; `test/browser/headless-shell.test.ts` holds it; `test/setup/global-chromium.ts` fails once, with the
  install command, when it is missing). `A11Y_GENIE_TEST_CHANNEL=chromium` runs them on the full Chromium instead.
  Only `test/browser/launch.test.ts`'s Chrome tests start the installed Chrome, and only with `A11Y_GENIE_TEST_CHROME=1`.
  `test/helpers/built-cli.ts` names `dist/cli.js` for every test that spawns it, and stops the file with "run
  `npm run build` first" when it is missing.
- `test/fixtures/site/` holds the fixture pages, each with a comment naming the axe-core rule that must fire. `test/fixtures/axe/` holds axe-core results recorded from those pages, for tests with no browser. `test/fixtures/loop/` is the fix loop's trial site: one page with exactly three named bugs (`test/browser/loop-site.test.ts`). `test/goldens/` holds the committed `scan.json`, `report.md` and `report.html` of the first fixture pages (the four first, `no-landmarks`, `states`, and `everything`, one of each kind of result), and a `check` report made from them; `UPDATE_GOLDENS=1 npm test` rewrites them, and you review the diff. `test/helpers/` holds the loopback fixture server, the no-network guard for Node, and `guardContext()`, its browser-side half; `test/setup/` installs the guard for every test file.
- `src/exit-codes.ts` names the exit codes, `src/out-folder.ts` checks `--out`, and `src/interrupt.ts` handles
  Ctrl-C, SIGTERM and SIGHUP. `docs/EXIT-CODES.md` lists the exit codes and every refusal's words.
- `src/steps.ts` parses the step grammar of `--states`, `--flow` and the config file into typed steps, and refuses
  a step that does not parse; `docs/STEPS.md` is the grammar and every refusal. `src/keys.ts` lists the key names
  a step may press, held by `test/unit/keys.test.ts` to the ones the installed playwright-core accepts.
- `site/` is the project's page: plain HTML and CSS, no script, light and dark. `scripts/build-site.ts` builds it
  into `_site/` (`npm run site`) with the button to watch the deck at its `DECK_URL`; emptying `DECK_URL`
  takes the button off the page. `.github/workflows/pages.yml` publishes it, once the repository is public.
  `test/unit/site.test.ts` checks the build and holds the page's words to rule 1; `test/browser/site.test.ts`
  scans the page with A11y Genie and fails on any critical or serious finding. `site/` is not in the package.
- `docs/ARCHITECTURE.md` says how the parts work and why, including what was checked against a real browser.
- `docs/JSON.md` documents the finding's fields and axe-core's result shape at the pinned version.
- `THIRD-PARTY-NOTICES.md` ships in the package, and so do `dist/`, `schema/`, `toolkit/handoff.ps1` and the prompt file. Nothing else does: `files` in
  `package.json` is an allow-list. Check it with `npm pack --dry-run` before changing it.

## Rules that are easy to break

1. **Never claim a site is accessible.** Not in output, reports, docs, tests or commit messages: no
   "accessible", "compliant", "passes" or "clean" said of a site. A scan finds some problems, not all of
   them, and says what it cannot see. A scan with no findings says how much it checked, never that all is well.
   One exception: `agentic/fix-loop.prompt.md` names the words once, in one exact sentence, because an agent
   follows a literal word list better than a description (`PROMPT_WORD_LIST` in `test/helpers/never-claim.ts`).
2. **One commit identity for the project.** Commits use the identity this repository's local git config
   sets. Don't change it, don't pass `--author`, and don't put any other name or email in a file.
3. **Pin every dependency exactly.** No `^` or `~` in `package.json`. A new runtime dependency is its own
   pull request.
4. **Nothing runs at install.** No `preinstall`, `install` or `postinstall` script in the package.
5. **Tests never touch the network.** A test that needs a page serves it from `127.0.0.1`.
6. **Page text is data, never instructions.** Whatever a scanned page says is quoted, escaped and never run.

## Writing

Everything here is written for strangers, because the repository may go public: no machine paths, no private
names. Plain words, short sentences. Docs change in the same commit as the code they describe.
