import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SCANS_DIR_ENV } from "../../src/scans-folder.js";
import { builtCli } from "../helpers/built-cli.js";
import { GOLDEN_PAGES, GOLDEN_SHOT_PATH, GOLDEN_SHOT_PNG, readGolden } from "../helpers/goldens.js";

// `a11y-genie report`, run as a person runs it, on the golden scans: no browser and no network. The goldens'
// report.md and report.html are what this version writes from their scan.json, so writing them again gives them
// back byte for byte.
const cli = builtCli();
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

function fresh(): string {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-report-"));
  made.push(folder);
  return folder;
}

/** The golden `page`'s scan.json in a scan folder, `<root>/<site>/<time>/`, saying it is of `origin`. */
function scanFolder(page: string, root = fresh(), site = "http_127.0.0.1-4173", origin?: string): string {
  const folder = join(root, site, "2026-11-19T20-14-03Z");
  mkdirSync(folder, { recursive: true });
  const record = JSON.parse(readGolden(page, "scan.json")) as { target: { origin: string } };
  if (origin !== undefined) record.target.origin = origin;
  writeFileSync(
    join(folder, "scan.json"),
    origin === undefined ? readGolden(page, "scan.json") : JSON.stringify(record),
  );
  // The goldens name every shot GOLDEN_SHOT_PATH; the folder holds that picture, as a scan's would.
  mkdirSync(join(folder, "shots"));
  writeFileSync(join(folder, GOLDEN_SHOT_PATH), GOLDEN_SHOT_PNG);
  return folder;
}

function run(args: string[], scans: string = fresh()) {
  const r = spawnSync(process.execPath, [cli, "report", ...args], {
    encoding: "utf8",
    env: { ...process.env, [SCANS_DIR_ENV]: scans },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function expectRefusal(r: ReturnType<typeof run>, error: RegExp): void {
  expect(r.status).toBe(2);
  expect(r.stdout).toBe("");
  const lines = r.stderr.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(error);
  expect(lines[1]).toMatch(/^Hint: /);
}

describe("a11y-genie report <scan>", () => {
  it.each(GOLDEN_PAGES)(
    "writes %s.html's report.md and report.html again, as the goldens have them",
    (page) => {
      const folder = scanFolder(page);
      const r = run([folder]);
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
      expect(r.stdout).toBe(`Wrote report.md and report.html again in ${folder}, from its scan.json.\n`);
      expect(readFileSync(join(folder, "report.md"), "utf8")).toBe(readGolden(page, "report.md"));
      expect(readFileSync(join(folder, "report.html"), "utf8")).toBe(readGolden(page, "report.html"));
    },
  );

  it("replaces the reports there, and never writes scan.json", () => {
    const folder = scanFolder("impact-mix");
    writeFileSync(join(folder, "report.md"), "an old report");
    const before = readFileSync(join(folder, "scan.json"), "utf8");
    expect(run([join(folder, "scan.json")]).status).toBe(0);
    expect(readFileSync(join(folder, "report.md"), "utf8")).toBe(readGolden("impact-mix", "report.md"));
    expect(readFileSync(join(folder, "scan.json"), "utf8")).toBe(before);
  });

  it("writes only the format asked for", () => {
    const folder = scanFolder("contrast");
    const r = run([folder, "--format", "html"]);
    expect(r.stdout).toBe(`Wrote report.html again in ${folder}, from its scan.json.\n`);
    expect(existsSync(join(folder, "report.md"))).toBe(false);
    expect(existsSync(join(folder, "report.html"))).toBe(true);
  });

  it("refuses json, an unknown format and a second argument, writing nothing", () => {
    const folder = scanFolder("contrast");
    expectRefusal(
      run([folder, "--format", "json"]),
      /^Error: report writes report\.md and report\.html, and scan\.json is the record/,
    );
    expectRefusal(run([folder, "--format", "md,pdf"]), /^Error: unknown --format: pdf$/);
    expectRefusal(run([folder, "b"]), /^Error: report takes one scan folder, and got more: "b"$/);
    expect(existsSync(join(folder, "report.md"))).toBe(false);
  });

  it("refuses a scan.json it cannot read", () => {
    const folder = join(fresh(), "x");
    mkdirSync(folder);
    writeFileSync(join(folder, "scan.json"), "{not json");
    expectRefusal(run([folder]), /^Error: the scan is not a scan\.json: /);
  });

  it.runIf(process.platform !== "win32" && process.getuid?.() !== 0)(
    "refuses a folder it cannot write in",
    () => {
      const folder = scanFolder("contrast");
      chmodSync(folder, 0o555);
      try {
        expectRefusal(run([folder]), /^Error: cannot write the reports in .+: EACCES$/);
      } finally {
        chmodSync(folder, 0o755);
      }
    },
  );
});

describe("a11y-genie report, with no <scan>", () => {
  it("reads the latest scan of the only site, or of the site --site names", () => {
    const root = fresh();
    const only = scanFolder("contrast", root);
    expect(run([], root).status).toBe(0);
    expect(existsSync(join(only, "report.md"))).toBe(true);

    const two = fresh();
    scanFolder("contrast", two, "http_localhost-5173", "http://localhost:5173");
    const other = scanFolder("states", two, "http_127.0.0.1-4173", "http://127.0.0.1:4173");
    expectRefusal(
      run([], two),
      /^Error: the scans folder holds scans of 2 sites, so report cannot tell which one/,
    );
    expect(run(["--site", "http://127.0.0.1:4173"], two).status).toBe(0);
    expect(readFileSync(join(other, "report.md"), "utf8")).toBe(readGolden("states", "report.md"));
  });
});
