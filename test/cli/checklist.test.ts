import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { SCANS_DIR_ENV } from "../../src/scans-folder.js";
import { builtCli } from "../helpers/built-cli.js";
import { expectTextGolden, readGolden } from "../helpers/goldens.js";

// `a11y-genie checklist`, run as a CI step runs it: no terminal, so the answers come from --answers. A scripted
// answer file on the everything golden gives the golden reports (test/goldens/checklist/), the checklist's
// section and its Fail among them. No browser and no network.
const cli = builtCli();
const ANSWERS = fileURLToPath(new URL("../fixtures/checklist/everything-answers.json", import.meta.url));
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

function scanFolder(): string {
  const root = mkdtempSync(join(tmpdir(), "a11y-genie-checklist-"));
  made.push(root);
  const folder = join(root, "http_127.0.0.1-4173", "2026-11-19T20-14-03Z");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "scan.json"), readGolden("everything", "scan.json"));
  return folder;
}

function run(args: string[]) {
  const r = spawnSync(process.execPath, [cli, "checklist", ...args], {
    encoding: "utf8",
    env: { ...process.env, [SCANS_DIR_ENV]: mkdtempSync(join(tmpdir(), "a11y-genie-none-")) },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe("a11y-genie checklist --answers", () => {
  it("gives the golden reports from a scripted answer file, and leaves scan.json as it was", () => {
    const folder = scanFolder();
    const r = run([folder, "--answers", ANSWERS]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout.split("\n")[0]).toBe(
      "Checklist answers: 1 Pass, 1 Fail, 1 Not applicable, 1 Skip, 7 not asked yet.",
    );
    expect(readFileSync(join(folder, "scan.json"), "utf8")).toBe(readGolden("everything", "scan.json"));
    expectTextGolden("checklist/report.md", readFileSync(join(folder, "report.md"), "utf8"));
    expectTextGolden("checklist/report.html", readFileSync(join(folder, "report.html"), "utf8"));
    const saved = JSON.parse(readFileSync(join(folder, "checklist.json"), "utf8")) as {
      scan: string;
      answers: unknown[];
    };
    expect(saved.scan).toBe("2000-01-01T00:00:00Z");
    expect(saved.answers).toHaveLength(4);
  });

  it("keeps the answers for report and cards: report writes the same section, and the Fail is a Task card", () => {
    const folder = scanFolder();
    expect(run([folder, "--answers", ANSWERS]).status).toBe(0);
    const before = readFileSync(join(folder, "report.md"), "utf8");
    const report = spawnSync(process.execPath, [cli, "report", folder], { encoding: "utf8" });
    expect(report.status).toBe(0);
    expect(readFileSync(join(folder, "report.md"), "utf8")).toBe(before);
    const cards = spawnSync(process.execPath, [cli, "cards", folder, "--offline"], { encoding: "utf8" });
    expect(cards.status).toBe(0);
    expect(cards.stdout).toMatch(/Task: Shown by colour alone on everything\.html \(manual-colour-alone-/);
  });

  it("refuses with no terminal and no --answers, and writes nothing", () => {
    const folder = scanFolder();
    const r = run([folder]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(
      /^Error: checklist asks a person its questions, and there is no terminal here\.\nHint: /,
    );
    expect(existsSync(join(folder, "checklist.json"))).toBe(false);
    expect(existsSync(join(folder, "report.md"))).toBe(false);
  });

  it.each([
    [
      "a page the scan does not have",
      { page: "other.html", item: "focus-order", answer: "pass" },
      /no page "other\.html"/,
    ],
    [
      "an item the checklist does not have",
      { page: "everything.html", item: "colour", answer: "pass" },
      /no item "colour"/,
    ],
    [
      "a Fail with no note",
      { page: "everything.html", item: "zoom-200", answer: "fail" },
      /a Fail needs a note/,
    ],
    [
      "an answer it does not know",
      { page: "everything.html", item: "zoom-200", answer: "maybe" },
      /not a checklist A11y Genie reads/,
    ],
  ])("refuses an answer file with %s, and writes nothing", (_what, answer, error) => {
    const folder = scanFolder();
    const file = join(folder, "..", "answers.json");
    writeFileSync(file, JSON.stringify({ kind: "a11y-genie-checklist", version: 1, answers: [answer] }));
    const r = run([folder, "--answers", file]);
    expect(r.status).toBe(2);
    expect(r.stderr.split("\n")[0]).toMatch(error);
    expect(existsSync(join(folder, "checklist.json"))).toBe(false);
  });
});
