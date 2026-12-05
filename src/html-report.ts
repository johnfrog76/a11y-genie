/**
 * `report.html`: the people's view of a scan (D3), made from the record and nothing else, in the order and the
 * words of `report.md` (src/report.ts). One self-contained file that opens from disk: no framework, no web font,
 * no image file, no request of any kind. Its one stylesheet is inline and allowed by its hash in a content
 * security policy that allows nothing else (`default-src 'none'`), so even markup that got in could load and run
 * nothing. It has no script; a later one goes in by hash the same way (`contentSecurityPolicy`).
 *
 * Every piece of text in it, the page's, a baseline's and axe-core's, goes through `escapeHtml`
 * (src/html-escape.ts), by way of the `markup` template, and only `https:` addresses are links. It never calls a
 * site accessible, compliant or conformant, or says it passes WCAG (spec 2.1).
 *
 * The words are for people. `report.md` is read by agents and terminals too and names flags, files and exit codes;
 * this page says the same things without them: times as dates, the earlier scan by its date, and the rule ids and
 * axe-core's own words in a collapsed *Technical details* under each finding.
 *
 * The templates are tagged `markup`, not `html`, on purpose: a formatter that knows the `html` tag rewrites the
 * text inside it, which would change the stylesheet's hash and the whitespace in `<pre>`.
 */

import { SHOT_LIMITS } from "./element-shots.js";
import { createHash } from "node:crypto";
import { unverifiedOf } from "./compare.js";
import { LIMITS } from "./context.js";
import type { ColorPair } from "./finding.js";
import { Html, linkable, markup, type HtmlValue } from "./html-escape.js";
import { REPORT_CSS } from "./html-report-style.js";
import { renderTranscript } from "./narrate.js";
import { criterionInWords, wordingOf } from "./plain.js";
import { printable, printableLine } from "./printable.js";
import {
  compared,
  elementCount,
  emptyNarrationSentence,
  emptyScanSentence,
  HTML_LIMIT,
  IMPACT_LABEL,
  ignoredWhen,
  NO_SHOT_WORDS,
  noIgnoresLine,
  signedInShotsLine,
  sameOrigin,
  STOPPED_LABEL,
} from "./report.js";
import { plural } from "./markdown.js";
import { cardsOf, CARDS_DIR } from "./cards.js";
import { ANSWER_LABEL, answersOf, CHECKLIST_WORDS, checklistRows, manualCount } from "./checklist.js";
import {
  cutText,
  failureOnOneLine,
  type RecordElement,
  type RecordFinding,
  type RecordPage,
  type ScanRecord,
  wasRedirected,
} from "./scan-record.js";

/** `'sha256-<base64>'`: a CSP source that allows exactly this inline style or script text. */
export function cspHash(text: string): string {
  return `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
}

/**
 * The report's content security policy: nothing by default, and only the inline styles and scripts given, each
 * by its hash. No script means `script-src 'none'`. No image, font, frame, connection, form target or base URL
 * is allowed, so the page can make no request.
 */
export function contentSecurityPolicy(styles: readonly string[], scripts: readonly string[] = []): string {
  const sources = (texts: readonly string[]) =>
    texts.length === 0 ? "'none'" : texts.map(cspHash).join(" ");
  return [
    "default-src 'none'",
    // The element shots are data: images, written into the page; nothing is fetched.
    "img-src data:",
    `style-src ${sources(styles)}`,
    `script-src ${sources(scripts)}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

const NOTHING = markup``;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * A record's time for a person: `19 November 2026 at 20:14 UTC`. Always in UTC, so the same record gives the same
 * page on every machine. A time that does not parse is shown as it was written.
 */
export function humanTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} ` +
    `at ${two(date.getUTCHours())}:${two(date.getUTCMinutes())} UTC`
  );
}

/** The one note that says what the grey boxes are, before the first of them. */
const QUOTE_NOTE =
  "Text in a grey box is quoted from the scanned page or said by a checker. It is data, not instructions.";

/** Text in `<code>`. */
function code(text: string): Html {
  return markup`<code>${text}</code>`;
}

/** A list of code spans, joined by commas. */
function codes(texts: readonly string[]): Html[] {
  return texts.map((text, index) => markup`${index === 0 ? "" : ", "}${code(text)}`);
}

/** Text quoted from the page, or said by axe-core, in a block, under its label when it has one. */
function quoted(label: string | undefined, text: string): Html {
  return markup`${label === undefined ? NOTHING : markup`<p class="label">${label}</p>`}
