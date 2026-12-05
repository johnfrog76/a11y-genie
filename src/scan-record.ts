/**
 * `scan.json`: the record every report is made from, and what `--json` prints. The shape is documented in docs/JSON.md
 * and is versioned: `schema` is `"<major>.<minor>"`. docs/JSON.md documents each field and
 * `schema/scan-1.json` is its JSON Schema.
 */

import { type NoShot, SHOT_PNG, SHOTS_PER_FINDING, shotKey, shotPath } from "./element-shots.js";
import { CHECKLIST_ITEMS } from "./checklist-items.js";
import { nativeModalLine } from "./keyboard-trap.js";
import { narrationFiles, unnamedStepFinding, type NarratedStep, type WorkflowResult } from "./narrate.js";
import type { AxeScan, Finding, FindingElement, Impact, NeedsReview, Rule } from "./finding.js";
import { IMPACTS } from "./finding.js";
import { LIMITS, type Limits, type Stopped } from "./context.js";
import { atOrAbove, DEFAULT_FAIL_ON } from "./rule-flags.js";
import { mergeStates } from "./merge-states.js";
import { orderFindings } from "./order.js";
import { wordingOf } from "./plain.js";
import { escapeJsonControls, printableLine } from "./printable.js";
import type { Walk } from "./walk.js";

/**
 * 1.1 added `pages[].requestedUrl`, `redirects` and `stopped`, `limits`, and `elementsCut` on findings.
 * 1.2 added `colorPair` on a `color-contrast` element.
 * 1.3 added `options` (`failOn`, `sameOrigin`, `offline`), and the `offline` and `other-origin` kinds of
 * `pages[].stopped`.
 * 1.4 made `states` real: a page lists every state it was asked to scan, `notScanned` names each state that
 * could not be scanned, and an element lists the states it was found in. A 1.3 record has `["default"]` in each.
 * 1.5 added `check`'s record (`command: "check"`, `baseline`, `summary.new`, `still` and `fixed`, and on findings
 * `fixedIn`, `fixedElements`, `unverified`, and an element's `status`), plain `scan`'s `summary.sincePrevious`
 * and `sincePreviousReason`, and `target.commit` from `--commit`. A 1.4 record has none of them.
 * 1.6 added `fixedCut` on a still-open finding: fixed elements carried from a baseline and not listed. A 1.5
 * record has none.
 * 1.7 added `pages[].walks`, the keyboard walk of each state that was scanned. A 1.6 record has none.
 * 1.8 added `stopsCut` on a walk: stops dropped from its end to hold `scan.json` to its size. A 1.7 record has none.
 * 1.9 added a walk's `cycled` end and its `cycleFrom`, where focus went twice round a later part of the page, and
 * the findings `genie/keyboard-trap` and `genie/focus-not-returned`, and a `cannotSee` line after the fixed list
 * for each page with a native modal dialog open. A 1.8 record has none of them.
 * 1.10 added `workflows[]`, the narrated flows (`narrate --flow`, and a config's `workflows`): each flow's steps and
 * what each said, the file of its transcript, and the finding `genie/unnamed-step`; and `command: "narrate"`. A 1.9
 * record has `workflows: []`.
 */
export const SCHEMA_VERSION = "1.13";

/**
 * What a scan cannot see: the questions a person has to answer, because automated rules cannot. Fixed
 * text, the same in every report, with any number of findings or none. It is the guided checklist's items
 * (src/checklist-items.ts), in the checklist's order, with one line of the product's own after the focus indicator's: where
 * `genie/focus-visible` cannot see an indicator (src/focus-visible.ts). A record's `cannotSee` is this list, then a line for each page
 * where a native modal dialog was open (`nativeModalLine`, src/keyboard-trap.ts).
 */
export const CANNOT_SEE: readonly string[] = [
  ...CHECKLIST_ITEMS.slice(0, 2).map((item) => item.cannotSee),
  "A focus indicator drawn away from the element (outside it, its two nearest ancestors' styles, and a few pixels around it) is not seen; check focus by hand where a design draws it elsewhere (WCAG 2.4.7).",
  ...CHECKLIST_ITEMS.slice(2).map((item) => item.cannotSee),
];

