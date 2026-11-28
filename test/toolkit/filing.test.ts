import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cardsOf } from "../../src/cards.js";
import { type Asker, cardsCommand } from "../../src/cards-command.js";
import { LEDGER_FILE, readLedger } from "../../src/filed-ledger.js";
import { Refusal } from "../../src/refusal.js";
import { bound, encoded, readCreated, UNKNOWN_CARD } from "../../src/toolkit-file.js";
import { HANDOFF } from "../../src/toolkit-probe.js";
import { builtCli } from "../helpers/built-cli.js";
import { readGolden, readGoldenRecord } from "../helpers/goldens.js";
import { stubShells } from "../helpers/stub-shell.js";

// `cards --toolkit`, with stub shells on the PATH: sh scripts that record each call and answer as told, so no
// PowerShell starts and no ToolKit files anything. The Windows shells run in PR (b)'s Windows job.
const cli = builtCli();
const made: string[] = [];
afterAll(() => {
  for (const folder of made) rmSync(folder, { recursive: true, force: true });
});

function fresh(): string {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-filing-"));
  made.push(folder);
  return folder;
}

/** impact-mix's golden scan.json in a scan folder, `<site>/<time>/`, and the site folder that holds the ledger. */
function scan(page = "impact-mix", time = "2026-11-19T20-14-03Z"): { folder: string; site: string } {
  const site = join(fresh(), "http_127.0.0.1-4173");
  const folder = join(site, time);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "scan.json"), readGolden(page, "scan.json"));
  return { folder, site };
}

const FOUND = '{"prefix":"tk","space":"widget","spaces":["widget","docs"]}';
const CARDS = cardsOf(readGoldenRecord("impact-mix"));

function run(args: string[], path: string) {
  const r = spawnSync(process.execPath, [cli, "cards", ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: path },
  });
  return {
    status: r.status,
    stdout: r.stdout,
    stderr: r.stderr,
    last: r.stdout.trimEnd().split("\n").at(-1),
  };
}

function expectRefusal(r: ReturnType<typeof run>, error: RegExp, status = 2): void {
  expect(r.status).toBe(status);
  const lines = r.stderr.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(error);
  expect(lines[1]).toMatch(/^Hint: /);
}

const posix = process.platform !== "win32";

