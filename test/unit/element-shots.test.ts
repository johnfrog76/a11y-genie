import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHOT_LIMITS, shotPath, shotReader } from "../../src/element-shots.js";
import { GOLDEN_SHOT_PNG } from "../helpers/goldens.js";

describe("a stored scan's shots, read back as untrusted files", () => {
  const folder = mkdtempSync(join(tmpdir(), "a11y-genie-shot-reader-"));
  mkdirSync(join(folder, "shots"));
  const good = shotPath(GOLDEN_SHOT_PNG);
  writeFileSync(join(folder, good), GOLDEN_SHOT_PNG);
  writeFileSync(join(folder, "shots", "aaaaaaaaaaaaaaaa.png"), "not a png at all");
  writeFileSync(
    join(folder, "shots", "bbbbbbbbbbbbbbbb.png"),
    Buffer.concat([GOLDEN_SHOT_PNG, Buffer.alloc(SHOT_LIMITS.maxBytes)]),
  );
  const read = shotReader(folder);

  it("reads a PNG at a path of the shape this tool writes", () => {
    expect(good).toMatch(/^shots\/[0-9a-f]{16}\.png$/);
    expect(read(good)).toEqual(GOLDEN_SHOT_PNG);
  });

  it("reads nothing else: another path, a file that is not a PNG, one too big, one missing", () => {
    expect(read("../scan.json")).toBeUndefined();
    expect(read("shots/../../etc/passwd")).toBeUndefined();
    expect(read("shots/aaaaaaaaaaaaaaaa.png")).toBeUndefined();
    expect(read("shots/bbbbbbbbbbbbbbbb.png")).toBeUndefined();
    expect(read("shots/cccccccccccccccc.png")).toBeUndefined();
  });
});