/** The longest a workflow's name is kept, in characters. */
const WORKFLOW_NAME_CHARS = 80;

export interface RecordElement extends FindingElement {
  /** The states of the page the element was found in, in the order they were scanned. `default` comes first. */
  states: string[];
  /** On a `check` only: whether the element is new since the baseline, still failing, or fixed. */
  status?: FindingStatus;
  /** On a `check` only: a baseline element whose page or state was not scanned this time, so it reads `still`. */
  unverified?: true;
  /** Added in 1.12: the element's picture in the scan folder, `shots/<hash>.png` (src/element-shots.ts). */
  shot?: string;
  /** Added in 1.12: why one of a finding's first elements has no picture. */
  noShot?: NoShot;
  /** The picture's bytes, until the scan folder is written; JSON.stringify leaves a symbol out. */
  [SHOT_PNG]?: Buffer;
}

/**
 * A finding against an earlier scan (docs/JSON.md). `new`: not in it, or with an element it did not have. `still`:
 * in both. `fixed`: in it, and not found now; only a `check` lists fixed findings.
 */
export type FindingStatus = "new" | "still" | "fixed";

/** The scan a finding was first found gone in. */
export interface FixedIn {
  startedAt: string;
  commit: string | null;
}

export interface RecordFinding {
  id: string;
  rule: Rule;
  kind: Finding["kind"];
  impact: Impact;
  page: string;
  title: string;
  /** What is wrong and who it hurts, from src/plain.ts; axe-core's `help` for a rule it has no words for. */
  plain: string;
  /** What to change, from src/plain.ts; axe-core's `failureSummary` for a rule it has no words for. Never empty. */
  fix: string;
  elements: RecordElement[];
  /** How many of the finding's elements are not listed: past the limit per finding, or cut to fit. */
  elementsCut?: number;
  /** `new` with no earlier scan to compare with; otherwise against it (src/compare.ts). */
  status: FindingStatus;
  /** On a `check`, a fixed finding: the scan it was first found gone in, and that scan's `--commit`. */
  fixedIn?: FixedIn;
  /** On a `check`, a finding still open: the baseline's elements that no longer fail. */
  fixedElements?: RecordElement[];
  /** On a `check`, how many of those fixed elements are not listed in `fixedElements`. Not part of `elementsCut`, which counts failing elements only. */
  fixedCut?: number;
  /** On a `check`: a finding of the baseline on a page or state not scanned this time. It reads `still`. */
  unverified?: true;
}

export interface RecordNeedsReview extends Omit<NeedsReview, "elements"> {
  elements: (RecordElement & { reason: string })[];
  elementsCut?: number;
}

/** One narrated flow, as `scan.json` keeps it. */
export interface RecordWorkflow {
  /** `flow` for `--flow`; the workflow's name in the config file. */
  name: string;
  /** The key of the page it was run on. */
  page: string;
  /** Its transcript, relative to the scan folder: `narration/<name>.txt`. */
  file: string;
  steps: NarratedStep[];
  /** Why the flow stopped before its last step, or never started; absent when it ran to the end. */
  notScanned?: string;
}

export interface RecordPage {
  key: string;
  /** The address the page ended on, after redirects; the address asked for when it was not scanned. */
  url: string;
  /** The address asked for. Added in 1.1, like `redirects` and `stopped`: a 1.0 record has none of them. */
  requestedUrl?: string;
  /** How many redirects were followed from `requestedUrl` to `url`. */
  redirects?: number;
  /** Every state the page was asked to scan, `default` first. A state in `notScanned` too was not scanned. */
  states: string[];
  notScanned: { state: string; reason: string }[];
  /** What the page tried that the scan stopped: dialogs, pop-ups and downloads (src/context.ts). */
  stopped?: Stopped[];
  /** Added in 1.7: the keyboard walk of each state that was scanned, in the order of `states` (src/walk.ts). */
  walks?: RecordWalk[];
}

/** One state's keyboard walk, as `scan.json` keeps it: each stop's name cut to the excerpt limit. */
export interface RecordWalk extends Walk {
  state: string;
  /** Added in 1.8: how many stops were dropped from the end of `stops` to hold `scan.json` to its size. */
  stopsCut?: number;
}

