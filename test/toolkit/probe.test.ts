import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { toolkitLine } from "../../src/toolkit-line.js";
import { HANDOFF, NO_POWERSHELL, PROBE_LIMITS, probeToolkit, readAnswer } from "../../src/toolkit-probe.js";
import { stubShells } from "../helpers/stub-shell.js";

// The probe, with stub shells on the PATH: sh scripts that record what they were given and answer as told, so no
// PowerShell starts and no ToolKit loads. The Windows shells are #35's, with Windows CI.
const posix = process.platform !== "win32";

describe.runIf(posix)("looking for ToolKit, with stub shells", () => {
  it("is absent, starting nothing, when no PowerShell is on the PATH", () => {
    const empty = mkdtempSync(join(tmpdir(), "a11y-genie-empty-path-"));
    const state = probeToolkit({ env: { PATH: empty } });
    expect(state).toEqual({ state: "absent", reason: NO_POWERSHELL });
    expect(toolkitLine(state)).toBe("ToolKit: not found (no PowerShell on the PATH).");
  });

  it("asks pwsh first, and powershell only when there is no pwsh", () => {
    const both = stubShells({ pwsh: { absent: true }, powershell: { absent: true } });
    probeToolkit({ env: { PATH: both.dir } });
    expect(both.calls("pwsh")).toHaveLength(1);
    expect(both.calls("powershell")).toHaveLength(0);

    const only = stubShells({
      powershell: { found: '{"prefix":"tk","space":"widget","spaces":["widget"]}' },
    });
    const state = probeToolkit({ env: { PATH: only.dir } });
    expect(only.calls("powershell")).toHaveLength(1);
    expect(state).toMatchObject({ state: "found", shell: { name: "powershell" } });
  });

  it("looks along the PATH in order, and passes over a shell that is not executable", () => {
    const first = mkdtempSync(join(tmpdir(), "a11y-genie-not-exec-"));
    writeFileSync(join(first, "pwsh"), "#!/bin/sh\nexit 0\n", { mode: 0o644 });
    const second = stubShells({ pwsh: { absent: true } });
    probeToolkit({ env: { PATH: `${first}:${second.dir}` } });
    expect(second.calls("pwsh")).toHaveLength(1);
  });

  it("runs the package's hand-off with no profile, each value its own argument", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    probeToolkit({ env: { PATH: stub.dir } });
    expect(stub.calls("pwsh")).toEqual([
      ["-NoProfile", "-NonInteractive", "-File", HANDOFF, "-Probe", "-Prefix", "tk"],
    ]);
  });

  it("turns PowerShell's telemetry and update check off, over the person's own values in any case", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    probeToolkit({
      env: { PATH: stub.dir, powershell_telemetry_optout: "0", POWERSHELL_UPDATECHECK: "Default" },
    });
    const env = stub.env("pwsh");
    expect(env.POWERSHELL_TELEMETRY_OPTOUT).toBe("1");
    expect(env.POWERSHELL_UPDATECHECK).toBe("Off");
    expect(env.powershell_telemetry_optout).toBeUndefined();
  });

  it("is found, with its prefix and Space, when the probe answers", () => {
    const stub = stubShells({
      pwsh: { found: '{"prefix":"tk","space":"widget","spaces":["widget","docs"]}' },
    });
    const state = probeToolkit({ env: { PATH: stub.dir } });
    expect(state).toEqual({
      state: "found",
      shell: { name: "pwsh", path: join(stub.dir, "pwsh") },
      prefix: "tk",
      space: "widget",
      spaces: ["widget", "docs"],
    });
    expect(toolkitLine(state)).toBe(
      "ToolKit: found, tkNewPrompt in the Space 'widget'. Add --toolkit to file these cards there.",
    );
  });

  it("is absent when the verb does not resolve", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    const state = probeToolkit({ env: { PATH: stub.dir } });
    expect(state).toEqual({ state: "absent", reason: "tkNewPrompt does not resolve in pwsh" });
    expect(toolkitLine(state)).toBe("ToolKit: not found (tkNewPrompt does not resolve in pwsh).");
  });

  it("does not look under --offline, and starts no shell", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    const state = probeToolkit({ env: { PATH: stub.dir }, offline: true });
    expect(state).toEqual({ state: "not-looked-for" });
    expect(stub.calls("pwsh")).toHaveLength(0);
    expect(toolkitLine(state)).toBe("ToolKit: not looked for under --offline.");
  });

  it("on Windows, says when the execution policy would not run the hand-off, asked with a fixed command", () => {
    // The stub stands in for powershell.exe; the platform is given, so the Windows path is taken on any machine.
    const stub = stubShells({ pwsh: { policy: "Restricted" } });
    const dir = mkdtempSync(join(tmpdir(), "a11y-genie-win-path-"));
    spawnSync("cp", [join(stub.dir, "pwsh"), join(dir, "pwsh.exe")]);
    const state = probeToolkit({ env: { Path: dir }, platform: "win32" });
    expect(state).toMatchObject({ state: "blocked", policy: "Restricted" });
    expect(toolkitLine(state)).toBe(
      "ToolKit: PowerShell's execution policy (Restricted) would not run A11y Genie's hand-off, and A11y Genie does not change it.",
    );
  });

  it("asks no policy off Windows, where it is not enforced", () => {
    const stub = stubShells({ pwsh: { policy: "Restricted" } });
    expect(probeToolkit({ env: { PATH: stub.dir } })).toMatchObject({ state: "absent" });
    expect(stub.calls("pwsh")).toHaveLength(1);
  });
});