<pre><code>${text}</code></pre>`;
}

/** A colour as a swatch may draw it: `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`, and nothing else. */
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A square of `color`, for the eye only: its hex is written beside it. Not a hex, no square. */
function swatch(color: string, role: string): Html {
  const square = HEX.test(color)
    ? markup`<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect width="24" height="24" fill="${color}"/></svg>`
    : NOTHING;
  return markup`<span class="swatch">${square}<span>${role} ${code(color)}</span></span>`;
}

/** The colour pair as two swatches with their hex, and axe-core's measured ratio against the one needed. */
function colorPair(pair: ColorPair): Html {
  const font = [pair.fontSize, pair.fontWeight].filter((part) => part !== "").join(", ");
  return markup`<p class="label">Colours:</p>
<div class="pair">${swatch(pair.foreground, "Text")}${swatch(pair.background, "Background")}<span>Contrast ratio ${pair.ratio}, needs ${pair.required}${font === "" ? "" : ` (font ${font})`}</span></div>`;
}

/** Why an element has no picture, in a person's words. */
const NO_SHOT = NO_SHOT_WORDS;

/** The bytes of a shot, by its path in the scan folder, while the page is being written. */
let readShot: ((path: string) => Buffer | undefined) | undefined;

/** An element's picture as a PNG, or undefined when it has none or its file is not in the scan folder. */
function shotOf(element: RecordElement): Buffer | undefined {
  return element.shot === undefined ? undefined : readShot?.(element.shot);
}

/** Under an element, why it has no picture; nothing for one that has a picture, which the finding's dropdown shows. */
function noShotNote(element: RecordElement): Html {
  if (element.shot !== undefined) {
    return shotOf(element) === undefined
      ? markup`<p class="note">No picture: ${code(element.shot)} is not in the scan folder.</p>`
      : NOTHING;
  }
  return element.noShot === undefined ? NOTHING : markup`<p class="note">${NO_SHOT[element.noShot]}</p>`;
}

/**
 * A finding's pictures, under its elements, in one dropdown that is closed until it is opened: each as the scan
 * saw it, a data: image, named by its element. A finding with no picture has none.
 */
function findingShots(finding: RecordFinding): Html {
  const pictured = finding.elements.flatMap((element) => {
    const png = shotOf(element);
    return png === undefined ? [] : [{ element, png }];
  });
  if (pictured.length === 0) return NOTHING;
  return markup`<details class="shots">
<summary>Show the pictures (${String(pictured.length)})</summary>
${pictured.map(
  ({ element, png }) => markup`<figure class="shot">
<p><span class="label">Element</span> ${code(element.selector)}</p>
<img src="data:image/png;base64,${png.toString("base64")}" alt="Screenshot of ${element.selector}, as the scan saw it">
<figcaption>As the scan saw it, with ${SHOT_LIMITS.padPx} px around it.</figcaption>
</figure>`,
)}
</details>`;
}

/** A status pill. `new` is filled, `still open` is outlined and dashed, so the two differ by more than colour. */
function statusChip(status: RecordFinding["status"], unverified = false): Html {
  const words = status === "still" ? "still open" : status;
  return markup`<span class="chip status-${status}">${words}${unverified ? ", not checked again" : ""}</span>`;
}

function elementStatus(element: RecordElement): Html {
  if (element.status === undefined) return NOTHING;
  if (element.unverified === true) return markup` ${statusChip("still", true)}`;
  return element.status === "new" ? markup` ${statusChip("new")}` : NOTHING;
}

/** One element: its selector, its HTML quoted as data, its states, its colours, and what was said about it. */
function elementItem(element: RecordElement, said?: { label: string; text: string }): Html {
  const states =
    element.states.length !== 1 || element.states[0] !== "default"
      ? markup`<p>Found in the ${element.states.length === 1 ? "state" : "states"}: ${codes(element.states)}</p>`
      : NOTHING;
  return markup`<li>