/** The limits the scan held the page to, as `scan.json` records them. */
export interface RecordLimits {
  pageSeconds: number;
  redirects: number;
  elementsPerFinding: number;
  excerptChars: number;
  scanJsonBytes: number;
}

export interface ScanRecord {
  schema: string;
  tool: { name: string; version: string };
  command: "scan" | "check" | "narrate";
  exit: 0 | 1;
  engine: { axeCore: string; browser: string; fallback: boolean; tags: string[] | null; rulesRun: number };
  target: { origin: string; commit: string | null };
  startedAt: string;
  finishedAt: string;
  pages: RecordPage[];
  summary: {
    critical: number;
    serious: number;
    moderate: number;
    minor: number;
    advice: number;
    needsReview: number;
    notScanned: number;
    /** On a `check`: how many findings are new, still open and fixed against the baseline. */
    new?: number;
    still?: number;
    fixed?: number;
    /**
     * On a plain `scan` with an earlier scan of the site: what is new and what is gone since it, or null when the
     * two are not comparable (`sincePreviousReason` says why). Absent when there is no earlier scan.
     */
    sincePrevious?: SincePrevious | null;
    sincePreviousReason?: string;
  };
  findings: RecordFinding[];
  needsReview: RecordNeedsReview[];
  /** Added in 1.11: the findings a person set aside with `a11y-genie ignore` (src/ignores.ts). */
  ignored: RecordIgnored[];
  workflows: RecordWorkflow[];
  checklist: null;
  cannotSee: string[];
  /** Added in 1.1: a 1.0 record has none. */
  limits?: RecordLimits;
  /** Added in 1.3: the flags that changed what the scan did or how it exited. A 1.2 record has none. */
  options?: RecordOptions;
  /** On a `check`: the baseline it was compared with, as `--baseline` named it, and when that scan began. */
  baseline?: {
    path: string;
    startedAt: string;
    commit: string | null;
    /** The states the baseline asked for and did not scan, by page: a finding found only there reads unverified. */
    notScanned?: { page: string; state: string }[];
  };
}

/**
 * A finding a person set aside: the ignore's id, reason, day and scan, and the finding as this scan found it, every
 * element listed, so a new element under an ignored rule is seen and not hidden. On a `check`, an ignored finding of
 * the baseline that is no longer found has no `finding` and is `fixed`.
 */
export interface RecordIgnored {
  id: string;
  reason: string;
  date: string;
  scan: string;
  finding?: RecordFinding;
  status?: "fixed";
}

/** Plain `scan` against the site's previous scan: findings new since it, and findings of it not found now. */
export interface SincePrevious {
  new: number;
  fixed: number;
  /** When the previous scan began. */
  startedAt: string;
}

/** The flags that shape a scan, as `scan.json` records them. (`--tags` is `engine.tags`.) */
export interface RecordOptions {
  /** The lowest impact that makes the exit 1; `minor` unless `--fail-on` said otherwise. */
  failOn: Impact;
  /** `--same-origin` was given: requests to other origins were aborted. */
  sameOrigin: boolean;
  /** `--offline` was given: only loopback was allowed. */
  offline: boolean;
  /** Added in 1.12: `--storage-state` was given, so the pages, and any element shots, were of a signed-in session. */
  signedIn?: boolean;
  /** Added in 1.13: `--no-ignores` was given: ignored.json was not read, and every finding counts. */
  noIgnores?: true;
}

export interface RecordInput {
  tool: { name: string; version: string };
  browser: string;
  /** True when Chrome was missing and Playwright's Chromium ran in its place. */
  fallback: boolean;
  /** The address the page ended on. */
  url: string;
  /** The address asked for; `url` when not given. */
  requestedUrl?: string;
  redirects?: number;
  pageKey: string;
  startedAt: string;
  finishedAt: string;
  /** axe-core's results, or null when the page was not scanned. */
  axe: AxeScan | null;
  /** axe-core's version when `axe` is null; otherwise the one axe-core reported is used. */
  axeCore?: string;
  /** Why the page was not scanned. */
  notScanned?: string;
  stopped?: Stopped[];
  limits?: Limits;
  /** `--tags`: the axe-core tags that ran; null for axe-core's default rule set. */
  tags?: readonly string[] | null;
  failOn?: Impact;
  sameOrigin?: boolean;
  offline?: boolean;
  /** `--storage-state` was given. */
  signedIn?: boolean;
  /** `--no-ignores` was given. */
  noIgnores?: boolean;
}

