import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What a stub shell does when it is run. */
export type StubAnswer =
  | { found: string } // prints `A11Y-GENIE-PROBE <found>` and exits 0
  | { absent: true } // says the verb is not here and exits 3
  | { policy: string }; // fails -File, and answers -Command Get-ExecutionPolicy with the policy

/**
 * A folder for PATH holding stub shells: plain sh scripts named `pwsh` or `powershell` that record their
 * arguments and environment and answer as told. No real PowerShell starts. POSIX only.
 */
export function stubShells(shells: Partial<Record<"pwsh" | "powershell", StubAnswer>>): {
  dir: string;
  /** The arguments each call got, one list per call, by shell name. */
  calls: (name: "pwsh" | "powershell") => string[][];
  /** The environment of the shell's last call. */
  env: (name: "pwsh" | "powershell") => Record<string, string>;
} {
  const dir = mkdtempSync(join(tmpdir(), "a11y-genie-stub-shell-"));
  for (const [name, answer] of Object.entries(shells)) {
    const log = join(dir, `${name}.log`);
    mkdirSync(log);
    const respond =
      "found" in answer
        ? `printf '%s\\n' 'A11Y-GENIE-PROBE ${answer.found.replace(/'/g, `'\\''`)}'; exit 0`
        : "absent" in answer
          ? `echo "ToolKit's verb is not available in this shell." >&2; exit 3`
          : `if [ "$3" = "-Command" ]; then echo '${answer.policy}'; exit 0; fi; echo 'running scripts is disabled' >&2; exit 1`;
    const script = [
      "#!/bin/sh",
      // The PATH a test gives holds only the stubs, so the script finds its own tools here.
      "PATH=/usr/bin:/bin",
      `n=$(ls '${log}' | wc -l | tr -d ' ')`,
      `for a in "$@"; do printf '%s\\0' "$a"; done > '${log}'/$n.args`,
      `env > '${join(dir, `${name}.env`)}'`,
      respond,
      "",
    ].join("\n");
    writeFileSync(join(dir, name), script);
    chmodSync(join(dir, name), 0o755);
  }
  return {
    dir,
    calls: (name) => {
      const log = join(dir, `${name}.log`);
      const out: string[][] = [];
      for (let i = 0; ; i++) {
        let text: string;
        try {
          text = readFileSync(join(log, `${i}.args`), "utf8");
        } catch {
          return out;
        }
        out.push(text.split("\0").slice(0, -1));
      }
    },
    env: (name) =>
      Object.fromEntries(
        readFileSync(join(dir, `${name}.env`), "utf8")
          .split("\n")
          .filter((line) => line.includes("="))
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
      ),
  };
}
