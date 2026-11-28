import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileCard } from "../../src/toolkit-file.js";
import { confirmsSpace, probeToolkit } from "../../src/toolkit-probe.js";

// A real ToolKit, when A11Y_GENIE_TOOLKIT names a checkout of it; skipped by name otherwise, and on CI, which has
// none. It must never file in anyone's real hub, so, as ToolKit's own suites do:
// - its module is loaded from the checkout alone, with -ModuleRoot set inside the shell;
// - PROMPTS_ROOT points the shell at a fresh, empty hub that declares one Space, `test`, and P20_ACTIVE_SPACE
//   names it, in the child shell only;
// - P20_TEST_RUN is set and every TEAMS_WEBHOOK_* is left out.
// ToolKit's -Title form makes no network call. It reads the git origin of the folder the shell runs in (A11y
// Genie's own package folder) to name the repository on the card, and appends one line to a gitignored
// usage log in the checkout it was loaded from. The temp hub is never a git repository, so nothing commits.
const checkout = process.env.A11Y_GENIE_TOOLKIT;

describe.runIf(checkout !== undefined && checkout !== "")(
  "a real ToolKit, named by A11Y_GENIE_TOOLKIT",
  () => {
    it("files one card in a throwaway hub's Space, and A11y Genie reads its id", { timeout: 180_000 }, () => {
      const hub = mkdtempSync(join(tmpdir(), "a11y-genie-hub-"));
      writeFileSync(
        join(hub, "hub.json"),
        JSON.stringify({
          hub: 1,
          orgs: [
            {
              slug: "test",
              name: "A11y Genie test",
              status: "local",
              example: true,
              orgType: "portfolio",
              org: "https://dev.azure.com/YOUR-ADO-ORG",
              tenant: "",
              promptsFolder: "test",
              projects: [{ name: "YourProject", repo: "your-repo", defaultBranch: "main" }],
            },
          ],
        }),
      );
      const own = Object.entries(process.env).filter(
        ([key]) => !key.toUpperCase().startsWith("TEAMS_WEBHOOK_"),
      );
      const env = { ...Object.fromEntries(own), PROMPTS_ROOT: hub, P20_TEST_RUN: "1" };
      const options = { env, space: "test", moduleRoot: checkout as string };

      const state = probeToolkit(options);
      expect(state.state).toBe("found");
      expect(confirmsSpace(state, "test")).toBe(true);
      if (state.state !== "found") return;

      const title = 'A11y Genie real test: "quotes", $true and a; semicolon';
      const result = fileCard(
        state,
        { title, type: "Bug", body: "Filed by A11y Genie's real-ToolKit test.\nline two" },
        options,
      );
      expect(result.status).toBe("filed");
      expect(result.status === "filed" ? result.card : "").toMatch(/^Bug [A-Za-z0-9]+$/);

      // ToolKit puts a Bug in the Space's current/ folder and a Task in its backlog/; either way, one card file.
      const files = ["current", "backlog"].flatMap((folder) => {
        const dir = join(hub, "test", folder);
        try {
          return readdirSync(dir)
            .filter((name) => name.endsWith(".prompt.md"))
            .map((name) => join(dir, name));
        } catch {
          return [];
        }
      });
      expect(files).toHaveLength(1);
      const id = result.status === "filed" ? result.card.split(" ")[1] : "";
      expect(files[0]).toContain(id);
      expect(readFileSync(files[0] ?? "", "utf8")).toContain(title);
    });
  },
);