/** One line: whitespace runs, newlines included, become a single space. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * axe-core's `failureSummary` on one line: "Fix any of the following:" then its messages, one per line,
 * which are joined with semicolons.
 */
export function failureOnOneLine(text: string): string {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const head = lines[0];
  if (head === undefined) return "";
  if (!head.endsWith(":")) return oneLine(text);
  return lines.length === 1 ? head : `${head} ${lines.slice(1).join("; ")}`;
}

/**
 * The fix for a finding whose rule src/plain.ts has no words for: axe-core's `failureSummary` for its first
 * element; where axe-core gave none, its `help`. Never empty, so no finding is without a fix.
 */
export function fixOf(finding: Finding): string {
  for (const element of finding.elements) {
    const failure = failureOnOneLine(element.failure);
    if (failure !== "") return failure;
  }
  const help = oneLine(finding.rule.help).replace(/\.+$/, "");
  const base = help === "" ? `Fix the problem that rule ${finding.rule.id} describes` : help;
  return finding.rule.helpUrl === "" ? `${base}.` : `${base}. See ${finding.rule.helpUrl}`;
}

/** The first `limit` characters of `text`, with `…` when there were more. */
export function cutText(text: string, limit: number): string {
  const chars = [...text];
  return chars.length <= limit ? text : `${chars.slice(0, limit).join("")}…`;
}

/** Elements kept to the limit per finding, each element's HTML cut to the excerpt limit. */
function keptElements<E extends FindingElement & { states?: string[] }>(
  elements: E[],
  limits: Limits,
): { elements: (E & RecordElement)[]; cut: number } {
  const kept = elements.slice(0, limits.elementsPerFinding).map((element) => ({
    ...element,
    html: cutText(element.html, limits.excerptChars),
    states: element.states ?? ["default"],
  }));
  return { elements: kept, cut: elements.length - kept.length };
}

/**
 * `finding` with a picture on each of its first SHOTS_PER_FINDING elements, from the first state that found the element
 * and took one, or the reason there is none. A record made without a browser, or with `--no-shots`, has neither.
 */
function withShots(finding: RecordFinding, scanned: { state: string; axe: AxeScan }[]): RecordFinding {
  if (!scanned.some(({ axe }) => axe.shots !== undefined)) return finding;
  const elements = finding.elements.map((element, index) => {
    if (index >= SHOTS_PER_FINDING) return element;
    const key = shotKey(finding.id, element.selector);
    const results = element.states.flatMap((state) => {
      const result = scanned.find((s) => s.state === state)?.axe.shots?.get(key);
      return result === undefined ? [] : [result];
    });
    const taken = results.find((result) => "png" in result);
    if (taken !== undefined && "png" in taken) {
      return { ...element, shot: shotPath(taken.png), [SHOT_PNG]: taken.png };
    }
    const none = results[0];
    return none !== undefined && "none" in none ? { ...element, noShot: none.none } : element;
  });
  return { ...finding, elements };
}

function toRecordFinding(
  finding: Omit<Finding, "elements"> & { elements: (FindingElement & { states?: string[] })[] },
  limits: Limits,
): RecordFinding {
  const help = oneLine(finding.rule.help);
  const { elements, cut } = keptElements(finding.elements, limits);
  const words = wordingOf(finding.rule, finding.kind);
  return {
    id: finding.id,
    rule: finding.rule,
    kind: finding.kind,
    impact: finding.impact,
    page: finding.page,
    title: findingTitle(help === "" ? finding.rule.id : help, finding.page),
    plain: words?.plain ?? (help === "" ? finding.rule.id : help),
    fix: words?.fix ?? fixOf(finding as Finding),
    elements,
    ...(cut > 0 ? { elementsCut: cut } : {}),
    status: "new",
  };
}

/**
 * A finding's title: the rule's help text, then " on " and the page. A help text that ends in a full stop
 * (every `genie/*` rule's, and axe-core's `table-fake-caption`) loses it, so the title never reads
 * "…contentinfo. on page.html".
 */