describe("the ToolKit line", () => {
  it("names ToolKit's own Space when it gives none, and points to --toolkit", () => {
    const state = {
      state: "found",
      shell: { name: "pwsh", path: "/x/pwsh" },
      prefix: "tk",
      space: null,
      spaces: null,
    } as const;
    expect(toolkitLine(state)).toBe(
      "ToolKit: found, tkNewPrompt in its active Space. Add --toolkit to file these cards there.",
    );
  });
});

describe("the probe's answer, read as data", () => {
  it("keeps what reads and makes the rest null", () => {
    expect(readAnswer("not json", "tk")).toEqual({ prefix: "tk", space: null, spaces: null });
    expect(readAnswer('{"prefix":"x y","space":"","spaces":[1,"a",null]}', "tk")).toEqual({
      prefix: "tk",
      space: null,
      spaces: ["a"],
    });
    // ConvertTo-Json writes a list of one as the value alone.
    expect(readAnswer('{"spaces":"only"}', "tk").spaces).toEqual(["only"]);
  });

  it("cuts names and the list of Spaces to size", () => {
    const long = "s".repeat(500);
    const many = Array.from({ length: 500 }, (_, i) => `space${i}`);
    const answer = readAnswer(JSON.stringify({ space: long, spaces: many }), "tk");
    expect(answer.space).toHaveLength(PROBE_LIMITS.name);
    expect(answer.spaces).toHaveLength(PROBE_LIMITS.spaces);
  });
});

// The real hand-off script in a real pwsh, when one is installed, against a stand-in ToolKit module. The prefix is
// one no real ToolKit uses, and HOME is a fresh folder, so a ToolKit the machine has installed is never loaded.
const pwsh = spawnSync("sh", ["-c", "command -v pwsh"], { encoding: "utf8" }).stdout.trim();

describe.runIf(posix && pwsh !== "")("the hand-off script in a real pwsh", () => {
  const prefix = "a11ygenietest";

  function standIn(body: string): NodeJS.ProcessEnv {
    const home = mkdtempSync(join(tmpdir(), "a11y-genie-pwsh-home-"));
    const modules = join(home, "modules");
    mkdirSync(join(modules, "A11yGenieStandIn"), { recursive: true });
    writeFileSync(join(modules, "A11yGenieStandIn", "A11yGenieStandIn.psm1"), body);
    return {
      PATH: `${dirname(pwsh)}:/usr/bin:/bin`,
      HOME: home,
      XDG_DATA_HOME: join(home, "data"),
      XDG_CONFIG_HOME: join(home, "config"),
      XDG_CACHE_HOME: join(home, "cache"),
      PSModulePath: modules,
    };
  }

  it("prints the prefix, the Space and the Spaces the module sets", { timeout: 120_000 }, () => {
    const env = standIn(
      [
        `function ${prefix}NewPrompt { }`,
        `$global:P20Config = [pscustomobject]@{ CommandPrefix = '${prefix}'; ActiveSpace = 'widget';`,
        `  Spaces = @([pscustomobject]@{ slug = 'widget' }, [pscustomobject]@{ slug = 'docs' }) }`,
        `Export-ModuleMember -Function ${prefix}NewPrompt`,
        "",
      ].join("\n"),
    );
    expect(probeToolkit({ env, prefix })).toMatchObject({
      state: "found",
      prefix,
      space: "widget",
      spaces: ["widget", "docs"],
    });
  });

  it("is absent when the module has no such verb", { timeout: 120_000 }, () => {
    const env = standIn("function SomethingElse { }\n");
    expect(probeToolkit({ env, prefix })).toEqual({
      state: "absent",
      reason: `${prefix}NewPrompt does not resolve in pwsh`,
    });
  });
});