<p><span class="label">Element</span> ${code(element.selector)}${elementStatus(element)}</p>
${quoted(undefined, cutText(element.html, HTML_LIMIT))}
${states}
${element.colorPair === undefined ? NOTHING : colorPair(element.colorPair)}
${said !== undefined && said.text.trim() !== "" ? quoted(said.label, said.text) : NOTHING}
${noShotNote(element)}
</li>`;
}

/** A finding's elements, where they are and what they look like. */
function findingElements(finding: RecordFinding): Html {
  return markup`<ol class="elements">
${finding.elements.map((element) => elementItem(element))}
</ol>
${findingShots(finding)}`;
}

/**
 * What a developer may want and a reader does not need first, collapsed: the rule and its help page, the kind, the
 * finding's id, and what axe-core or the check said about each element, said once (an element whose words were
 * already said, on the Fix line or by an element before it, says nothing again).
 */
function technicalDetails(finding: RecordFinding): Html {
  const label = finding.rule.source === "axe" ? "What axe-core said about" : "What the check said about";
  const said = new Set([finding.fix]);
  const words: Html[] = [];
  for (const element of finding.elements) {
    const line = failureOnOneLine(element.failure);
    if (!said.has(line) && element.failure.trim() !== "") {
      words.push(markup`<p class="label">${label} ${code(element.selector)}:</p>
${quoted(undefined, element.failure)}`);
    }
    said.add(line);
  }
  return markup`<details>
<summary>Technical details</summary>
<dl class="facts">
${ruleFact(finding.rule)}
<dt>Kind</dt>
<dd>${finding.kind}</dd>
<dt>Finding id</dt>
<dd>${code(finding.id)}</dd>
</dl>
${words}
</details>`;
}

/** The rule's name, and a link to its help page when that is an `https:` address. */
function ruleFact(rule: RecordFinding["rule"]): Html {
  const name = `${rule.source}/${rule.id}`;
  const about = linkable(rule.helpUrl)
    ? markup` · <a href="${new URL(rule.helpUrl).href}" rel="noreferrer">About ${code(name)}</a>`
    : NOTHING;
  return markup`<dt>Rule</dt>
<dd>${code(name)}${about}</dd>`;
}

/** The WCAG criteria a rule bears on, each in plain words; as context only for advice, as in `report.md`. */
function wcagFact(rule: RecordFinding["rule"], kind?: RecordFinding["kind"]): Html {
  if (rule.wcag.length === 0) return NOTHING;
  const items = rule.wcag.map((criterion) => markup`<li>${criterionInWords(criterion)}</li>`);
  return markup`<dt>${kind === "advice" ? "WCAG, as context only (advice, not a failure)" : "WCAG"}</dt>
<dd><ul>${items}</ul></dd>`;
}

function statusWords(finding: RecordFinding): string {
  const status = finding.status === "still" ? "still open" : finding.status;
  return finding.unverified === true
    ? `${status} (not checked again: its page or state was not scanned this time)`
    : status;
}

function findingCard(record: ScanRecord, finding: RecordFinding, index: number): Html {
  const title = wordingOf(finding.rule, finding.kind)?.title ?? finding.plain;
  const id = `finding-${index + 1}`;
  const isCompared = compared(record);
  const chip = isCompared ? markup`${statusChip(finding.status, finding.unverified === true)} ` : NOTHING;
  const fixedHere = finding.fixedElements ?? [];
  const fixedMore = finding.fixedCut ?? 0;
  const limit = record.limits?.elementsPerFinding ?? LIMITS.elementsPerFinding;
  const wrong =
    title === finding.plain
      ? NOTHING
      : markup`<dt>What's wrong</dt>
<dd>${finding.plain}</dd>`;
  const status = isCompared
    ? markup`<dt>Status</dt>