export function findingTitle(help: string, page: string): string {
  return `${help.replace(/(?<!\.)\.$/, "")} on ${page}`;
}

/** The origin of a URL, with no trailing slash. */
export function originOf(url: string): string {
  return new URL(url).origin;
}

/**
 * Whether the page ended somewhere other than the address asked for: a redirect was followed, or it ended on
 * another address. An address that only reads differently once parsed is not one: `http://localhost:5173` is
 * `http://localhost:5173/`, the root's slash added by the URL parser, not by the server (#265).
 */
export function wasRedirected(page: Pick<RecordPage, "url" | "requestedUrl" | "redirects">): boolean {
  if ((page.redirects ?? 0) > 0) return true;
  const requested = page.requestedUrl ?? page.url;
  if (requested === page.url) return false;
  try {
    return new URL(requested).href !== new URL(page.url).href;
  } catch {
    return true;
  }
}

/**
 * `scan.json` as it is written: two-space JSON and a newline. The page's text is kept exactly; the control
 * characters JSON.stringify leaves raw (DEL, C1, the bidirectional controls) are written as `\u` escapes,
 * so neither the file nor `--json` on a terminal carries one (src/printable.ts).
 */
export function scanJson(record: ScanRecord): string {
  return `${escapeJsonControls(JSON.stringify(record, null, 2))}\n`;
}

function bytesOf(record: ScanRecord): number {
  return Buffer.byteLength(scanJson(record), "utf8");
}

/** An element's bytes in `scan.json`, where it sits eight spaces in and is followed by a comma and newline. */
function elementBytes(element: unknown): number {
  const text = JSON.stringify(element, null, 2);
  return Buffer.byteLength(text, "utf8") + text.split("\n").length * 8 + 2;
}

/**
 * Keeps the first `n` stops of every walk in `record` (in place), counting what each lost in `stopsCut`,
 * added to any count it already had. `tabs`, `end` and `maxTabs` stay as the walk recorded them.
 */
function keepStops(record: ScanRecord, n: number): void {
  for (const page of record.pages) {
    for (const walk of page.walks ?? []) {
      if (walk.stops.length <= n) continue;
      walk.stopsCut = (walk.stopsCut ?? 0) + (walk.stops.length - n);
      walk.stops.length = n;
    }
  }
}

/** A copy of `record` with every walk cut to its first `n` stops. */
function withStops(record: ScanRecord, n: number): ScanRecord {
  const copy = structuredClone(record);
  keepStops(copy, n);
  return copy;
}

/**
 * Holds `scan.json` under the size limit, in this order:
 *
 * 1. Walks first. They are a record of where focus went, not findings, so they go before any finding does.
 *    Every walk is cut to its first N stops, N the most that fits (found by halving the range), at least
 *    one; each dropped stop is counted in the walk's `stopsCut`.
 * 2. Then, on a `check`, the fixed elements listed under findings still open (`fixedElements`), from the last
 *    finding up, every dropped one counted in `fixedCut`. They are a record of what is gone, not of what fails.
 * 3. Then elements, from the end, least severe first (the needs-review items, then the findings from the
 *    last up), each kept to at least one element and every dropped one counted in `elementsCut`.
 * 4. If even that is too big, the page reads *not scanned*, and the walks lose their stops too. The counts of a
 *    comparison go with the findings: `new`, `still` and `fixed` read 0, and `sincePrevious` reads not comparable.
 */
