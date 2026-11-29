import { execFileSync } from "node:child_process";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { probeToolkit, SHELLS } from "../../src/toolkit-probe.js";

// On Windows, an execution policy that refuses the unsigned hand-off script reads as "blocked", never as "no
// ToolKit". CI's Windows job sets the policy to Restricted for its account, in both shells, and runs this file with
// A11Y_GENIE_POLICY_TEST naming it; anywhere else it is skipped by name, since the policy is the machine's own.
const policy = process.env.A11Y_GENIE_POLICY_TEST;

describe.runIf(process.platform === "win32" && policy !== undefined)("the execution policy, for real", () => {
  it.each(SHELLS)("%s under it reads as blocked, naming the policy", { timeout: 120_000 }, (name) => {
    const path = execFileSync("where.exe", [`${name}.exe`], { encoding: "utf8" }).split(/\r?\n/)[0] ?? "";
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "PATH"),
    );
    const state = probeToolkit({ env: { ...env, Path: dirname(path) }, platform: "win32" });
    expect(state).toMatchObject({ state: "blocked", shell: { name }, policy });
  });
});
