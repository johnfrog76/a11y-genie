import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileCard } from "../../src/toolkit-file.js";
import { HANDOFF, readAnswer, runShell, type Shell, SHELLS } from "../../src/toolkit-probe.js";

// The real hand-off script, in each real PowerShell this machine has, against a stand-in for ToolKit's verb that
// records what it was given. The stand-in is loaded with -ModuleRoot, set inside the shell, and its prefix is one
// no ToolKit uses, so the machine's own ToolKit is never loaded. CI's Ubuntu runner has pwsh 7; the Windows job
// has pwsh 7 and Windows PowerShell 5.1 (powershell.exe), whose command line is rebuilt with other quoting rules.

const PREFIX = "a11ygenietest";
const windows = process.platform === "win32";

/** Each real shell on the PATH, by itself: pwsh, and powershell(.exe). */
function realShells(): Shell[] {
  const dirs = (process.env.PATH ?? process.env.Path ?? "").split(windows ? ";" : ":");
  return SHELLS.flatMap((name) => {
    const file = windows ? `${name}.exe` : name;
    const dir = dirs.find((d) => d !== "" && existsSync(join(d, file)));
    return dir === undefined ? [] : [{ name, path: join(dir, file) }];
  });
}

/** A folder holding the stand-in module; it writes what it was given, as JSON, to the file `out` names. */
function standIn(): { moduleRoot: string; out: string } {
  const root = mkdtempSync(join(tmpdir(), "a11y-genie-standin-"));
  const moduleRoot = join(root, "modules");
  mkdirSync(join(moduleRoot, "A11yGenieStandIn"), { recursive: true });
  const out = join(root, "given.json");
  writeFileSync(
    join(moduleRoot, "A11yGenieStandIn", "A11yGenieStandIn.psm1"),
    [
      `function ${PREFIX}NewPrompt {`,
      "  param([string]$Title, [string]$Type, [string]$Description)",
      "  $json = ConvertTo-Json -InputObject @($Title, $Type, $Description) -Compress",
      "  [System.IO.File]::WriteAllText($env:A11Y_GENIE_STANDIN_OUT, $json, (New-Object System.Text.UTF8Encoding $false))",
      "  Write-Host '[+] Created card.prompt.md in backlog/ -- Bug T3ST, offline.'",
      "}",
      `$global:P20Config = [pscustomobject]@{ CommandPrefix = '${PREFIX}'; ActiveSpace = 'test'; Spaces = @([pscustomobject]@{ slug = 'test' }) }`,
      `Export-ModuleMember -Function ${PREFIX}NewPrompt`,
      "",
    ].join("\n"),
  );
  return { moduleRoot, out };
}

const marker = join(mkdtempSync(join(tmpdir(), "a11y-genie-marker-")), "ran");

/** Values a title or a body could hold that a shell, or PowerShell's own parser, might read as something else. */
const HOSTILE = [
  "-Probe",
  "--",
  "-x: y",
  "$(Get-Date)",
  '"; Write-Host PWNED; "',
  "line one\nline two",
  "`backticks` and `$(whoami)`",
  "@{a=1}",
  "'quoted'",
  "trailing\\",
  "-Prefix:evil",
  "--%",
  "$env:HOME",
  `; touch ${marker}`,
  "a | b & c > d",
  "",
  "$true",
  "$false",
  "$null",
  "ünïcödé ✓ 日本",
];

const shells = realShells();

describe.runIf(shells.length > 0)("the hand-off in a real PowerShell", () => {
  describe.each(shells)("$name", (shell) => {
    it.each(HOSTILE)("files %j as the title and the body, byte for byte", { timeout: 120_000 }, (value) => {
      const { moduleRoot, out } = standIn();
      const result = fileCard(
        { state: "found", shell, prefix: PREFIX, space: "test", spaces: ["test"] },
        { title: value, type: "Bug", body: `${value}\nthe body` },
        { env: { ...process.env, A11Y_GENIE_STANDIN_OUT: out }, moduleRoot },
      );
      expect(result).toEqual({ status: "filed", card: "Bug T3ST" });
      expect(JSON.parse(readFileSync(out, "utf8"))).toEqual([value, "Bug", `${value}\nthe body`]);
      expect(existsSync(marker)).toBe(false);
    });

    it("probes, and reads the stand-in's prefix and Space", { timeout: 120_000 }, () => {
      const { moduleRoot } = standIn();
      const result = runShell(
        shell,
        ["-File", HANDOFF, "-Probe", "-Prefix", PREFIX, "-ModuleRoot", moduleRoot],
        process.env,
        120_000,
      );
      expect(result.status).toBe(0);
      const line = /^A11Y-GENIE-PROBE (.*)$/m.exec(result.stdout.replace(/\r\n/g, "\n"))?.[1] ?? "";
      expect(readAnswer(line, "tk")).toEqual({ prefix: PREFIX, space: "test", spaces: ["test"] });
    });

    it("runs the script from a folder whose path has spaces", { timeout: 120_000 }, () => {
      const { moduleRoot, out } = standIn();
      const folder = join(mkdtempSync(join(tmpdir(), "a11y-genie-")), "a folder with spaces");
      mkdirSync(folder);
      const script = join(folder, "handoff.ps1");
      copyFileSync(HANDOFF, script);
      const result = runShell(
        shell,
        [
          "-File",
          script,
          "-Prefix",
          PREFIX,
          "-ModuleRoot",
          moduleRoot,
          "-TitleBase64:xaGk=",
          "-Type:Task",
          "-DescriptionBase64:x",
        ],
        { ...process.env, A11Y_GENIE_STANDIN_OUT: out },
        120_000,
      );
      expect(result.status).toBe(0);
      expect(JSON.parse(readFileSync(out, "utf8"))).toEqual(["hi", "Task", ""]);
    });
  });
});