export function fitToSize(record: ScanRecord, maxBytes: number): ScanRecord {
  let size = bytesOf(record);
  if (size <= maxBytes) return record;
  const longest = Math.max(0, ...record.pages.flatMap((p) => (p.walks ?? []).map((w) => w.stops.length)));
  if (longest > 1) {
    // Fewer stops is never bigger, so the largest N that fits is found by halving the range [1, longest).
    let low = 1;
    let high = longest - 1;
    let best: ScanRecord | undefined;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const trial = withStops(record, mid);
      if (bytesOf(trial) <= maxBytes) {
        best = trial;
        low = mid + 1;
      } else high = mid - 1;
    }
    if (best) return best;
  }
  const fitted = structuredClone(record);
  keepStops(fitted, 1);
  size = bytesOf(fitted);
  if (size <= maxBytes) return fitted;
  const withFixed = [...fitted.findings].reverse().filter((f) => (f.fixedElements?.length ?? 0) > 0);
  const dropFixed = (finding: RecordFinding): number => {
    const listed = finding.fixedElements ?? [];
    let bytes = elementBytes(listed.pop());
    // The `"fixedCut": n,` line is added the first time, and `"fixedElements": [],` goes with the last one.
    if (finding.fixedCut === undefined) bytes -= 28;
    if (listed.length === 0) {
      delete finding.fixedElements;
      bytes += 26;
    }
    finding.fixedCut = (finding.fixedCut ?? 0) + 1;
    return bytes;
  };
  for (const finding of withFixed) {
    while ((finding.fixedElements?.length ?? 0) > 0 && size > maxBytes) size -= dropFixed(finding);
    if (size <= maxBytes) break;
  }
  // The running count is close, not exact: finish against the real size.
  for (const finding of withFixed) {
    if (bytesOf(fitted) <= maxBytes) break;
    while ((finding.fixedElements?.length ?? 0) > 0 && bytesOf(fitted) > maxBytes) dropFixed(finding);
  }
  size = bytesOf(fitted);
  if (size <= maxBytes) return fitted;
  const items: { elements: unknown[]; elementsCut?: number }[] = [
    ...[...fitted.needsReview].reverse(),
    ...[...fitted.findings].reverse(),
  ];
  const dropOne = (item: (typeof items)[number]): number => {
    const bytes = elementBytes(item.elements.pop());
    // The `"elementsCut": n,` line is added the first time.
    const added = item.elementsCut === undefined ? 32 : 0;
    item.elementsCut = (item.elementsCut ?? 0) + 1;
    return bytes - added;
  };
  for (const item of items) {
    while (item.elements.length > 1 && size > maxBytes) size -= dropOne(item);
    if (size <= maxBytes) break;
  }
  // The running count is close, not exact: finish against the real size.
  for (const item of items) {
    while (item.elements.length > 1 && bytesOf(fitted) > maxBytes) dropOne(item);
  }
  if (bytesOf(fitted) <= maxBytes) return fitted;

  // Nothing of any page is left to show, so every page reads *not scanned*, not as having nothing found.
  keepStops(fitted, 0);
  for (const page of fitted.pages) {
    page.notScanned = [
      {
        state: "default",
        reason: `its results were larger than the ${maxBytes} byte limit on scan.json, even cut down`,
      },
    ];
  }
  fitted.findings = [];
  fitted.needsReview = [];
  fitted.engine.rulesRun = 0;
  fitted.summary = {
    ...fitted.summary,
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
    advice: 0,
    needsReview: 0,
    notScanned: fitted.pages.length,
    // Counts of findings no longer listed would be read as this record's (issue 183).
    ...(fitted.summary.new === undefined ? {} : { new: 0, still: 0, fixed: 0 }),
    ...(fitted.summary.sincePrevious === undefined || fitted.summary.sincePrevious === null
      ? {}
      : {
          sincePrevious: null,
          sincePreviousReason: `nothing of this scan was kept, since its results were larger than the ${maxBytes} byte limit on scan.json`,
        }),
  };
  fitted.exit = 1;
  return fitted;
}

/** What one state of one page gave: axe-core's results, or why the state was not scanned. */
export interface StateResult {
  name: string;
  /** axe-core's results, or null when the state was not scanned. */
  axe: AxeScan | null;
  /** Why the state was not scanned. */
  notScanned?: string;
}

/** One page and every state asked of it, `default` first. */
export interface PageResult {
  key: string;
  /** Where the page ended, after redirects. */
  url: string;
  /** The address asked for; `url` when not given. */
  requestedUrl?: string;
  redirects?: number;
  stopped?: Stopped[];
  states: StateResult[];
  /** The flows narrated on this page, in the order they were asked for (src/narrate.ts). */
  workflows?: WorkflowResult[];
}

