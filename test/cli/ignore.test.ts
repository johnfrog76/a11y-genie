import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ignoreCommand } from "../../src/ignore-command.js";
import { IGNORED_FILE, readIgnored } from "../../src/ignored-ledger.js";
import { Refusal } from "../../src/refusal.js";
import { SCANS_DIR_ENV } from "../../src/scans-folder.js";
import { builtCli } from "../helpers/built-cli.js";
import { readGolden, readGoldenRecord } from "../helpers/goldens.js";

// `a11y-genie ignore`. Run as a command, it has no terminal here, so it refuses, as a plain CI step or a piped run would.
// What a person at a terminal gets is tested in this process, with `ignoreCommand` told a person is present.
const cli = builtCli();
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

function fresh(): string {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-ignore-"));
  made.push(folder);
  return folder;
}

/** impact-mix's golden scan.json in a scan folder; returns the folder and its site folder, where the ledger goes. */
function scan(): { folder: string; site: string } {
  const site = join(fresh(), "http_127.0.0.1-4173");
  const folder = join(site, "2026-11-19T20-14-03Z");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "scan.json"), readGolden("impact-mix", "scan.json"));
  return { folder, site };
}

const ID = readGoldenRecord("impact-mix").findings[0]?.id ?? "";

function run(args: string[]) {
  const r = spawnSync(process.execPath, [cli, "ignore", ...args], {
    encoding: "utf8",
    env: { ...process.env, [SCANS_DIR_ENV]: fresh() },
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

describe("a11y-genie ignore, as a command", () => {
  it("refuses with no terminal, and writes nothing: a plain CI step or a piped run cannot use it", () => {
    const { folder, site } = scan();
    const r = run([ID, folder, "--reason", "the vendor widget is replaced in March"]);
    expectRefusal(r, /^Error: ignore is a person's decision, and there is no terminal here\.$/);
    expect(r.stderr).toContain("Hint: run it yourself, in a terminal, or fix the finding instead.");
    expect(existsSync(join(site, IGNORED_FILE))).toBe(false);
  });

  it("refuses what it was given before it asks for a person", () => {
    expectRefusal(run([]), /^Error: ignore needs the id of the finding to set aside\.$/);
    expectRefusal(run([ID]), /^Error: ignore needs --reason: /);
    expectRefusal(run([ID, "--reason", "   "]), /^Error: ignore needs --reason: /);
    expectRefusal(
      run([ID, "--reason", "x", "--remove"]),
      /^Error: ignore takes --reason .+ or --remove .+, and got both\.$/,
    );
    expectRefusal(
      run([ID, "--reason", "x".repeat(501)]),
      /^Error: --reason is one line of at most 500 characters\.$/,
    );
    expectRefusal(run([ID, "--reason", "a\nb"]), /^Error: --reason is one line/);
    expectRefusal(
      run([ID, "a", "b", "--reason", "x"]),
      /^Error: ignore takes a finding id and one scan folder, and got more: "b"$/,
    );
  });
});

describe("a11y-genie ignore, for a person at a terminal", () => {
  const person = { present: true };
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());

  it("sets the finding aside in the site's ignored.json, and never writes scan.json", () => {
    const { folder, site } = scan();
    const before = readFileSync(join(folder, "scan.json"), "utf8");
    ignoreCommand([ID, folder, "--reason", "the vendor widget is replaced in March"], "hint", person);
    const [entry] = readIgnored(join(site, IGNORED_FILE));
    expect(entry).toMatchObject({
      id: ID,
      reason: "the vendor widget is replaced in March",
      scan: "2026-11-19T20-14-03Z",
    });
    expect(entry?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(readFileSync(join(folder, "scan.json"), "utf8")).toBe(before);
    expect(log.mock.calls[0]?.[0]).toBe(
      `Ignored: ${ID}, from the next scan or check. The reason: the vendor widget is replaced in March`,
    );
  });

  it("gives an ignore a new reason when it is set again, and takes it back with --remove", () => {
    const { folder, site } = scan();
    ignoreCommand([ID, folder, "--reason", "first"], "hint", person);
    ignoreCommand([ID, folder, "--reason", "second"], "hint", person);
    expect(readIgnored(join(site, IGNORED_FILE)).map((e) => e.reason)).toEqual(["second"]);
    expect(log.mock.calls.at(-2)?.[0]).toMatch(/^Ignored again, with the new reason: /);
    ignoreCommand([ID, folder, "--remove"], "hint", person);
    expect(readIgnored(join(site, IGNORED_FILE))).toEqual([]);
    expect(log.mock.calls.at(-1)?.[0]).toBe(
      `No longer ignored: ${ID}. From the next scan or check, it counts again.`,
    );
  });

  it("refuses an id the scan does not have, and --remove of one that is not ignored", () => {
    const { folder, site } = scan();
    expect(() => ignoreCommand(["axe/nothing@nowhere", folder, "--reason", "x"], "hint", person)).toThrow(
      /^the scan has no finding axe\/nothing@nowhere: /,
    );
    expect(() => ignoreCommand([ID, folder, "--remove"], "hint", person)).toThrow(
      /is not ignored on this site\.$/,
    );
    expect(existsSync(join(site, IGNORED_FILE))).toBe(false);
  });

  // #285: a checklist Fail's id is shown in the reports, but it is a person's answer, changed by the checklist.
  it("refuses a checklist Fail's id, and says to run checklist again", () => {
    const { folder, site } = scan();
    expect(() => ignoreCommand(["manual/color-alone@home", folder, "--reason", "x"], "hint", person)).toThrow(
      /^manual\/color-alone@home is a checklist answer: run checklist again to change it\.$/,
    );
    expect(existsSync(join(site, IGNORED_FILE))).toBe(false);
  });

  it("refuses an ignored.json that does not read, and leaves it as it is", () => {
    const { folder, site } = scan();
    writeFileSync(join(site, IGNORED_FILE), "{not json");
    expect(() => ignoreCommand([ID, folder, "--reason", "x"], "hint", person)).toThrow(Refusal);
    expect(readFileSync(join(site, IGNORED_FILE), "utf8")).toBe("{not json");
  });
});
