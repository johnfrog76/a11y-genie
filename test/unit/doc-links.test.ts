import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHECKLIST_ITEMS } from "../../src/checklist-items.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DOCS = join(ROOT, "docs");
const docFiles = readdirSync(DOCS).filter((name) => name.endsWith(".md"));
const readme = readFileSync(join(ROOT, "README.md"), "utf8");

/** The target of each markdown link in `text`, with any `#anchor` cut off. */
function linkTargets(text: string): string[] {
  const targets: string[] = [];
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = match[1] ?? "";
    if (/^(https?:|mailto:)/i.test(target)) continue;
    const path = target.split("#")[0] ?? "";
    if (path !== "") targets.push(path);
  }
  return targets;
}

describe("the docs' links", () => {
  it("has a docs folder to check", () => {
    expect(docFiles.length).toBeGreaterThan(0);
  });

  it.each(docFiles)("README.md links docs/%s", (name) => {
    expect(readme).toContain(`](docs/${name}`);
  });

  it.each(["README.md", ...docFiles.map((name) => `docs/${name}`)])(
    "every relative link in %s points to a file that exists",
    (file) => {
      const from = dirname(join(ROOT, file));
      const broken = linkTargets(readFileSync(join(ROOT, file), "utf8")).filter(
        (target) => !existsSync(resolve(from, target)),
      );
      expect(broken).toEqual([]);
    },
  );
});

describe("docs/JSON.md's checklist items", () => {
  const json = readFileSync(join(DOCS, "JSON.md"), "utf8");

  it.each(CHECKLIST_ITEMS.map((item) => [item.id, item] as const))(
    "lists %s with its question",
    (id, item) => {
      expect(json).toContain(`| \`${id}\` | ${item.question} | ${item.wcag.join(", ")} |`);
    },
  );
});