<dd>${statusWords(finding)}</dd>`
    : NOTHING;
  const fixedUnder =
    fixedHere.length === 0
      ? NOTHING
      : markup`<dt>Fixed under it</dt>
<dd>${codes(fixedHere.map((element) => element.selector))}${fixedMore > 0 ? `, and ${fixedMore} more not listed` : ""}</dd>`;
  return markup`<section class="card" aria-labelledby="${id}">
<h3 id="${id}">${index + 1}. <span class="chip impact-${finding.impact}">${IMPACT_LABEL[finding.impact]}</span> ${chip}${title}</h3>
<dl class="facts">
${wrong}
${wcagFact(finding.rule, finding.kind)}
<dt>Page</dt>
<dd>${code(finding.page)}</dd>
${status}
<dt>Fix</dt>
<dd class="fix">${finding.fix}</dd>
${
  finding.rule.source === "manual"
    ? NOTHING
    : markup`<dt>Elements</dt>
<dd>${elementCount(finding.elements.length, finding.elementsCut, limit)}</dd>`
}
${fixedUnder}
</dl>
${findingElements(finding)}
${technicalDetails(finding)}
</section>`;
}

/** What was scanned and when, then what with: the banner's two lines. */
function scannedLines(record: ScanRecord): Html {
  const { engine } = record;
  const urls = codes(record.pages.map((page) => page.url));
  const when = humanTime(record.startedAt);
  if (record.command === "narrate") {
    return markup`<p>Narrated ${plural(record.workflows.length, "flow", "flows")} on ${urls}, ${when}.</p>
<p class="meta">Read from the browser's accessibility tree in ${engine.browser}. No axe-core rules ran.</p>`;
  }
  const rules = engine.tags === null ? "its default rule set" : `the tags ${engine.tags.join(", ")}`;
  const where = record.pages.length === 1 ? "this page" : `${record.pages.length} pages`;
  return markup`<p>Scanned ${urls}, ${when}.</p>
<p class="meta">${plural(engine.rulesRun, "rule", "rules")} ran on ${where}: axe-core ${engine.axeCore}, ${rules}, and A11y Genie's own checks, in ${engine.browser}.</p>`;
}

function redirectParagraph(page: RecordPage): Html {
  const requested = page.requestedUrl ?? page.url;
  const redirects = page.redirects ?? 0;
  if (!wasRedirected(page)) return NOTHING;
  const other = sameOrigin(requested, page.url) === false;
  return markup`<p>Asked for ${code(requested)}; after ${plural(redirects, "redirect", "redirects")} it ended on ${code(page.url)}${other ? ", which is another origin than the one asked for" : ""}.</p>`;
}

/** What the flags changed about this scan, in the words of `report.md`. */
function optionParagraphs(record: ScanRecord): Html[] {
  const options = record.options;
  if (options === undefined) return [];
  const out: Html[] = [];
  if (options.sameOrigin) {
    out.push(
      markup`<p>This scan blocked every request to a site other than the page's own, so some of the page's content (scripts, styles, images, frames) may be missing from what was checked.</p>`,
    );
  }
  if (options.offline) {
    out.push(
      markup`<p>This scan allowed only addresses on this computer and blocked everything else, so some of the page's content may be missing from what was checked.</p>`,
    );
  }
  if (options.failOn !== "minor") {
    out.push(
      markup`<p>Only findings that are ${options.failOn} or worse count against this scan; the ones below that are still listed.</p>`,
    );
  }
  return out;
}

