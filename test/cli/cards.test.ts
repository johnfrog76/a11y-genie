import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SITES_NAMED } from "../../src/baseline.js";
import { cardsOf } from "../../src/cards.js";
import { SCANS_DIR_ENV } from "../../src/scans-folder.js";
import { builtCli } from "../helpers/built-cli.js";
import { stubShells } from "../helpers/stub-shell.js";
import { GOLDEN_DIR, readGolden, readGoldenRecord } from "../helpers/goldens.js";

// Runs the built command (npm test builds first), as a person would. `cards` needs no browser or network: it reads a
// scan.json and writes Markdown files beside it.
const cli = builtCli();

const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});
function fresh(): string {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-cards-"));
  made.push(folder);
  return folder;
}

/**
 * A scan folder holding the golden `page`'s scan.json, at `<root>/<site>/<time>/`. With `origin`, the record says it
 * is of that origin (the goldens all say `http://127.0.0.1:0000`).
 */
function scanFolder(
  page: string,
  root = fresh(),
  site = "http_127.0.0.1-4173",
  time = "2026-11-19T20-14-03Z",
  origin?: string,
): string {
  const folder = join(root, site, time);
  mkdirSync(folder, { recursive: true });
  const record = JSON.parse(readGolden(page, "scan.json")) as { target: { origin: string } };
  if (origin !== undefined) record.target.origin = origin;
  writeFileSync(join(folder, "scan.json"), JSON.stringify(record));
  return folder;
}

/** A PATH with no PowerShell on it, so no run looks for the machine's own ToolKit. */
const NO_SHELLS = fresh();

