import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { builtCli } from "../helpers/built-cli.js";

// Issue #159: Ctrl-C closes the browser while the scan is still waiting on it, and the scan's wait then fails.
// That failure reached the command's catch before the exit, which printed "something unexpected went wrong" and
// asked for a report. The fixture's cleanup makes its wait fail the same way, every time; the run must say
// nothing and exit with the signal's code.
builtCli();
const fixture = new URL("../fixtures/signal/failure-during-interrupt.mjs", import.meta.url).pathname;
const writeFixture = new URL("../fixtures/signal/write-after-interrupt.mjs", import.meta.url).pathname;
const goldenRecord = new URL("../goldens/impact-mix/scan.json", import.meta.url).pathname;

/** Runs a signal fixture until it is ready, sends it Ctrl-C, and returns its exit code and what it printed. */
async function interrupt(args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  try {
    let stdout = "";
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const exited = new Promise<number | null>((resolve) => child.on("close", (code) => resolve(code)));
    await new Promise<void>((resolve, reject) => {
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
        if (stdout.includes("ready\n")) resolve();
      });
      child.on("exit", () => reject(new Error(`the fixture ended before it was ready: ${stderr}`)));
    });
    child.kill("SIGINT");
    const code = await exited;
    return { code, stdout: stdout.replace("ready\n", ""), stderr };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
}

it.skipIf(process.platform === "win32")(
  "a failure the interrupt itself causes prints nothing, and the run exits with the signal's code (skipped on Windows, where a signal cannot be sent to a child)",
  async () => {
    const result = await interrupt([fixture]);
    expect(result.code).toBe(130);
    expect(result.stderr).toBe("");
  },
  15_000,
);

// Issue #301: closing the browser can end a page load without an error the run sees as one, so the run went on to
// write a scan folder, with that page *not scanned*, and print its lines, before it exited 130. Once a signal is being
// handled, scan, check and narrate write nothing and print nothing (writeScan stops them).
it.skipIf(process.platform === "win32")(
  "a run the interrupt lets go on writes no scan folder and prints nothing (skipped on Windows, where a signal cannot be sent to a child)",
  async () => {
    const scans = mkdtempSync(join(tmpdir(), "a11y-genie-interrupt-write-"));
    try {
      const result = await interrupt([writeFixture, scans, goldenRecord]);
      expect(result.code).toBe(130);
      expect(result.stdout).toBe("");
      expect(result.stderr).toBe("");
      expect(readdirSync(scans)).toEqual([]);
    } finally {
      rmSync(scans, { recursive: true, force: true });
    }
  },
  15_000,
);