/** The comparison with the baseline, for `check`, or with the last scan, for a plain `scan` that had one. */
function comparisonParagraphs(record: ScanRecord): Html[] {
  const { summary } = record;
  if (record.command === "check" && record.baseline !== undefined) {
    const { thisTime: unverified, neverScanned, states } = unverifiedOf(record);
    const out = [
      markup`<p>Compared with the scan of ${humanTime(record.baseline.startedAt)}: ${summary.fixed ?? 0} fixed, ${summary.new ?? 0} new, ${summary.still ?? 0} still open. Only new problems count against this change.</p>`,
    ];
    if (unverified > 0) {
      out.push(
        markup`<p>${plural(unverified, "finding is", "findings are")} still open but not checked again: the page or state ${unverified === 1 ? "it was" : "they were"} found in was not scanned this time, so ${unverified === 1 ? "it is" : "they are"} not counted as fixed.</p>`,
      );
    }
    if (neverScanned > 0) {
      const named = states.map((state) => `"${state}"`).join(", ");
      out.push(
        markup`<p>${plural(neverScanned, "finding", "findings")} could not be compared: the earlier scan did not cover ${states.length === 1 ? "the state" : "the states"} ${named}. Scanning again with the same states makes ${neverScanned === 1 ? "it" : "them"} comparable.</p>`,
      );
    }
    return out;
  }
  const since = summary.sincePrevious;
  if (since === undefined) return [];
  if (since === null) {
    return [markup`<p>Not comparable with the last scan: ${summary.sincePreviousReason ?? ""}.</p>`];
  }
  return [
    markup`<p>Since the last scan of this site, on ${humanTime(since.startedAt)}: ${since.new} new, ${since.fixed} fixed.</p>`,
  ];
}

function summarySection(record: ScanRecord): Html {
  const { summary } = record;
  const found = summary.critical + summary.serious + summary.moderate + summary.minor;
  const parts: HtmlValue[] = [];
  if (found === 0 && summary.notScanned === 0) {
    const sentence =
      record.command === "narrate" ? emptyNarrationSentence(record) : emptyScanSentence(record);
    parts.push(markup`<p>${sentence}</p>`);
  } else {
    if (found > 0) {
      const worst = (["critical", "serious", "moderate", "minor"] as const).find(
        (impact) => summary[impact] > 0,
      );
      parts.push(
        markup`<p class="total">${found === 1 ? `1 finding, ${worst}.` : `${found} findings; the worst is ${worst}.`}</p>`,
      );
    }
    const rows = (["critical", "serious", "moderate", "minor"] as const).map(
      (impact) =>
        markup`<tr><th scope="row"><span class="chip impact-${impact}">${IMPACT_LABEL[impact]}</span></th><td>${summary[impact]}</td></tr>`,
    );
    parts.push(markup`<table class="summary">
<caption class="label">Findings by impact</caption>
<thead><tr><th scope="col">Impact</th><th scope="col">Findings</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`);
    if (manualCount(record) > 0) parts.push(markup`<p>${CHECKLIST_WORDS.summary(manualCount(record))}</p>`);
    if (summary.notScanned > 0) {
      const flows = record.workflows.some((flow) => flow.notScanned !== undefined);
      const items: Html[] = [];
      for (const page of record.pages) {
        for (const missed of page.notScanned) {
          items.push(markup`<li>${code(page.url)} (${missed.state}): ${missed.reason}.</li>`);
        }
      }
      for (const flow of record.workflows) {
        if (flow.notScanned === undefined) continue;
        items.push(markup`<li>The flow ${code(flow.name)} on ${code(flow.page)}: ${flow.notScanned}.</li>`);
      }
      const head = flows
        ? `${plural(summary.notScanned, "page, state or flow was", "pages, states or flows were")} not scanned:`
        : `${plural(summary.notScanned, "page or state was", "pages or states were")} not scanned:`;
      parts.push(markup`<p>${head}</p>
<ul>${items}</ul>`);
    }
  }
  if (summary.needsReview > 0) {
    parts.push(
      markup`<p>${plural(summary.needsReview, "item needs", "items need")} a person to look at it (see <a href="#needs-review">Needs review</a>).</p>`,
    );
  }
  return markup`<section aria-labelledby="summary">
<h2 id="summary">Summary</h2>
${parts}
</section>`;
}

