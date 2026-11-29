# A11y Genie

```text
                    ,-.
                   ( (_)
            .-~~~~~' '~~~~~-.
           /  .---.   .---.  \
          |   |===|   |===|   |
          |   '-o-'   '-o-'   |
           \     -.____.-~'  /
             '-._________.-'
        .-~-.(  ~-.___.-~  ).-~-.
       (__.-~-.__)~~~~~(__.-~-.__)
                   /^\
                  /___\
                   | |
                   | |
                .-'   '-.
               /  ~   ~  \
               |  a11y   |
               '._______.'
```

An accessibility scanner for agents and people. It drives a real browser through a site's pages and their
states, runs axe-core and its own checks, and writes a plain-language report with the fixes, worst first,
as JSON, Markdown and HTML.

It gives you a list of suggested improvements for your HTML:
automated checks find many problems with HTML,
but they are no substitute for a full accessibility audit.
Every report says what a scan cannot see.

A11y Genie is in early development. Today:

- `scan <url>` scans a page, or the pages and states in a config file, with axe-core and A11y Genie's own
  checks in the installed Chrome, and writes `scan.json`, `report.md` and `report.html`, worst first, in plain words.
  [docs/JSON.md](docs/JSON.md) says what they hold, and [docs/CONFIG.md](docs/CONFIG.md) the config file.
- `check --baseline <scan> <url>` rescans and says what is new, still open and fixed since that scan.
- `cards`, `report`, `ignore` and `checklist` work on a scan once it is written, and `narrate` says a flow
  as a screen reader would: [docs/CLI.md](docs/CLI.md) has each one.
- `rules` lists every rule a scan runs.
- `prompt` prints the prompt file for a coding agent,
  [agentic/fix-loop.prompt.md](agentic/fix-loop.prompt.md): scan, fix, rescan with `check --baseline`, and when to stop.

## The browser

A11y Genie uses the Chrome already installed on your machine, or Microsoft Edge with
`--browser-channel msedge`. Each run gets a new, empty browser profile, deleted afterwards; your own profile,
cookies and sign-ins are never opened. With no Chrome, it says so and downloads Playwright's Chromium once
(about 200 MB); `--no-download` refuses instead, and `--browser-channel chromium` uses that Chromium directly.
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) says how.

## Quick start

A11y Genie is not on npm yet, so build it from a clone. You need Git and Node 24 or newer.

```sh
git clone https://github.com/johnfrog76/a11y-genie.git
cd a11y-genie
npm ci && npm run build && npm link
a11y-genie --version
```

`npm link` puts the `a11y-genie` command on your path. `npm unlink -g a11y-genie` takes it off again.

## Usage

```sh
a11y-genie scan http://localhost:5173/
```

[docs/QUICKSTART.md](docs/QUICKSTART.md) goes on from here: the reports, cards, a rescan, CI, the checklist and a
config file. `a11y-genie --help` lists every command and flag.

## Docs

- [QUICKSTART.md](docs/QUICKSTART.md): install, a first scan, the reports, cards, CI and the checklist.
- [CLI.md](docs/CLI.md): what each command and flag does.
- [CHECKS.md](docs/CHECKS.md): what a scan checks.
- [CONFIG.md](docs/CONFIG.md): the config file.
- [STEPS.md](docs/STEPS.md): the steps of a state or a flow.
- [FIX-LOOP.md](docs/FIX-LOOP.md): the fix loop a coding agent runs.
- [TOOLKIT.md](docs/TOOLKIT.md): filing cards in ToolKit.
- [JSON.md](docs/JSON.md): what `scan.json` and the reports hold.
- [EXIT-CODES.md](docs/EXIT-CODES.md): every exit code and refusal.
- [KNOWN-GAPS.md](docs/KNOWN-GAPS.md): what is not built yet, and the limits.
- [ARCHITECTURE.md](docs/ARCHITECTURE.md): how the parts work and why.
- [DECK.md](docs/DECK.md): the project's deck.
- [RELEASING.md](docs/RELEASING.md): how a release is made.

## Work on it

`npm test`, `npm run lint` and `npm run typecheck` check a change. [AGENTS.md](AGENTS.md) says how the
repository is laid out and the rules a change must keep.

## Licence

[MIT](LICENSE). The third-party code it uses, and those licences, are listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Contributing

See [SECURITY.md](SECURITY.md) to report a security problem, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
