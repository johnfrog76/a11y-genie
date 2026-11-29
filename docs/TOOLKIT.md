# Filing cards in ToolKit

This page is for people who already use [ToolKit](https://github.com/johnfrog76/toolkit), a command-line tool
that keeps each piece of work as a card, a file in your own folder, with Spaces for each project.
`a11y-genie cards` writes one card per finding. It can also file those cards in a ToolKit Space. This page says what that does and what it never does.
[ARCHITECTURE.md](ARCHITECTURE.md) says how it works inside: *Looking for ToolKit* and *Filing in ToolKit*.

You need PowerShell (`pwsh`, or `powershell` on Windows) and ToolKit installed on the same machine. Nothing here
needs a browser or a network.

## What `cards` does on its own

`cards` writes the card files into the scan folder, worst first. Then it looks for ToolKit, by asking PowerShell,
and ends with one line that says what it found:

```text
ToolKit: found, tkNewPrompt in the Space 'widget'. Add --toolkit to file these cards there.
ToolKit: not found (no PowerShell on the PATH).
```

`a11y-genie cards --offline` does not look. It starts no PowerShell, and the line says so:
`ToolKit: not looked for under --offline.` A scan with no open findings writes no card and does not look either.
Only `cards` looks. `scan` and `check` never start PowerShell.

## Filing with `--toolkit`

```sh
a11y-genie cards <the scan folder> --toolkit
```

It files each card through ToolKit's own `NewPrompt` command, worst first, one card per finding. Bug for a
violation; Task for advice or a checklist Fail. Before it files, it asks once:

```text
File 4 cards in ToolKit, in the Space 'widget'? [y/N]
```

Only `y` or `yes` files anything. These flags go with `--toolkit`, and are refused without it:

| Flag | What it does |
| --- | --- |
| `--yes` | File without asking. It is needed when there is no terminal to ask on. |
| `--refile` | File again the cards already filed in that Space. |
| `--toolkit-prefix <p>` | ToolKit's command prefix, letters and digits only. The default is `tk`. |
| `--toolkit-space <s>` | The Space to file in. ToolKit must declare it. The default is the Space ToolKit files in. |

`--toolkit` and `--offline` do not go together: filing needs PowerShell, and `--offline` starts none. When
ToolKit is not found, `--toolkit` refuses, says why, and files nothing.

## The ledger: `filed.json`

Each card filed is written to `filed.json`, in the site's folder, beside its scan folders. An entry holds the
finding's id, ToolKit's card (such as `Bug K7M2`), the Space, the scan and the day.

A finding is on the ledger by its id and the Space together. So a second run:

- does not file a finding already filed in that Space, even if its elements have changed since. It says
  `Already filed: <title>, as Bug K7M2 on 2026-11-19; --refile to file it again.`
- files a finding that is new since the first run.
- files the same finding again when the Space is another one, or when you pass `--refile`.

The file is written after each card, so a run that stops part-way keeps every card already filed. If the file is
not one A11y Genie wrote, or is from another version, `cards --toolkit` refuses and leaves it alone. Move it
aside to start a new one.

## Exit codes

[EXIT-CODES.md](EXIT-CODES.md) has the full list and every refusal's words. For filing:

- **0**: the cards were written and filed, or there was nothing new to file.
- **2**: a refusal, with nothing written or filed. It is also 2 when ToolKit refuses the first card: nothing was
  filed, but the card files were written.
- **3**: something unexpected, such as ToolKit failing or giving no answer. Cards filed before it stay on
  `filed.json`.
- **4**: ToolKit refused a card after one or more were filed. Those stay filed. Run the same command again to
  file the rest.

With no terminal and no `--yes`, `--toolkit` refuses. A script that should file has to pass `--yes`.

## On Windows

The look for ToolKit tries `pwsh`, then `powershell`. If the machine's PowerShell execution policy is
`Restricted` or `AllSigned`, it will not run A11y Genie's hand-off script. `cards` then says so, naming the policy.
A11y Genie never changes the policy: whether to is yours to decide.

## What it never does

- It never writes in ToolKit's hub. ToolKit makes the card. A11y Genie only calls its `NewPrompt`.
- It never reads ToolKit's files. It asks ToolKit, and takes the answer as data.
- It never updates a card already filed. A later scan's fixed findings, and checklist answers given after filing,
  do not reach a card that is already there ([KNOWN-GAPS.md](KNOWN-GAPS.md), G1).
- It never needs ToolKit's reply to be structured. It reads the new card's id from ToolKit's success line, and
  when it cannot, the card is still filed and `filed.json` records the id as `unknown` (G2).
- It never changes `scan.json`. What was filed is in `filed.json` only.