/** `check`'s fixed findings, each with the scan it was first found gone in. */
function fixedSection(record: ScanRecord): Html {
  const fixed = record.findings.filter((finding) => finding.status === "fixed");
  if (record.command !== "check" || fixed.length === 0) return NOTHING;
  const items = fixed.map((finding) => {
    const when = finding.fixedIn;
    const commit =
      when?.commit === null || when?.commit === undefined
        ? NOTHING
        : markup`, at commit ${code(when.commit)}`;
    const title = wordingOf(finding.rule, finding.kind)?.title ?? finding.plain;
    const gone = when === undefined ? NOTHING : markup` Gone since the scan of ${humanTime(when.startedAt)}.`;
    const more = (finding.elementsCut ?? 0) > 0 ? `, and ${finding.elementsCut} more not listed` : "";
    const selectors = codes(finding.elements.map((element) => element.selector));
    return markup`<li><p><strong>${title}</strong> on ${code(finding.page)}: ${plural(finding.elements.length, "element", "elements")} (${selectors}${more}).${gone}</p>
<p class="label">Finding ${code(finding.id)}${commit}</p></li>`;
  });
  return markup`<section aria-labelledby="fixed">
<h2 id="fixed">Fixed since the earlier scan</h2>
<ul class="fixed">${items}</ul>
</section>`;
}

function needsReviewSection(record: ScanRecord): Html {
  if (record.needsReview.length === 0) return NOTHING;
  const limit = record.limits?.elementsPerFinding ?? LIMITS.elementsPerFinding;
  const cards = record.needsReview.map((item, index) => {
    const title = item.rule.help === "" ? item.rule.id : item.rule.help;
    const id = `review-${index + 1}`;
    const count =
      item.elementsCut === undefined
        ? NOTHING
        : markup`<dt>Elements</dt>
<dd>${elementCount(item.elements.length, item.elementsCut, limit)}</dd>`;
    const elements = item.elements.map((element) =>
      elementItem(element, { label: "Why it could not be decided:", text: element.reason }),
    );
    return markup`<section class="card" aria-labelledby="${id}">
<h3 id="${id}">${title}</h3>
<dl class="facts">
${ruleFact(item.rule)}
${wcagFact(item.rule)}
<dt>Page</dt>
<dd>${code(item.page)}</dd>
${count}
</dl>
<ol class="elements">
${elements}
</ol>
</section>`;
  });
  return markup`<section aria-labelledby="needs-review">
<h2 id="needs-review">Needs review</h2>
<p>Neither axe-core nor A11y Genie's own checks could decide these. They are not problems found and they are not rules met: a person has to look.</p>
${cards}
</section>`;
}

/** The findings a person set aside, as report.md lists them under *Ignored*. */
function ignoredSection(record: ScanRecord): Html {
  if (record.ignored.length === 0) return NOTHING;
  const cards = record.ignored.map((item, index) => {
    const id = `ignored-${index + 1}`;
    const finding = item.finding;
    const title =
      finding === undefined ? item.id : (wordingOf(finding.rule, finding.kind)?.title ?? finding.plain);
    const found =
      finding === undefined
        ? markup`<dt>Now</dt>
<dd>${item.status === "fixed" ? "Fixed: this check no longer finds it." : "Not found by this scan."}</dd>`
        : markup`<dt>Impact</dt>
<dd>${finding.impact}</dd>
<dt>Page</dt>
<dd>${code(finding.page)}</dd>`;
    return markup`<section class="card" aria-labelledby="${id}">
<h3 id="${id}">${title}</h3>
<dl class="facts">
<dt>Finding</dt>
<dd>${code(item.id)}</dd>
<dt>Reason</dt>
<dd>${item.reason}</dd>
<dt>Ignored</dt>
<dd>${ignoredWhen(item.date, record.startedAt)}</dd>
${found}
</dl>
${finding === undefined ? NOTHING : findingElements(finding)}
</section>`;
  });
  return markup`<section aria-labelledby="ignored">
<h2 id="ignored">Ignored</h2>
<p>A person set these aside, each with a reason. They never change the exit and get no card, and every scan still looks for them: what it found is listed here.</p>
${cards}
</section>`;
}