describe.runIf(posix)("cards --toolkit, with stub shells", () => {
  it("files each card worst first, one call each, and puts each on the ledger", () => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    const { folder, site } = scan();
    const r = run([folder, "--toolkit", "--yes"], stub.dir);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    const filings = stub.filings();
    expect(filings).toHaveLength(CARDS.length);
    filings.forEach((args, i) => {
      const card = CARDS[i]!;
      expect(args.slice(0, 6)).toEqual(["-NoProfile", "-NonInteractive", "-File", HANDOFF, "-Prefix", "tk"]);
      expect(args.slice(6)).toEqual([
        `-TitleBase64:${encoded(card.title)}`,
        `-Type:${card.type}`,
        `-DescriptionBase64:${encoded(card.body)}`,
      ]);
    });
    const ledger = readLedger(join(site, LEDGER_FILE));
    expect(ledger.map((e) => [e.id, e.card, e.space, e.scan])).toEqual(
      CARDS.map((c, i) => [c.id, `Bug F${i}`, "widget", "2026-11-19T20-14-03Z"]),
    );
    expect(r.last).toBe(
      `ToolKit: found, tkNewPrompt in the Space 'widget'; filed ${CARDS.length} cards (${CARDS.map((_, i) => `Bug F${i}`).join(", ")}).`,
    );
    expect(existsSync(join(folder, "cards", CARDS[0]!.file))).toBe(true);
  });

  it("files nothing already on the ledger for that Space, and says so; --refile files it again", () => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    const { folder } = scan();
    expect(run([folder, "--toolkit", "--yes"], stub.dir).status).toBe(0);
    const again = run([folder, "--toolkit", "--yes"], stub.dir);
    expect(again.status).toBe(0);
    expect(stub.filings()).toHaveLength(CARDS.length);
    expect(again.stdout).toContain(`Already filed: ${CARDS[0]!.title}, as Bug F0 on `);
    expect(again.stdout).toContain("; --refile to file it again.");
    expect(again.last).toBe(
      `ToolKit: found, tkNewPrompt in the Space 'widget'; nothing new to file; ${CARDS.length} cards already filed.`,
    );
    const refiled = run([folder, "--toolkit", "--yes", "--refile"], stub.dir);
    expect(refiled.status).toBe(0);
    expect(stub.filings()).toHaveLength(CARDS.length * 2);
  });

  it("keys the ledger by Space too: a card filed in one Space is filed in another", () => {
    const stub = stubShells({ pwsh: { found: '{"prefix":"tk","space":"docs","spaces":["widget","docs"]}' } });
    const { folder, site } = scan();
    writeFileSync(
      join(site, LEDGER_FILE),
      JSON.stringify({
        kind: "a11y-genie-filed",
        version: 1,
        filed: [{ id: CARDS[0]!.id, card: "Bug OLD1", space: "widget", scan: "x", date: "2026-11-19" }],
      }),
    );
    const r = run([folder, "--toolkit", "--yes", "--toolkit-space", "docs"], stub.dir);
    expect(r.status).toBe(0);
    expect(stub.filings()).toHaveLength(CARDS.length);
    expect(stub.env("pwsh").P20_ACTIVE_SPACE).toBe("docs");
  });

  it("stops at ToolKit's first refusal after cards were filed: exit 4, the filed ones on the ledger", () => {
    const stub = stubShells({ pwsh: { found: FOUND } }, [
      { created: "Bug K7M2" },
      { refuse: "the hub is read-only" },
    ]);
    const { folder, site } = scan();
    const r = run([folder, "--toolkit", "--yes"], stub.dir);
    expectRefusal(
      r,
      /^Error: ToolKit refused the card ".+" after 1 card was filed: the hub is read-only$/,
      4,
    );
    expect(stub.filings()).toHaveLength(2);
    expect(readLedger(join(site, LEDGER_FILE)).map((e) => e.card)).toEqual(["Bug K7M2"]);
    expect(r.last).toBe("ToolKit: found, tkNewPrompt in the Space 'widget'; filed 1 card (Bug K7M2).");
  });

  it("exits 2 when ToolKit refuses the first card: nothing filed, the cards written", () => {
    const stub = stubShells({ pwsh: { found: FOUND } }, [{ refuse: "no such Space" }]);
    const { folder, site } = scan();
    const r = run([folder, "--toolkit", "--yes"], stub.dir);
    expectRefusal(r, /^Error: ToolKit refused the card ".+": no such Space$/);
    expect(r.stderr).toContain("Hint: nothing was filed.");
    expect(existsSync(join(site, LEDGER_FILE))).toBe(false);
    expect(existsSync(join(folder, "cards", CARDS[0]!.file))).toBe(true);
  });

  it("exits 3 when ToolKit fails, keeping what was filed on the ledger", () => {
    const stub = stubShells({ pwsh: { found: FOUND } }, [{ created: "Bug K7M2" }, { fail: "disk full" }]);
    const { folder, site } = scan();
    const r = run([folder, "--toolkit", "--yes"], stub.dir);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('ToolKit could not file the card "');
    expect(r.stderr).toContain("disk full");
    expect(readLedger(join(site, LEDGER_FILE)).map((e) => e.card)).toEqual(["Bug K7M2"]);
  });

  it("files a card whose line it cannot read, with its id unknown", () => {
    const stub = stubShells({ pwsh: { found: FOUND } }, [{ silent: true }]);
    const { folder, site } = scan();
    expect(run([folder, "--toolkit", "--yes"], stub.dir).status).toBe(0);
    expect(readLedger(join(site, LEDGER_FILE))[0]!.card).toBe(UNKNOWN_CARD);
  });

  describe("refuses before anything is written", () => {
    function refusedWithNothing(args: string[], path: string, error: RegExp): void {
      const { folder, site } = scan();
      const r = run([folder, ...args], path);
      expectRefusal(r, error);
      expect(r.stdout).toBe("");
      expect(existsSync(join(folder, "cards"))).toBe(false);
      expect(existsSync(join(site, LEDGER_FILE))).toBe(false);
    }
    const found = (): string => stubShells({ pwsh: { found: FOUND } }).dir;

    it.each(["--yes", "--refile", "--toolkit-prefix=tk", "--toolkit-space=widget"])(
      "%s without --toolkit",
      (flag) => {
        refusedWithNothing([flag], found(), /^Error: --[a-z-]+ goes with --toolkit, which was not given\.$/);
      },
    );

    it("--toolkit with --offline", () => {
      refusedWithNothing(
        ["--toolkit", "--offline", "--yes"],
        found(),
        /^Error: --toolkit files the cards through ToolKit/,
      );
    });

    it("a prefix or a Space that is not a name", () => {
      refusedWithNothing(
        ["--toolkit", "--yes", "--toolkit-prefix", "t k"],
        found(),
        /^Error: --toolkit-prefix is /,
      );
      refusedWithNothing(
        ["--toolkit", "--yes", "--toolkit-space", "../x"],
        found(),
        /^Error: --toolkit-space is /,
      );
    });

    it("no ToolKit", () => {
      refusedWithNothing(
        ["--toolkit", "--yes"],
        stubShells({ pwsh: { absent: true } }).dir,
        /^Error: --toolkit needs ToolKit, and it was not found \(tkNewPrompt does not resolve in pwsh\)\.$/,
      );
    });

    it("a Space ToolKit does not confirm, and a ToolKit that names no Space", () => {
      refusedWithNothing(
        ["--toolkit", "--yes", "--toolkit-space", "nosuch"],
        found(),
        /^Error: ToolKit does not confirm the Space 'nosuch': it declares widget, docs\.$/,
      );
      refusedWithNothing(
        ["--toolkit", "--yes"],
        stubShells({ pwsh: { found: '{"prefix":"tk"}' } }).dir,
        /^Error: ToolKit did not say which Space it files in\.$/,
      );
    });

    it("no terminal to ask on, and no --yes", () => {
      refusedWithNothing(
        ["--toolkit"],
        found(),
        /^Error: --toolkit asks before it files, and there is no terminal/,
      );
    });

    it("a ledger that does not read", () => {
      const { folder, site } = scan();
      writeFileSync(join(site, LEDGER_FILE), "{not json");
      const r = run([folder, "--toolkit", "--yes"], found());
      expectRefusal(r, /^Error: filed\.json is not JSON\.$/);
      expect(existsSync(join(folder, "cards"))).toBe(false);
      expect(readFileSync(join(site, LEDGER_FILE), "utf8")).toBe("{not json");
    });
  });
});