export interface PagesInput {
  /** `narrate` for a run of flows only, which has no axe-core results; default `scan`. */
  command?: "scan" | "narrate";
  tool: { name: string; version: string };
  browser: string;
  fallback: boolean;
  startedAt: string;
  finishedAt: string;
  /** axe-core's version when no state of any page was scanned. */
  axeCore?: string;
  pages: PageResult[];
  limits?: Limits;
  /** `--tags`: the axe-core tags that ran; null for axe-core's default rule set. */
  tags?: readonly string[] | null;
  failOn?: Impact;
  sameOrigin?: boolean;
  offline?: boolean;
  /** `--storage-state` was given. */
  signedIn?: boolean;
  /** `--no-ignores` was given. */
  noIgnores?: boolean;
}

/**
 * The record of a whole run: every page, each in every state asked of it. A page's states are merged into
 * one finding per rule (src/merge-states.ts), so a finding is one rule on one page and each element says
 * which states it was found in.
 */
export function buildPagesRecord(input: PagesInput): ScanRecord {
  const limits = input.limits ?? LIMITS;
  const firstPage = input.pages[0];
  if (firstPage === undefined) throw new Error("a scan needs at least one page");

  const findings: RecordFinding[] = [];
  const needsReview: RecordNeedsReview[] = [];
  const pages: RecordPage[] = [];
  const workflows: Omit<RecordWorkflow, "file">[] = [];
  let axeCore = input.axeCore ?? "";
  let rulesRun = 0;
  // Page-specific lines after the fixed list: a native modal dialog the trap check could not walk.
  const cannotSee = [...CANNOT_SEE];
  for (const page of input.pages) {
    const scanned = page.states.flatMap((state) =>
      state.axe === null ? [] : [{ state: state.name, axe: state.axe }],
    );
    for (const { axe } of scanned) {
      if (axeCore === "" || axeCore === input.axeCore) axeCore = axe.axeCore;
      rulesRun = Math.max(rulesRun, axe.rulesRun);
    }
    const asked = page.states.map((state) => state.name);
    const modalStates = scanned.filter(({ axe }) => axe.nativeModal === true).map(({ state }) => state);
    if (modalStates.length > 0) cannotSee.push(nativeModalLine(page.key, modalStates));
    // A step that reached an element with no name is a finding of the page, found in the default state's load.
    const unnamed = unnamedStepFinding(page.key, page.workflows ?? []);
    findings.push(
      ...mergeStates(
        [
          ...scanned.map(({ state, axe }) => ({ state, items: axe.findings })),
          ...(unnamed === undefined ? [] : [{ state: "default", items: [unnamed] }]),
        ],
        asked,
      )
        .map((finding) => toRecordFinding(finding, limits))
        .map((finding) => withShots(finding, scanned)),
    );
    for (const flow of page.workflows ?? []) {
      workflows.push({
        name: cutText(printableLine(flow.name), WORKFLOW_NAME_CHARS),
        page: page.key,
        steps: flow.steps.map((step) => ({
          ...step,
          name: cutText(step.name, limits.excerptChars),
          spoken: cutText(step.spoken, limits.excerptChars),
        })),
        ...(flow.notScanned === undefined ? {} : { notScanned: flow.notScanned }),
      });
    }
    needsReview.push(
      ...mergeStates(
        scanned.map(({ state, axe }) => ({ state, items: axe.needsReview })),
        asked,
      ).map((item) => {
        const { elements, cut } = keptElements(item.elements, limits);
        return { ...item, elements, ...(cut > 0 ? { elementsCut: cut } : {}) };
      }),
    );
    const requestedUrl = page.requestedUrl ?? page.url;
    pages.push({
      key: page.key,
      url: page.url,
      requestedUrl,
      redirects: page.redirects ?? 0,
      states: page.states.map((state) => state.name),
      notScanned: page.states.flatMap((state) =>
        state.notScanned === undefined ? [] : [{ state: state.name, reason: state.notScanned }],
      ),
      stopped: page.stopped ?? [],
      walks: page.states.flatMap((state) =>
        state.axe?.walk === undefined ? [] : [recordWalk(state.name, state.axe.walk, limits)],
      ),
    });
  }
  const pageOrder = pages.map((page) => page.key);
  const ordered = orderFindings(findings, pageOrder);
  const orderedReview = orderFindings(needsReview, pageOrder);
  const files = narrationFiles(workflows.map((flow) => flow.name));
  const recordWorkflows: RecordWorkflow[] = workflows.map((flow, at) => ({
    name: flow.name,
    page: flow.page,
    file: files[at] as string,
    steps: flow.steps,
    ...(flow.notScanned === undefined ? {} : { notScanned: flow.notScanned }),
  }));
  // A flow that could not be narrated is not scanned, like a page or a state: the exit is never 0 for it.
  const notScanned =
    pages.reduce((count, page) => count + page.notScanned.length, 0) +
    recordWorkflows.filter((flow) => flow.notScanned !== undefined).length;
  const violations = ordered.filter((f) => f.kind === "violation");
  const failOn = input.failOn ?? DEFAULT_FAIL_ON;
  const count = (impact: Impact): number => violations.filter((f) => f.impact === impact).length;
  const [critical, serious, moderate, minor] = IMPACTS.map(count) as [number, number, number, number];
  const record: ScanRecord = {
    schema: SCHEMA_VERSION,
    tool: input.tool,
    command: input.command ?? "scan",
    // Advice and needs-review items never change the exit; a violation does at or above `--fail-on`.
    exit: violations.some((f) => atOrAbove(f.impact, failOn)) || notScanned > 0 ? 1 : 0,
    engine: {
      axeCore,
      browser: input.browser,
      fallback: input.fallback,
      tags: input.tags === undefined || input.tags === null ? null : [...input.tags],
      rulesRun,
    },
    // The target is the origin asked for, so a scan that is redirected elsewhere is filed under it.
    target: { origin: originOf(firstPage.requestedUrl ?? firstPage.url), commit: null },
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    pages,
    summary: {
      critical,
      serious,
      moderate,
      minor,
      advice: ordered.filter((f) => f.kind === "advice").length,
      needsReview: orderedReview.length,
      notScanned,
    },
    findings: ordered,
    needsReview: orderedReview,
    ignored: [],
    workflows: recordWorkflows,
    checklist: null,
    cannotSee,
    limits: {
      pageSeconds: limits.pageMs / 1000,
      redirects: limits.redirects,
      elementsPerFinding: limits.elementsPerFinding,
      excerptChars: limits.excerptChars,
      scanJsonBytes: limits.scanJsonBytes,
    },
    options: {
      failOn,
      sameOrigin: input.sameOrigin ?? false,
      offline: input.offline ?? false,
      ...(input.signedIn === true ? { signedIn: true } : {}),
      ...(input.noIgnores === true ? { noIgnores: true } : {}),
    },
  };
  return fitToSize(record, limits.scanJsonBytes);
}