/** Each narrated flow with its transcript. The Play button (spec D4) is a later part of the report. */
function flowsSection(record: ScanRecord): Html {
  if (record.workflows.length === 0) return NOTHING;
  const cards = record.workflows.map((flow, index) => {
    const id = `flow-${index + 1}`;
    return markup`<section class="card" aria-labelledby="${id}">
<h3 id="${id}">${flow.name}</h3>
<p><span class="label">File</span> ${code(flow.file)}</p>
<pre><code>${renderTranscript(flow).trimEnd()}</code></pre>
</section>`;
  });
  return markup`<section aria-labelledby="flows">
<h2 id="flows">Narrated flows</h2>
<p>Each step as a screen reader would say it, from the browser's accessibility tree. Each transcript is also a file in the scan folder.</p>
${cards}
</section>`;
}

function stoppedSection(pages: readonly RecordPage[]): Html {
  const items: Html[] = [];
  for (const page of pages) {
    for (const entry of page.stopped ?? []) {
      const [one, many, done] = STOPPED_LABEL[entry.kind];
      const examples =
        entry.examples.length === 0
          ? NOTHING
          : quoted(
              `The first ${entry.examples.length === 1 ? "one" : entry.examples.length}:`,
              // One line each, so a newline inside one cannot pass for the next.
              entry.examples.map(printableLine).join("\n"),
            );
      items.push(
        markup`<li><p>${code(page.key)}: ${plural(entry.count, one, many)}, ${done}.</p>${examples}</li>`,
      );
    }
  }
  if (items.length === 0) return NOTHING;
  return markup`<section aria-labelledby="stopped">
<h2 id="stopped">What the page tried, and was stopped</h2>
<ul class="elements">${items}</ul>
</section>`;
}

/** A sentence of pieces, every second one code (CHECKLIST_WORDS). */
function withCode(pieces: readonly string[]): HtmlValue[] {
  return pieces.map((piece, i) => (i % 2 === 1 ? code(piece) : piece));
}

/** The checklist's answers, page by page, when the scan has any (src/checklist.ts). */
function checklistSection(record: ScanRecord): Html {
  const answers = answersOf(record);
  if (answers === undefined) return NOTHING;
  return markup`<section aria-labelledby="checklist">
<h2 id="checklist">${CHECKLIST_WORDS.heading}</h2>
<p>${withCode(CHECKLIST_WORDS.intro)}</p>
${checklistRows(record, answers).map(
  ({ page, rows }) => markup`<h3>${code(page)}</h3>
<ul>
${rows.map(({ question, answer }) =>
  answer === undefined
    ? markup`<li>${question} ${CHECKLIST_WORDS.notAsked}</li>`
    : markup`<li>${question} <strong>${ANSWER_LABEL[answer.answer]}</strong>, ${answer.date}.${answer.note === undefined ? NOTHING : markup` Note: ${answer.note}`}</li>`,
)}
</ul>`,
)}
</section>`;
}

function cannotSeeSection(record: ScanRecord): Html {
  return markup`<section aria-labelledby="cannot-see">
<h2 id="cannot-see">What this scan cannot see</h2>
<p>${withCode(answersOf(record) === undefined ? CHECKLIST_WORDS.cannotSeeAsk : CHECKLIST_WORDS.cannotSeeAnswered)}</p>
<ul>
${record.cannotSee.map((line) => markup`<li>${line}</li>`)}
</ul>
</section>`;
}

/**
 * The cards of the scan, as report.md lists them: worst first, each with its type, title and file. The cards are a
 * pure function of the record, so the list is the same before and after `a11y-genie cards` writes them.
 */
function cardsSection(record: ScanRecord): Html {
  const cards = cardsOf(record);
  if (cards.length === 0) return NOTHING;
  return markup`<section aria-labelledby="cards">
<h2 id="cards">Cards</h2>
<p>One card per finding, worst first. ${code("a11y-genie cards")} writes them into the ${code(CARDS_DIR)} folder beside this report.</p>
<ol>
${cards.map((card) => markup`<li>${card.type}: ${cutText(card.title, 200)} (${code(`${CARDS_DIR}/${card.file}`)})</li>`)}
</ol>
</section>`;
}

