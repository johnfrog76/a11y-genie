/**
 * Element shots: a picture of each of a finding's first few elements as the scan saw it, padded on each side, for
 * report.html. Taken in the state's own page, right after axe-core read it, and kept in memory until the scan folder
 * is written (`shots/<hash>.png`); `scan.json` records only the file's path, or why there is no picture.
 *
 * A shot is pixels the browser drew, never bytes the page supplied. There is none for the page itself (`html` or
 * `body`), for an element larger than SHOT_LIMITS allow, for one inside a frame, or for one the page no longer shows.
 */

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import type { AxeTarget, Finding, FindingElement } from "./finding.js";

/** How many elements of one finding get a shot; the design's "at most three per finding". */
export const SHOTS_PER_FINDING = 3;

export const SHOT_LIMITS = {
  /** How far past the element's box the shot reaches, in CSS pixels. */
  padPx: 8,
  /**
   * The tallest element that gets one; a taller one is most of a page, and its picture says nothing. Any width up to
   * the window's is pictured: a paragraph or a heading spans the page, and a wide strip of it is what a fixer needs.
   */
  maxHeight: 800,
  /** The largest PNG kept; a bigger one is taken again at a lower scale, then dropped. */
  maxBytes: 200 * 1024,
} as const;

/** Why an element has no picture. */
export type NoShot = "page" | "too-tall" | "too-big" | "in-frame" | "not-shown";

export type ShotResult = { png: Buffer } | { none: NoShot };

/** The shots of one state, by finding id and the element's selector. */
export type StateShots = Map<string, ShotResult>;

export const shotKey = (findingId: string, selector: string): string => `${findingId}\u0000${selector}`;

/** Where a shot is written in the scan folder: named by its bytes, so the same picture is written once. */
export function shotPath(png: Buffer): string {
  return `shots/${createHash("sha256").update(png).digest("hex").slice(0, 16)}.png`;
}

/** The folder of a scan the shots are written in. */
export const SHOTS_DIR = "shots";

/** The bytes of a shot, carried on a record's element until the folder is written; JSON.stringify leaves it out. */
export const SHOT_PNG: unique symbol = Symbol("shot png");

/** A locator for an element axe-core named, or the reason there is none: open shadow roots yes, frames no. */
function locate(page: Page, target: AxeTarget) {
  if (target.length !== 1) return "in-frame" as const;
  const [only] = target;
  const parts = typeof only === "string" ? [only] : (only ?? []);
  if (parts.length === 0) return "not-shown" as const;
  let locator = page.locator(parts[0] as string);
  for (const part of parts.slice(1)) locator = locator.locator(part);
  return locator.first();
}

async function shotOf(page: Page, element: FindingElement): Promise<ShotResult> {
  if (/^\s*<(html|body)\b/i.test(element.html)) return { none: "page" };
  const locator = locate(page, element.target);
  if (typeof locator === "string") return { none: locator };
  const box = await locator.boundingBox({ timeout: 2_000 }).catch(() => null);
  if (box === null || box.width === 0 || box.height === 0) return { none: "not-shown" };
  const window = page.viewportSize()?.width ?? 1280;
  if (box.height > SHOT_LIMITS.maxHeight) return { none: "too-tall" };
  // A wider element is cut at the window's edge, so its picture is what a person could see.
  const width = Math.min(box.width, window);
  const pad = SHOT_LIMITS.padPx;
  const clip = {
    x: Math.max(0, box.x - pad),
    y: Math.max(0, box.y - pad),
    width: Math.min(width + 2 * pad, window - Math.max(0, box.x - pad)),
    height: box.height + 2 * pad,
  };
  for (const scale of ["device", "css"] as const) {
    const png = await page
      .screenshot({ clip, fullPage: true, scale, animations: "disabled", caret: "hide", timeout: 5_000 })
      .catch(() => null);
    if (png === null) return { none: "not-shown" };
    if (png.length <= SHOT_LIMITS.maxBytes) return { png };
  }
  return { none: "too-big" };
}

/** The shots of a state's findings: the first SHOTS_PER_FINDING elements of each, in the page as it is now. */
export async function takeShots(page: Page, findings: readonly Finding[]): Promise<StateShots> {
  const shots: StateShots = new Map();
  for (const finding of findings) {
    for (const element of finding.elements.slice(0, SHOTS_PER_FINDING)) {
      const key = shotKey(finding.id, element.selector);
      if (!shots.has(key)) shots.set(key, await shotOf(page, element));
    }
  }
  return shots;
}

/** Every shot a record carries, by its path in the scan folder: its findings', and its ignored findings'. */
export function shotFiles(record: {
  findings: { elements: { shot?: string; [SHOT_PNG]?: Buffer }[] }[];
  ignored: { finding?: { elements: { shot?: string; [SHOT_PNG]?: Buffer }[] } }[];
}): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const elements = [
    ...record.findings.flatMap((finding) => finding.elements),
    ...record.ignored.flatMap((item) => item.finding?.elements ?? []),
  ];
  for (const element of elements) {
    const png = element[SHOT_PNG];
    if (element.shot !== undefined && png !== undefined) files.set(element.shot, png);
  }
  return files;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SHOT_NAME = /^shots\/[0-9a-f]{16}\.png$/;

/**
 * Reads the shots of a stored scan back, for `a11y-genie report`: a file the scan folder holds, read as untrusted
 * input. Only a path of the shape this tool writes, a file no bigger than SHOT_LIMITS allow, and one that starts as a
 * PNG does are read; anything else is no picture.
 */
export function shotReader(folder: string): (path: string) => Buffer | undefined {
  return (path) => {
    if (!SHOT_NAME.test(path)) return undefined;
    try {
      const file = join(folder, path);
      const stat = statSync(file);
      if (!stat.isFile() || stat.size > SHOT_LIMITS.maxBytes) return undefined;
      const png = readFileSync(file);
      return png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ? png : undefined;
    } catch {
      return undefined;
    }
  };
}