/** A state's walk for the record: the stops as the walk read them, each name cut to the excerpt limit. */
function recordWalk(state: string, walk: Walk, limits: Limits): RecordWalk {
  return {
    state,
    stops: walk.stops.map((stop) => ({ ...stop, name: cutText(stop.name, limits.excerptChars) })),
    end: walk.end,
    tabs: walk.tabs,
    maxTabs: walk.maxTabs,
    ...(walk.cycleFrom === undefined ? {} : { cycleFrom: walk.cycleFrom }),
  };
}

/** The record of one page in one state, `default`: what a scan of a single address gives. */
export function buildScanRecord(input: RecordInput): ScanRecord {
  return buildPagesRecord({
    tool: input.tool,
    browser: input.browser,
    fallback: input.fallback,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    ...(input.axeCore === undefined ? {} : { axeCore: input.axeCore }),
    ...(input.limits === undefined ? {} : { limits: input.limits }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(input.failOn === undefined ? {} : { failOn: input.failOn }),
    ...(input.sameOrigin === undefined ? {} : { sameOrigin: input.sameOrigin }),
    ...(input.offline === undefined ? {} : { offline: input.offline }),
    pages: [
      {
        key: input.pageKey,
        url: input.url,
        ...(input.requestedUrl === undefined ? {} : { requestedUrl: input.requestedUrl }),
        ...(input.redirects === undefined ? {} : { redirects: input.redirects }),
        ...(input.stopped === undefined ? {} : { stopped: input.stopped }),
        states: [
          {
            name: "default",
            axe: input.axe,
            ...(input.notScanned === undefined ? {} : { notScanned: input.notScanned }),
          },
        ],
      },
    ],
  });
}