/** The sections the report has, in order, for its table of contents. */
function contents(record: ScanRecord, open: number): Html {
  const links: [string, string][] = [["summary", "Summary"]];
  if (open > 0) links.push(["findings", "Findings, worst first"]);
  if (record.command === "check" && record.findings.some((finding) => finding.status === "fixed")) {
    links.push(["fixed", "Fixed since the earlier scan"]);
  }
  if (cardsOf(record).length > 0) links.push(["cards", "Cards"]);
  if (record.needsReview.length > 0) links.push(["needs-review", "Needs review"]);
  if (record.ignored.length > 0) links.push(["ignored", "Ignored"]);
  if (record.workflows.length > 0) links.push(["flows", "Narrated flows"]);
  if (record.pages.some((page) => (page.stopped ?? []).length > 0)) {
    links.push(["stopped", "What the page tried, and was stopped"]);
  }
  if (answersOf(record) !== undefined) links.push(["checklist", CHECKLIST_WORDS.heading]);
  links.push(["cannot-see", "What this scan cannot see"]);
  return markup`<nav aria-label="Sections of this report">
<ul>${links.map(([id, text]) => markup`<li><a href="#${id}">${text}</a></li>`)}</ul>
</nav>`;
}

/** Whether the page quotes anything from the scanned page in a grey box. */
function quotes(record: ScanRecord): boolean {
  return (
    record.findings.some((finding) => finding.status !== "fixed") ||
    record.needsReview.length > 0 ||
    record.ignored.some((item) => item.finding !== undefined) ||
    record.workflows.length > 0 ||
    record.pages.some((page) => (page.stopped ?? []).some((entry) => entry.examples.length > 0))
  );
}

/** `report.html` for `record`: one self-contained page, with its content security policy. */
export function renderHtmlReport(
  record: ScanRecord,
  shots: (path: string) => Buffer | undefined = () => undefined,
): string {
  readShot = shots;
  try {
    return renderPage(record);
  } finally {
    readShot = undefined;
  }
}

function renderPage(record: ScanRecord): string {
  const open = record.findings.filter((finding) => finding.status !== "fixed");
  const findings =
    open.length === 0
      ? NOTHING
      : markup`<section aria-labelledby="findings">
<h2 id="findings">Findings, worst first</h2>
${open.map((finding, index) => findingCard(record, finding, index))}
</section>`;
  const page = markup`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy([REPORT_CSS])}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>A11y Genie report: ${record.target.origin}</title>
<style>${Html.trusted(REPORT_CSS)}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the report</a>
<div class="page">
<header class="banner">
<p class="brand">A11y Genie</p>
<h1>Report</h1>
${scannedLines(record)}
</header>
${signedInShotsLine(record) === undefined ? NOTHING : markup`<p class="note"><strong>${signedInShotsLine(record) ?? ""}</strong></p>`}
${noIgnoresLine(record) === undefined ? NOTHING : markup`<p class="note"><strong>${noIgnoresLine(record) ?? ""}</strong></p>`}
${contents(record, open.length)}
<main id="main" tabindex="-1">
${record.pages.map(redirectParagraph)}
${optionParagraphs(record)}
${comparisonParagraphs(record)}
${summarySection(record)}
${quotes(record) ? markup`<p class="note">${QUOTE_NOTE}</p>` : NOTHING}
${findings}
${fixedSection(record)}
${cardsSection(record)}
${needsReviewSection(record)}
${ignoredSection(record)}
${flowsSection(record)}
${stoppedSection(record.pages)}
${checklistSection(record)}
${cannotSeeSection(record)}
</main>
<footer>
<p>Written by A11y Genie ${record.tool.version} from this scan's ${code("scan.json")}. It quotes HTML and text from the scanned pages, as data: read what it holds before you share it.</p>
</footer>
</div>
</body>
</html>
`;
  // Every value above is already escaped and printable; this pass holds the whole file to it. Blank lines left by
  // empty parts are dropped, outside a <pre> only: page text is escaped, so no "</pre>" can come from it.
  return printable(page.toString())
    .split(/(<pre>[\s\S]*?<\/pre>)/)
    .map((part) => (part.startsWith("<pre>") ? part : part.replace(/\n\s*\n/g, "\n")))
    .join("");
}