function run(
  args: string[],
  scans: string = fresh(),
  path: string = NO_SHELLS,
): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [cli, "cards", ...args], {
    encoding: "utf8",
    env: { ...process.env, [SCANS_DIR_ENV]: scans, PATH: path },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function expectRefusal(r: ReturnType<typeof run>, error: RegExp): void {
  expect(r.status).toBe(2);
  expect(r.stdout).toBe("");
  const lines = r.stderr.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(/^Error: /);
  expect(lines[0]).toMatch(error);
  expect(lines[1]).toMatch(/^Hint: /);
}

describe("a11y-genie cards <scan>", () => {
  it("writes the golden cards into the scan folder, worst first, and says so", () => {
    const folder = scanFolder("impact-mix");
    const r = run([folder]);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    const cards = cardsOf(readGoldenRecord("impact-mix"));
    expect(readdirSync(join(folder, "cards")).sort()).toEqual(cards.map((c) => c.file).sort());
    for (const card of cards) {
      expect(readFileSync(join(folder, "cards", card.file), "utf8")).toBe(
        readFileSync(`${GOLDEN_DIR}impact-mix/cards/${card.file}`, "utf8"),
      );
    }
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines[0]).toBe(`Wrote 4 cards in ${join(folder, "cards")}, worst first:`);
    expect(lines.slice(1, -1)).toEqual(cards.map((c) => `${c.type}: ${c.title} (${c.file})`));
    expect(lines.at(-1)).toMatch(/^ToolKit: /);
  });

  it("takes the scan.json itself, and writes the same cards again on a second run", () => {
    const folder = scanFolder("states");
    expect(run([join(folder, "scan.json")]).status).toBe(0);
    const first = readdirSync(join(folder, "cards")).map((f) =>
      readFileSync(join(folder, "cards", f), "utf8"),
    );
    expect(run([folder]).status).toBe(0);
    const again = readdirSync(join(folder, "cards")).map((f) =>
      readFileSync(join(folder, "cards", f), "utf8"),
    );
    expect(again).toEqual(first);
    expect(first).toHaveLength(2);
  });

  it("writes no card for a scan with no findings, and says so", () => {
    const folder = scanFolder("clean");
    const r = run([folder]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(`The scan has no open findings, so there is no card to write: ${folder}\n`);
    expect(existsSync(join(folder, "cards"))).toBe(false);
  });

  it("refuses a scan.json it cannot read as one, and writes nothing", () => {
    const folder = join(fresh(), "scan");
    mkdirSync(folder);
    writeFileSync(join(folder, "scan.json"), "{ not json");
    expectRefusal(run([folder]), /^Error: the scan is not a scan\.json: .* is not JSON\.$/);
    expect(existsSync(join(folder, "cards"))).toBe(false);
    expectRefusal(run([join(fresh(), "missing")]), /^Error: the scan cannot be read: .*\(ENOENT\)$/);
    const bad = JSON.parse(readGolden("impact-mix", "scan.json")) as { findings: { impact: string }[] };
    (bad.findings[0] as { impact: string }).impact = "severe";
    writeFileSync(join(folder, "scan.json"), JSON.stringify(bad));
    expectRefusal(run([folder]), /does not match schema\/scan-1\.json at/);
    expect(existsSync(join(folder, "cards"))).toBe(false);
  });

  it("refuses a second argument and an unknown flag", () => {
    expectRefusal(run(["a", "b"]), /^Error: cards takes one scan folder, and got more: "b"$/);
    expectRefusal(run(["--nope"]), /^Error: Unknown option '--nope'/);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "refuses a scan folder it cannot write to, and writes nothing",
    () => {
      const folder = scanFolder("contrast");
      chmodSync(folder, 0o500);
      try {
        expectRefusal(run([folder]), /^Error: cannot write the cards in .*cards: EACCES$/);
      } finally {
        chmodSync(folder, 0o700);
      }
      expect(existsSync(join(folder, "cards"))).toBe(false);
    },
  );
});

describe.runIf(process.platform !== "win32")("a11y-genie cards, and the ToolKit line", () => {
  it("ends with the ToolKit line once the cards are written", () => {
    const r = run([scanFolder("impact-mix")]);
    expect(r.status).toBe(0);
    expect(r.stdout.trimEnd().split("\n").at(-1)).toBe("ToolKit: not found (no PowerShell on the PATH).");
  });

  it("says what the probe found", () => {
    const stub = stubShells({ pwsh: { found: '{"prefix":"tk","space":"widget","spaces":["widget"]}' } });
    const r = run([scanFolder("impact-mix")], fresh(), stub.dir);
    expect(r.status).toBe(0);
    expect(r.stdout.trimEnd().split("\n").at(-1)).toBe(
      "ToolKit: found, tkNewPrompt in the Space 'widget'. Add --toolkit to file these cards there.",
    );
    expect(stub.calls("pwsh")).toHaveLength(1);
  });

  it("prints a Space's name as one line, with no escapes", () => {
    const stub = stubShells({ pwsh: { found: JSON.stringify({ space: "a\u001b[31mb\nc" }) } });
    const r = run([scanFolder("impact-mix")], fresh(), stub.dir);
    const last = r.stdout.trimEnd().split("\n").at(-1) ?? "";
    expect(last).toMatch(/^ToolKit: found, tkNewPrompt in the Space 'a/);
    expect(last).not.toContain("\u001b");
  });

  it("does not look under --offline", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    const r = run([scanFolder("impact-mix"), "--offline"], fresh(), stub.dir);
    expect(r.status).toBe(0);
    expect(r.stdout.trimEnd().split("\n").at(-1)).toBe("ToolKit: not looked for under --offline.");
    expect(stub.calls("pwsh")).toHaveLength(0);
  });

  it("does not look when there is no card to write", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    const r = run([scanFolder("clean")], fresh(), stub.dir);
    expect(r.status).toBe(0);
    expect(r.stdout).not.toMatch(/ToolKit/);
    expect(stub.calls("pwsh")).toHaveLength(0);
  });

  it("does not look when the run is refused", () => {
    const stub = stubShells({ pwsh: { absent: true } });
    expect(run(["a", "b"], fresh(), stub.dir).status).toBe(2);
    expect(stub.calls("pwsh")).toHaveLength(0);
  });
});

describe("a11y-genie cards, with no <scan>", () => {
  it("reads the latest scan of the only site in the scans folder", () => {
    const root = fresh();
    scanFolder("contrast", root, "http_127.0.0.1-4173", "2026-11-19T20-14-03Z");
    const latest = scanFolder("states", root, "http_127.0.0.1-4173", "2026-11-19T20-14-03Z-2");
    mkdirSync(join(root, "http_127.0.0.1-4173", "not-a-scan"));
    // A folder with no scan in it is not a site.
    mkdirSync(join(root, "empty-site"));
    const r = run([], root);
    expect(r.status).toBe(0);
    expect(readdirSync(join(latest, "cards")).sort()).toEqual(
      cardsOf(readGoldenRecord("states"))
        .map((c) => c.file)
        .sort(),
    );
  });

  it("refuses when the scans folder holds more than one site, and the hint lists them", () => {
    const root = fresh();
    scanFolder("contrast", root, "http_localhost-5173", undefined, "http://localhost:5173");
    const other = scanFolder("states", root, "http_127.0.0.1-4173", undefined, "http://127.0.0.1:4173");
    const r = run([], root);
    expectRefusal(
      r,
      /^Error: the scans folder holds scans of 2 sites, so cards cannot tell which one to read\.$/,
    );
    expect(r.stderr).toContain(
      `Hint: name one with --site <origin>, or give the scan folder to read, such as a11y-genie cards "${other}".`,
    );
    expect(r.stderr).toContain("The sites: http://127.0.0.1:4173, http://localhost:5173.");
    expect(existsSync(join(other, "cards"))).toBe(false);
  });

  it("reads a site's folder of the old name, from before issue #162, only when no folder of the new name is of that site", () => {
    const root = fresh();
    // The same site scanned before and after the folder's name changed is one site, and the new folder is read.
    scanFolder("contrast", root, "127.0.0.1-4173", "2026-11-19T20-14-09Z", "http://127.0.0.1:4173");
    const latest = scanFolder(
      "states",
      root,
      "http_127.0.0.1-4173",
      "2026-11-19T20-14-03Z",
      "http://127.0.0.1:4173",
    );
    expect(run([], root).status).toBe(0);
    expect(existsSync(join(latest, "cards"))).toBe(true);
    // With only the old name, its scan is read.
    const oldRoot = fresh();
    const old = scanFolder("contrast", oldRoot, "127.0.0.1-4173");
    expect(run([], oldRoot).status).toBe(0);
    expect(existsSync(join(old, "cards"))).toBe(true);
  });

  // #272: an old-name folder of another site is a site of its own, so the default refuses as it says it does.
  it("counts an old-name folder of another site as a site, and refuses", () => {
    const root = fresh();
    const old = scanFolder(
      "contrast",
      root,
      "127.0.0.1-4199",
      "2026-11-19T20-14-09Z",
      "http://127.0.0.1:4199",
    );
    const current = scanFolder(
      "states",
      root,
      "http_127.0.0.1-5173",
      "2026-11-19T20-14-03Z",
      "http://127.0.0.1:5173",
    );
    const r = run([], root);
    expectRefusal(
      r,
      /^Error: the scans folder holds scans of 2 sites, so cards cannot tell which one to read\.$/,
    );
    expect(r.stderr).toContain("The sites: http://127.0.0.1:4199, http://127.0.0.1:5173.");
    expect(existsSync(join(old, "cards"))).toBe(false);
    expect(existsSync(join(current, "cards"))).toBe(false);
  });

  // #272: the same site is told by the new folder's scan.json; one that cannot be read drops no old folder on a guess.
  it("keeps every old-name folder counted when the new folder's scan.json cannot be read", () => {
    const root = fresh();
    scanFolder("contrast", root, "127.0.0.1-4173", "2026-11-19T20-14-09Z", "http://127.0.0.1:4173");
    const current = join(root, "http_127.0.0.1-4173", "2026-11-19T20-14-03Z");
    mkdirSync(current, { recursive: true });
    writeFileSync(join(current, "scan.json"), "not JSON");
    expectRefusal(
      run([], root),
      /^Error: the scans folder holds scans of 2 sites, so cards cannot tell which one to read\.$/,
    );
  });

  it(`names ${SITES_NAMED} sites in the hint, then counts the rest`, () => {
    const root = fresh();
    const sites = ["http_a-1", "http_b-2", "http_c-3", "http_d-4", "http_e-5"];
    for (const site of sites) {
      const [host, port] = site.slice("http_".length).split("-");
      scanFolder("contrast", root, site, undefined, `http://${host}:${port}`);
    }
    const r = run([], root);
    expectRefusal(
      r,
      /^Error: the scans folder holds scans of 5 sites, so cards cannot tell which one to read\.$/,
    );
    const named = sites
      .slice(0, SITES_NAMED)
      .map((site) => `http://${site.slice("http_".length).replace("-", ":")}`)
      .join(", ");
    expect(r.stderr).toContain(`The sites: ${named}, and ${sites.length - SITES_NAMED} more.`);
  });

  it("refuses when the scans folder holds no scan", () => {
    const root = fresh();
    expectRefusal(run([], root), /^Error: there is no scan in the scans folder for cards to read: /);
    expectRefusal(run([], join(root, "missing")), /^Error: there is no scan in the scans folder/);
  });
});

describe("a11y-genie cards --site", () => {
  it("reads the latest scan of the site it names, among several", () => {
    const root = fresh();
    scanFolder("contrast", root, "http_localhost-5173", "2026-11-19T20-14-03Z", "http://localhost:5173");
    const latest = scanFolder(
      "states",
      root,
      "http_localhost-5173",
      "2026-11-19T20-14-09Z",
      "http://localhost:5173",
    );
    const other = scanFolder("impact-mix", root, "http_127.0.0.1-4173", undefined, "http://127.0.0.1:4173");
    const r = run(["--site", "http://localhost:5173/"], root);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(existsSync(join(latest, "cards"))).toBe(true);
    expect(existsSync(join(other, "cards"))).toBe(false);
  });

  it("reads a scan of the old folder name only when it says it is of that origin", () => {
    const root = fresh();
    const https = scanFolder("contrast", root, "localhost-5173", undefined, "https://localhost:5173");
    expectRefusal(
      run(["--site", "http://localhost:5173"], root),
      /^Error: there is no scan of http:\/\/localhost:5173 /,
    );
    expect(existsSync(join(https, "cards"))).toBe(false);
    expect(run(["--site", "https://localhost:5173"], root).status).toBe(0);
    expect(existsSync(join(https, "cards"))).toBe(true);
  });

  it("refuses a site with no scan, and lists the sites there are", () => {
    const root = fresh();
    scanFolder("contrast", root, "http_localhost-5173", undefined, "http://localhost:5173");
    const r = run(["--site", "http://example.com"], root);
    expectRefusal(
      r,
      /^Error: there is no scan of http:\/\/example\.com in the scans folder for cards to read\.$/,
    );
    expect(r.stderr).toContain("Hint: the sites with scans: http://localhost:5173.");
    expectRefusal(run(["--site", "http://example.com"], fresh()), /^Error: there is no scan of /);
  });

  it("refuses a value that is not an origin, and a scan folder with it", () => {
    const folder = scanFolder("contrast");
    expectRefusal(
      run(["--site", "localhost:5173"]),
      /^Error: --site is a site's origin, such as http:\/\/localhost:5173, and got: "localhost:5173"$/,
    );
    expectRefusal(run(["--site", "file:///etc"]), /^Error: --site is a site's origin/);
    expectRefusal(
      run([folder, "--site", "http://localhost:5173"]),
      /^Error: cards takes a scan folder or --site, and got both\.$/,
    );
    expect(existsSync(join(folder, "cards"))).toBe(false);
  });
});

describe("a11y-genie --help", () => {
  it("lists cards with the commands that work", () => {
    const help = spawnSync(process.execPath, [cli, "--help"], { encoding: "utf8" }).stdout;
    expect(help.indexOf("  a11y-genie cards [<scan>")).toBeGreaterThan(0);
    expect(help.indexOf("\n  cards      ")).toBeGreaterThan(0);
  });
});
