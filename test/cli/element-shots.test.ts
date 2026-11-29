import { channelArgs } from "../helpers/test-browser.js";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodePng } from "../../src/png.js";
import type { ScanRecord } from "../../src/scan-record.js";
import { testBrowserIsInstalled } from "../helpers/browser-guard.js";
import { builtCli } from "../helpers/built-cli.js";
import { startFixtureServer, type FixtureServer } from "../helpers/fixture-server.js";

// Element shots, from a real scan of everything.html as a person runs it: each finding's first elements pictured
// in shots/, each a PNG that decodes, shown in report.html and linked from report.md; and none with --no-shots or
// shots: false in the config file.
// No screenshot goldens: pixels differ by machine and browser.
const cli = builtCli();
const hasBrowser = await testBrowserIsInstalled();

function run(args: string[]): Promise<{ status: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...channelArgs(args, {})], { env: process.env });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stderr }));
  });
}

describe.skipIf(!hasBrowser)("element shots (skipped where the test browser is not installed)", () => {
  let server: FixtureServer;
  const made: string[] = [];
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(async () => {
    await server.close();
    for (const folder of made) rmSync(folder, { recursive: true, force: true });
  });

  async function scan(extra: string[] = [], page = "everything.html"): Promise<string> {
    const out = mkdtempSync(join(tmpdir(), "a11y-genie-shots-"));
    made.push(out);
    const r = await run(["scan", server.url(page), "--out", out, ...extra]);
    expect(r.stderr).not.toMatch(/^Error/m);
    const [site] = readdirSync(out);
    const [time] = readdirSync(join(out, site ?? ""));
    return join(out, site ?? "", time ?? "");
  }

  it(
    "pictures each finding's first elements as PNGs that decode, and says why one has none",
    { timeout: 120_000 },
    async () => {
      const folder = await scan();
      const record = JSON.parse(readFileSync(join(folder, "scan.json"), "utf8")) as ScanRecord;
      const elements = record.findings.flatMap((finding) => finding.elements.slice(0, 3));
      const shots = elements.flatMap((element) => (element.shot === undefined ? [] : [element.shot]));
      expect(shots.length).toBeGreaterThan(3);
      for (const shot of shots) {
        const image = decodePng(readFileSync(join(folder, shot)));
        expect(image.width).toBeGreaterThan(0);
        expect(image.height).toBeGreaterThan(0);
      }
      // The empty heading has no box to picture; the skip-link finding is about the page itself.
      const reasons = Object.fromEntries(record.findings.map((f) => [f.rule.id, f.elements[0]?.noShot]));
      expect(reasons["empty-heading"]).toBe("not-shown");
      expect(reasons["skip-link"]).toBe("page");
      const html = readFileSync(join(folder, "report.html"), "utf8");
      expect(html.match(/<img src="data:image\/png;base64,/g)).toHaveLength(shots.length);
      expect(html).toContain("No picture: the element is the page itself.");
      expect(readFileSync(join(folder, "report.md"), "utf8")).toContain(
        `Picture, as the scan saw it: [${shots[0]}](${shots[0]})`,
      );
      // No signed-in line: the scan had no --storage-state.
      expect(html).not.toContain("signed in");
    },
  );

  it("takes none with --no-shots", { timeout: 120_000 }, async () => {
    const folder = await scan(["--no-shots"]);
    expect(existsSync(join(folder, "shots"))).toBe(false);
    const record = readFileSync(join(folder, "scan.json"), "utf8");
    expect(record).not.toMatch(/"shot"|"noShot"/);
    expect(readFileSync(join(folder, "report.html"), "utf8")).not.toContain("<img");
  });

  it("takes none with shots: false in the config file", { timeout: 120_000 }, async () => {
    const config = join(mkdtempSync(join(tmpdir(), "a11y-genie-shots-config-")), "a11y-genie.yaml");
    made.push(config);
    writeFileSync(config, "shots: false\npages:\n  - path: /everything.html\n");
    const out = mkdtempSync(join(tmpdir(), "a11y-genie-shots-"));
    made.push(out);
    const r = await run(["scan", server.url(""), "--config", config, "--out", out]);
    expect(r.stderr).not.toMatch(/^Error/m);
    const [site] = readdirSync(out);
    const [time] = readdirSync(join(out, site ?? ""));
    const folder = join(out, site ?? "", time ?? "");
    expect(existsSync(join(folder, "shots"))).toBe(false);
    expect(readFileSync(join(folder, "scan.json"), "utf8")).not.toMatch(/"shot"|"noShot"/);
    expect(readFileSync(join(folder, "report.html"), "utf8")).not.toContain("<img");
  });

  it(
    "says near the top that the pictures are of signed-in pages, with --storage-state",
    { timeout: 120_000 },
    async () => {
      const state = join(mkdtempSync(join(tmpdir(), "a11y-genie-state-")), "state.json");
      made.push(state);
      writeFileSync(state, JSON.stringify({ cookies: [], origins: [] }));
      const folder = await scan(["--storage-state", state]);
      const line =
        "This report holds pictures of pages the scan saw signed in (--storage-state). Look at them before you share it.";
      const md = readFileSync(join(folder, "report.md"), "utf8");
      expect(md.split("\n").slice(0, 4)).toContain(`**${line}**`);
      const html = readFileSync(join(folder, "report.html"), "utf8");
      expect(html.indexOf(line)).toBeGreaterThan(0);
      expect(html.indexOf(line)).toBeLessThan(html.indexOf('<h2 id="summary">'));
    },
  );
});
