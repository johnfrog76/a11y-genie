import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scanFolderName } from "../../src/scans-folder.js";

// Each file's `scan` is the form that file needs, and docs/JSON.md says which (#269): ignored.json and filed.json
// name the scan folder, checklist.json the scan's startedAt. No browser.

const json = readFileSync(new URL("../../docs/JSON.md", import.meta.url), "utf8");
const STARTED_AT = "2026-11-19T20:14:03Z";
const FOLDER = scanFolderName(STARTED_AT);

describe("the scan field in docs/JSON.md", () => {
  it("gives the folder's name as a scan folder is named from its startedAt", () => {
    expect(FOLDER).toBe("2026-11-19T20-14-03Z");
  });

  it("says ignored.json's and filed.json's scan is the folder's name", () => {
    const note = `This is the folder's name (\`${FOLDER}\`), not \`startedAt\`; checklist.json's \`scan\` is \`startedAt\`.`;
    expect(json.split(note)).toHaveLength(3);
  });

  it("says checklist.json's scan is the startedAt", () => {
    expect(json).toContain(`This is the scan's \`startedAt\` (\`${STARTED_AT}\`), not the folder's name.`);
  });
});
