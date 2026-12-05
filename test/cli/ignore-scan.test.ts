import { channelArgs } from "../helpers/test-browser.js";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IGNORED_FILE } from "../../src/ignored-ledger.js";
import { originKey } from "../../src/scans-folder.js";
import { NO_IGNORES_LINE } from "../../src/report.js";
import type { ScanRecord } from "../../src/scan-record.js";
import { testBrowserIsInstalled } from "../helpers/browser-guard.js";
import { builtCli } from "../helpers/built-cli.js";
import { startFixtureServer, type FixtureServer } from "../helpers/fixture-server.js";

// A site's ignored.json, read by scan and check as a person runs them: an ignored finding never changes the exit and
// is listed under Ignored, in a scan and in a check.
const cli = builtCli();
const hasBrowser = await testBrowserIsInstalled();

function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...channelArgs(args, {})], { env: process.env });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

describe.skipIf(!hasBrowser)(
  "ignores in a scan and a check (skipped where the test browser is not installed)",
  () => {
    let server: FixtureServer;
    const made: string[] = [];
    beforeAll(async () => {
      server = await startFixtureServer();
    });
    afterAll(async () => {
      await server.close();
      for (const folder of made) rmSync(folder, { recursive: true, force: true });
    });

    /** A fresh --out folder whose site folder holds an ignored.json of `ids`. */
    function out(ids: string[]): { root: string; latest: () => string } {
      const root = mkdtempSync(join(tmpdir(), "a11y-genie-ignore-scan-"));
      made.push(root);
      const site = join(root, originKey(server.origin));
      mkdirSync(site, { recursive: true });
      const ignored = ids.map((id) => ({ id, reason: "set aside in a test", date: "2026-11-19", scan: "x" }));
      writeFileSync(
        join(site, IGNORED_FILE),
        JSON.stringify({ kind: "a11y-genie-ignored", version: 1, ignored }),
      );
      return {
        root,
        latest: () =>
          join(
            site,
            readdirSync(site)
              .filter((n) => /^\d{4}-/.test(n))
              .sort()
              .at(-1) ?? "",
          ),
      };
    }

    const read = (folder: string): ScanRecord =>
      JSON.parse(readFileSync(join(folder, "scan.json"), "utf8")) as ScanRecord;

    it(
      "never lets an ignored finding change the exit, and lists it under Ignored",
      { timeout: 120_000 },
      async () => {
        const first = out([]);
        expect((await run(["scan", server.url("icon-button.html"), "--out", first.root])).status).toBe(1);
        const ids = read(first.latest()).findings.map((f) => f.id);
        expect(ids.length).toBeGreaterThan(0);

        const ignoring = out(ids);
        const r = await run(["scan", server.url("icon-button.html"), "--out", ignoring.root]);
        expect(r.stderr).not.toMatch(/^Error/m);
        expect(r.status).toBe(0);
        const record = read(ignoring.latest());
        expect(record.findings).toEqual([]);
        expect(record.ignored.map((i) => i.id)).toEqual(ids);
        expect(readFileSync(join(ignoring.latest(), "report.md"), "utf8")).toContain("## Ignored");
      },
    );

    it(
      "never fails a check on an ignored finding, and lists it under Ignored",
      { timeout: 180_000 },
      async () => {
        const site = out([]);
        expect((await run(["scan", server.url("icon-button.html"), "--out", site.root])).status).toBe(1);
        const baseline = site.latest();
        const ids = read(baseline).findings.map((f) => f.id);
        // Ignored after the baseline: the check takes them out of both scans, so none is new, still open or fixed. (One
        // the baseline had and the check no longer finds reads as fixed: test/unit/ignores.test.ts, fixedIgnores.)
        writeFileSync(
          join(baseline, "..", IGNORED_FILE),
          JSON.stringify({
            kind: "a11y-genie-ignored",
            version: 1,
            ignored: ids.map((id) => ({ id, reason: "r", date: "2026-11-19", scan: "x" })),
          }),
        );
        const r = await run([
          "check",
          "--baseline",
          baseline,
          server.url("icon-button.html"),
          "--out",
          site.root,
        ]);
        expect(r.status).toBe(0);
        const record = read(site.latest());
        expect(record.summary.new).toBe(0);
        expect(record.summary.still).toBe(0);
        expect(record.findings).toEqual([]);
        expect(record.ignored.map((i) => i.id)).toEqual(ids);
      },
    );

    it(
      "reads no ignores in a scan with --no-ignores: every finding counts, and the record and report say so",
      { timeout: 180_000 },
      async () => {
        const first = out([]);
        expect((await run(["scan", server.url("icon-button.html"), "--out", first.root])).status).toBe(1);
        const ids = read(first.latest()).findings.map((f) => f.id);

        const ignoring = out(ids);
        const plain = await run(["scan", server.url("icon-button.html"), "--out", ignoring.root]);
        expect(plain.status).toBe(0);
        const plainRecord = read(ignoring.latest());
        expect(plainRecord.ignored.map((i) => i.id)).toEqual(ids);
        expect(plainRecord.options?.noIgnores).toBeUndefined();
        expect(readFileSync(join(ignoring.latest(), "report.md"), "utf8")).not.toContain("--no-ignores");

        const r = await run(["scan", server.url("icon-button.html"), "--no-ignores", "--out", ignoring.root]);
        expect(r.status).toBe(1);
        expect(r.stderr + r.stdout).toContain(NO_IGNORES_LINE);
        const record = read(ignoring.latest());
        expect(record.options?.noIgnores).toBe(true);
        expect(record.ignored).toEqual([]);
        expect(record.findings.map((f) => f.id)).toEqual(ids);
        expect(readFileSync(join(ignoring.latest(), "report.md"), "utf8")).toContain(
          `**${NO_IGNORES_LINE}**`,
        );
        expect(readFileSync(join(ignoring.latest(), "report.html"), "utf8")).toContain(NO_IGNORES_LINE);
      },
    );

    it(
      "fails a check with --no-ignores on a finding the ledger sets aside",
      { timeout: 240_000 },
      async () => {
        const site = out([]);
        expect((await run(["scan", server.url("icon-button.html"), "--out", site.root])).status).toBe(1);
        const ids = read(site.latest()).findings.map((f) => f.id);
        const ledger = join(site.latest(), "..", IGNORED_FILE);
        writeFileSync(
          ledger,
          JSON.stringify({
            kind: "a11y-genie-ignored",
            version: 1,
            ignored: ids.map((id) => ({ id, reason: "r", date: "2026-11-19", scan: "x" })),
          }),
        );
        // A baseline whose findings are all ignored holds none of them, so each is new when no ignore is read.
        expect((await run(["scan", server.url("icon-button.html"), "--out", site.root])).status).toBe(0);
        const baseline = site.latest();
        const args = ["check", "--baseline", baseline, server.url("icon-button.html"), "--out", site.root];
        expect((await run(args)).status).toBe(0);

        const r = await run([...args, "--no-ignores"]);
        expect(r.status).toBe(1);
        expect(r.stderr + r.stdout).toContain(NO_IGNORES_LINE);
        const record = read(site.latest());
        expect(record.options?.noIgnores).toBe(true);
        expect(record.ignored).toEqual([]);
        expect(record.summary.new).toBeGreaterThan(0);
      },
    );

    it(
      "does not read ignored.json at all with --no-ignores, so one that does not read is not refused",
      { timeout: 120_000 },
      async () => {
        const root = mkdtempSync(join(tmpdir(), "a11y-genie-ignore-scan-"));
        made.push(root);
        mkdirSync(join(root, originKey(server.origin)), { recursive: true });
        writeFileSync(join(root, originKey(server.origin), IGNORED_FILE), "{not json");
        const r = await run(["scan", server.url("icon-button.html"), "--no-ignores", "--out", root]);
        expect(r.status).toBe(1);
        expect(r.stderr).not.toMatch(/^Error/m);
      },
    );

    it(
      "refuses a scan when the site's ignored.json does not read, before scanning",
      { timeout: 60_000 },
      async () => {
        const root = mkdtempSync(join(tmpdir(), "a11y-genie-ignore-scan-"));
        made.push(root);
        mkdirSync(join(root, originKey(server.origin)), { recursive: true });
        writeFileSync(join(root, originKey(server.origin), IGNORED_FILE), "{not json");
        const r = await run(["scan", server.url("icon-button.html"), "--out", root]);
        expect(r.status).toBe(2);
        expect(r.stderr).toMatch(/^Error: ignored\.json is not JSON\.$/m);
      },
    );
  },
);
