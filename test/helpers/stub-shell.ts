import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What a stub shell does when asked to probe. */
export type StubAnswer =
  | { found: string } // prints `A11Y-GENIE-PROBE <found>` and exits 0
  | { absent: true } // says the verb is not here and exits 3
  | { policy: string } // fails -File, and answers -Command Get-ExecutionPolicy with the policy
  | { sleep: number }; // sleeps that many seconds, then says nothing

/** What a stub shell does with its nth filing (a call without -Probe), in order; past the list, it files. */
export type FilingAnswer =
  | { created: string } // prints ToolKit's success line for this `<Type> <id>` and exits 0
  | { silent: true } // exits 0 with no line it can read
  | { refuse: string } // prints `Error: <sentence>` and `Hint: ...` and exits 2
  | { fail: string }; // prints the sentence on stderr and exits 1

const shQuote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`;

function probeAnswer(answer: StubAnswer): string {
  if ("found" in answer) return `printf '%s\\n' ${shQuote(`A11Y-GENIE-PROBE ${answer.found}`)}; exit 0`;
  if ("absent" in answer) return `echo "ToolKit's verb is not available in this shell." >&2; exit 3`;
  if ("sleep" in answer) return `sleep ${answer.sleep}; exit 0`;
  return `echo 'running scripts is disabled' >&2; exit 1`;
}

function filingAnswer(answer: FilingAnswer): string {
  if ("created" in answer) {
    return `printf '%s\\n' ${shQuote(`[+] Created card.prompt.md in backlog/ -- ${answer.created}, offline.`)}; exit 0`;
  }
  if ("silent" in answer) return "exit 0";
  if ("refuse" in answer) {
    return `printf '%s\\n' ${shQuote(`Error: ${answer.refuse}`)} 'Hint: try again.' >&2; exit 2`;
  }
  return `printf '%s\\n' ${shQuote(answer.fail)} >&2; exit 1`;
}

/**
 * A folder for PATH holding stub shells: plain sh scripts named `pwsh` or `powershell` that record each call's
 * arguments and environment and answer as told. No real PowerShell starts. POSIX only.
 */
export function stubShells(
  shells: Partial<Record<"pwsh" | "powershell", StubAnswer>>,
  filings: FilingAnswer[] = [],
): {
  dir: string;
  /** The arguments each call got, one list per call, by shell name. */
  calls: (name: "pwsh" | "powershell") => string[][];
  /** The arguments of each filing call (no -Probe), in order. */
  filings: (name?: "pwsh" | "powershell") => string[][];
  /** The environment of the shell's last call. */
  env: (name: "pwsh" | "powershell") => Record<string, string>;
} {
  const dir = mkdtempSync(join(tmpdir(), "a11y-genie-stub-shell-"));
  for (const [name, answer] of Object.entries(shells)) {
    const log = join(dir, `${name}.log`);
    const filed = join(dir, `${name}.filed`);
    mkdirSync(log);
    mkdirSync(filed);
    const cases = filings.map((f, i) => `  ${i}) ${filingAnswer(f)} ;;`).join("\n");
    const script = [
      "#!/bin/sh",
      // The PATH a test gives holds only the stubs, so the script finds its own tools here.
      "PATH=/usr/bin:/bin",
      `n=$(ls '${log}' | wc -l | tr -d ' ')`,
      `for a in "$@"; do printf '%s\\0' "$a"; done > '${log}'/$n.args`,
      `env > '${join(dir, `${name}.env`)}'`,
      `if [ "$3" = "-Command" ]; then echo '${"policy" in answer ? answer.policy : "Unrestricted"}'; exit 0; fi`,
      `probe=0; for a in "$@"; do [ "$a" = "-Probe" ] && probe=1; done`,
      `if [ $probe = 1 ]; then ${probeAnswer(answer)}; fi`,
      `f=$(ls '${filed}' | wc -l | tr -d ' ')`,
      `cp '${log}'/$n.args '${filed}'/$f.args`,
      `case $f in`,
      cases,
      `  *) printf '[+] Created card.prompt.md in backlog/ -- Bug F%s, offline.\\n' "$f"; exit 0 ;;`,
      `esac`,
      "",
    ].join("\n");
    writeFileSync(join(dir, name), script);
    chmodSync(join(dir, name), 0o755);
  }
  const readCalls = (folder: string): string[][] => {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch {
      return [];
    }
    return names
      .map((n) => Number.parseInt(n, 10))
      .sort((a, b) => a - b)
      .map((i) =>
        readFileSync(join(folder, `${i}.args`), "utf8")
          .split("\0")
          .slice(0, -1),
      );
  };
  return {
    dir,
    calls: (name) => readCalls(join(dir, `${name}.log`)),
    filings: (name = "pwsh") => readCalls(join(dir, `${name}.filed`)),
    env: (name) =>
      Object.fromEntries(
        readFileSync(join(dir, `${name}.env`), "utf8")
          .split("\n")
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      ),
  };
}