describe("the hand-off's arguments", () => {
  it("sends the title and body as base64, so PowerShell's parser never reads them (#252)", () => {
    for (const value of ["$true", "$false", "", "-Probe", "ünïcödé ✓\nline two"]) {
      const token = encoded(value);
      expect(token).toMatch(/^x[A-Za-z0-9+/=]*$/);
      expect(Buffer.from(token.slice(1), "base64").toString("utf8")).toBe(value);
    }
  });

  it("binds each value to its parameter as one token, so a value can never read as a parameter", () => {
    for (const value of ["-Probe", "--", "-x: y", 'a "quoted" title; $(rm -rf /)\nline two', "`$env:HOME`"]) {
      expect(bound("Title", value)).toEqual([`-Title:${value}`]);
    }
    expect(bound("Title", "")).toEqual(["-Title", ""]);
  });

  it("reads ToolKit's card from its success line, and leaves it unknown when the line does not match", () => {
    expect(readCreated("[+] Created Bug-x.prompt.md in backlog/ -- Bug K7M2, offline.\n")).toBe("Bug K7M2");
    expect(
      readCreated("\u001b[32m[+] Created a b.md in C:\\hub/backlog/ -- Task 9QX1, offline.\u001b[0m\r\n"),
    ).toBe("Task 9QX1");
    expect(readCreated("Created something")).toBe(UNKNOWN_CARD);
  });
});

describe.runIf(posix)("the one question, asked in the run", () => {
  let path: string | undefined;
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    path = process.env.PATH;
    log = vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    process.env.PATH = path;
    log.mockRestore();
  });

  function ask(answer: string): { asked: string[]; asker: Asker } {
    const asked: string[] = [];
    return { asked, asker: { canAsk: true, ask: (q) => (asked.push(q), answer) } };
  }

  it("asks once, naming the count and the Space, and files on yes", () => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    process.env.PATH = stub.dir;
    const { asked, asker } = ask("y");
    cardsCommand([scan().folder, "--toolkit"], "hint", asker);
    expect(asked).toEqual([`File ${CARDS.length} cards in ToolKit, in the Space 'widget'? [y/N] `]);
    expect(stub.filings()).toHaveLength(CARDS.length);
  });

  it.each(["", "n", "no", "maybe"])("files nothing on %j, and says so", (answer) => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    process.env.PATH = stub.dir;
    cardsCommand([scan().folder, "--toolkit"], "hint", ask(answer).asker);
    expect(stub.filings()).toHaveLength(0);
    expect(log.mock.calls.at(-1)?.[0]).toBe(
      "ToolKit: found, tkNewPrompt in the Space 'widget'; nothing filed.",
    );
  });

  it("asks nothing when everything is already filed", () => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    process.env.PATH = stub.dir;
    const { folder } = scan();
    cardsCommand([folder, "--toolkit", "--yes"], "hint", ask("n").asker);
    const { asked, asker } = ask("y");
    cardsCommand([folder, "--toolkit"], "hint", asker);
    expect(asked).toEqual([]);
  });

  it("refuses when it cannot ask, before writing", () => {
    const stub = stubShells({ pwsh: { found: FOUND } });
    process.env.PATH = stub.dir;
    const { folder } = scan();
    expect(() => cardsCommand([folder, "--toolkit"], "hint", { canAsk: false, ask: () => "y" })).toThrow(
      Refusal,
    );
    expect(existsSync(join(folder, "cards"))).toBe(false);
  });
});
