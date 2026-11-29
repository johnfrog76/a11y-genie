import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { builtCli } from "../helpers/built-cli.js";

// Runs the built command (npm test builds first), as a person would.
const cli = builtCli();
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
  version: string;
};

describe("a11y-genie --version", () => {
  it("prints package.json's version", () => {
    const out = execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" });
    expect(out.trim()).toBe(pkg.version);
  });

  it("wins anywhere on the line: after a command, it prints the version and exits 0", () => {
    for (const args of [
      ["rules", "--version"],
      ["scan", "--version"],
      ["scan", "http://127.0.0.1:9", "--version"],
    ]) {
      const out = execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" });
      expect(out.trim()).toBe(pkg.version);
    }
  });

  it("--help names every command, and none as coming", () => {
    const out = execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
    expect(out).not.toContain("coming");
    for (const command of [
      "scan",
      "check",
      "narrate",
      "cards",
      "report",
      "ignore",
      "checklist",
      "rules",
      "prompt",
    ]) {
      expect(out).toContain(`\n  a11y-genie ${command}`);
    }
  });

  it("--help prints the same help anywhere on the line, and exits 0", () => {
    const top = execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
    for (const args of [
      ["scan", "--help"],
      ["check", "--help"],
      ["narrate", "--help"],
      ["rules", "--help"],
      ["prompt", "--help"],
      ["scan", "http://127.0.0.1:9", "--help"],
    ]) {
      expect(execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" })).toBe(top);
    }
  });

  // --help says what the docs say (#270): the docs' one name for needs review, and every exit code
  // docs/EXIT-CODES.md gives for cards.
  it("uses the docs' words: needs review, and cards' exit codes", () => {
    const help = execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
    expect(help).not.toContain("needs a person to look");
    expect(help).toContain("needs review");
    const cards = /^ {2}cards {6}[\s\S]*?\n\n/m.exec(help)?.[0] ?? "";
    for (const code of [0, 2, 3, 4]) expect(cards, `exit ${code}`).toMatch(new RegExp(`Exit ${code}\\b`));
    expect(cards).toContain("Task for advice or a checklist Fail");
  });

  it("--help says what each exit code means, with --fail-on and the signals", () => {
    const out = execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
    expect(out).toContain("0 no finding at or above --fail-on");
    expect(out).toContain("129 terminal closed, 130 Ctrl-C, 143 kill");
    expect(out).toContain("Advice never changes the exit");
    expect(out).not.toContain("Exit 0: no findings.");
  });
});
