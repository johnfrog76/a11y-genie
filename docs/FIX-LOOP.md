# The fix loop

A coding agent can fix the findings of a scan for you: scan, fix, rescan, and stop when it should. This page is
for the person who starts it. The agent's own instructions are one file, which A11y Genie ships.

## The prompt

```sh
a11y-genie prompt
```

prints [agentic/fix-loop.prompt.md](../agentic/fix-loop.prompt.md). Give it to your coding agent, or point the
agent at it, along with the address of a page it can reach, such as `http://localhost:5173`. `prompt` needs no
browser and no network. The file is the single source for what the agent does, so read it there, not here.

## The loop

1. **A baseline.** The agent scans the page with `a11y-genie scan <url> --json` and keeps the result in a
   folder of the loop's own, outside your source, as the record every rescan is compared with, so two loops on one
   machine do not share it.
2. **Fix.** It takes the worst open finding and changes the smallest thing in your source that the finding's fix
   names.
3. **Rescan.** It runs `a11y-genie check --baseline <the first scan> <url>` with the same arguments as the first
   run. The rescan says each finding is fixed, new or still open. The agent never decides that a finding is fixed:
   the rescan does.
4. **Repeat** until a stop applies.

The agent does not suppress a rule, change `--tags`, `--fail-on` or your config, or run `a11y-genie ignore`. Setting
a finding aside is your decision, with a reason.

## The stops

| Stop | What it means |
| --- | --- |
| No violations found | The rescan found no violation at or above `--fail-on`. This says only that these rules, on these pages and states, found none (the fix-loop prompt calls this stop Clean). |
| Budget spent | 6 rounds, or the number you gave when you started it, are done and findings remain. |
| Stuck | One finding was still open after 2 rounds of work on it. The agent reverts its change for it and goes on. |
| Regression | A rescan shows a new finding, so a change broke something. The agent reverts it, and stops if it stays. |
| Blocked | A page or state was not scanned, or a finding could not be checked. It stops at once: a person has to fix it. |
| Refused | A refusal or an unexpected error (exit 2 or 3, or 4 from a command that can give it). It prints the lines it was given and stops. |

Ctrl-C stops it too.

## What it prints

When it stops, the agent prints one line per finding, each starting with a word:

- `FIXED`: a finding the rescan read as fixed, and the round.
- `OPEN`: a finding still open, with its impact and element count.
- `STUCK`: a finding that did not move, and what stood in the way.
- `NEW`: a finding a change of its own caused, and what it reverted.
- `BLOCKED`: something not scanned or not checked, and why.

Then one closing line saying what was checked: how many rules, on how many pages and states, and how many findings
are fixed, still open or stuck. It does not say the site is fine. Automated rules find only some problems, and the
line points to what a scan cannot see. The agent also tells you that `a11y-genie checklist` asks those questions,
and the answers are yours to give.

The exit codes are in [EXIT-CODES.md](EXIT-CODES.md), and the fields the agent reads in [JSON.md](JSON.md).
