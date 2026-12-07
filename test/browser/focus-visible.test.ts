import { TEST_CHANNEL } from "../helpers/test-browser.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanPage } from "../../src/axe.js";
import { withBrowser } from "../../src/browser.js";
import type { AxeScan, Finding, NeedsReview } from "../../src/finding.js";
import { FocusGuard } from "../../src/focus-guard.js";
import {
  HELD_FOR_TESTS,
  MAX_SCREENSHOT_STOPS,
  RESUME_FOR_TESTS,
  SCROLL_MARK,
  screenshotStyle,
  STILL_FOR_TESTS,
  DELAYED_REASON_FOR_TESTS,
  WITNESS_RESUME_FOR_TESTS,
  WITNESS_STILL_FOR_TESTS,
  WITNESS_FRAME_MS,
} from "../../src/focus-visible.js";
import { wordingOf } from "../../src/plain.js";
import { runScan } from "../../src/run-scan.js";
import { CANNOT_SEE } from "../../src/scan-record.js";
import { testBrowserIsInstalled, guardContext } from "../helpers/browser-guard.js";
import { startFixtureServer, type FixtureServer } from "../helpers/fixture-server.js";

// genie/focus-visible (docs/ARCHITECTURE.md, *Focus visible*) flags `outline: none` with nothing in its place; a custom box-shadow
// ring is not flagged. Each fixture page names, in its comment, what must fire. Skipped, and says so, where
// Chrome is not installed.
const hasBrowser = await testBrowserIsInstalled();

describe.skipIf(!hasBrowser)("focus visible (skipped where the test browser is not installed)", () => {
  let server: FixtureServer;
  beforeAll(async () => {
    server = await startFixtureServer();
  });
  afterAll(async () => {
    await server.close();
  });

  interface Scanned {
    result: AxeScan;
    finding: Finding | undefined;
    review: NeedsReview | undefined;
    /** What the page itself recorded, from its `body` data attributes, after the scan. */
    data: Record<string, string>;
    /** What the page's own `window.report()` said after the scan, when it has one. */
    report: string | undefined;
  }

  /**
   * Scans a fixture page, or `html` set as its content, with `tags` (`--tags`) when given. `slower` runs the page's
   * CPU that many times slower (the DevTools Protocol's CPU throttling), as a busy machine would.
   */
  async function scan(
    page: string,
    tags: string[] | null = null,
    html?: string,
    slower = 1,
  ): Promise<Scanned> {
    return withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const attempted = await guardContext(context, server.origin);
      const tab = await context.newPage();
      if (slower > 1) {
        const cdp = await context.newCDPSession(tab);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: slower });
      }
      // Before the page loads, as `runScan` does: the guard is then first in line.
      await FocusGuard.install(tab);
      await tab.goto(server.url(page));
      if (html !== undefined) await tab.setContent(html);
      const result = await scanPage(tab, undefined, tags, { maxTabs: 1000 });
      const data = (await tab.evaluate("({ ...document.body.dataset })")) as Record<string, string>;
      const report = (await tab.evaluate("window.report?.()")) as string | undefined;
      expect(attempted).toEqual([]);
      return {
        report,
        result,
        finding: result.findings.find((f) => f.rule.id === "focus-visible"),
        review: result.needsReview.find((n) => n.rule.id === "focus-visible"),
        data,
      };
    });
  }

  it("focus-custom-ok.html: a box-shadow ring, a change of background and a heavier border are not flagged", async () => {
    const { result, finding, review } = await scan("focus-custom-ok.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual(["#ring", "#fill", "#name"]);
    expect(finding).toBeUndefined();
    expect(review).toBeUndefined();
  });

  it("focus-shadow-delayed.html: a ring still in its delay inside a shadow tree is needs review, not a finding", async () => {
    const { result, finding, review } = await scan("focus-shadow-delayed.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual([
      "#host >>> #slide",
      "#host >>> #grow",
      "#host >>> #now",
    ]);
    expect(finding).toBeUndefined();
    // #slide's transition reads visible through the witness, whose style turns transitions off; #grow's animation does not.
    expect(review?.elements.map((e) => e.selector)).toEqual(["#host >>> #grow"]);
    for (const element of review?.elements ?? []) expect(element.reason).toBe(DELAYED_REASON_FOR_TESTS);
  });

  it("focus-marked.html: a ring drawn from a mark the page's focus handlers set is seen; a bare one beside it is not", async () => {
    const { result, finding } = await scan("focus-marked.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual(["#marked-first", "#marked-second", "#bare"]);
    expect(finding?.elements.map((e) => e.selector)).toEqual(["#bare"]);
  });

  it("focus-marked-scroll.html: a Tab press that scrolls leaves the witness unused, and the stop reads as before", async () => {
    const { result, finding, review } = await scan("focus-marked-scroll.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual(["#top", "#marked-low", "#native"]);
    expect(finding?.elements.map((e) => e.selector)).toEqual(["#marked-low"]);
    expect(review).toBeUndefined();
  });

  it("focus-witness-edges.html: a wide ring beside, a shadow-root animation and a caret do not fool the witness", async () => {
    const { result, finding } = await scan("focus-witness-edges.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual([
      "#wide-ring",
      "#after-wide",
      "#beside-spinner",
      "#small-field",
    ]);
    expect(finding?.elements.map((e) => e.selector)).toEqual([
      "#after-wide",
      "#beside-spinner",
      "#small-field",
    ]);
  });

  it("focus-witness-scrolled.html: on a page scrolled far down, the witness photographs the window", async () => {
    const { result, finding } = await scan("focus-witness-scrolled.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual(["#deep", "#fixed-marked", "#fixed-bare"]);
    expect(finding?.elements.map((e) => e.selector)).toEqual(["#fixed-bare"]);
  });

  it("the witness's scroll mark gives up, with no witness, on a page whose frames never come", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await tab.goto(server.url("focus-marked.html"));
      // The page's own frames stop: requestAnimationFrame never calls back, as on a hidden page.
      await tab.evaluate("window.requestAnimationFrame = () => 0");
      const started = Date.now();
      const mark = await tab.evaluate(`(${SCROLL_MARK})()`);
      expect(mark).toBeNull();
      expect(Date.now() - started).toBeLessThan(WITNESS_FRAME_MS + 2000);
    });
  });

  it("focus-hidden.html: outline: none with nothing in its place is a serious WCAG 2.4.7 finding", async () => {
    const { finding, review } = await scan("focus-hidden.html");
    expect(finding).toMatchObject({
      id: "genie/focus-visible@focus-hidden.html",
      kind: "violation",
      impact: "serious",
      rule: { source: "genie", id: "focus-visible", wcag: ["2.4.7"] },
    });
    // #kept keeps the browser's own outline.
    expect(finding?.elements.map((e) => e.selector)).toEqual(["#plain-link", "#plain-button"]);
    expect(finding?.elements[0]?.html).toContain("Read more");
    expect(finding?.elements[0]?.failure).toContain("Focus produced no visible change");
    expect(wordingOf({ source: "genie", id: "focus-visible" }, "violation")?.fix).toContain("outline: none");
    // A link that stays outside the window cannot be photographed: needs review, never a finding.
    expect(review?.elements.map((e) => e.selector)).toEqual(["#away"]);
    expect(review?.elements[0]?.reason).toContain("outside the window");
  });

  it("the browser's own focus outline is not flagged, in the page, in a shadow root and in a frame", async () => {
    for (const page of [
      "clean.html",
      "impact-mix.html",
      "walk-shadow.html",
      "walk-frame.html",
      "skip-link-ok.html",
    ]) {
      const { result, finding, review } = await scan(page);
      expect(result.walk?.stops.length, page).toBeGreaterThan(0);
      expect(finding, page).toBeUndefined();
      expect(review, page).toBeUndefined();
    }
  });

  it("focus-elsewhere.html: an indicator drawn away from the element is not seen, as What this scan cannot see says", async () => {
    // A known limit: the indicator is on a sibling 40 px away, and on a pseudo-element 12 px away, so neither a
    // style the check reads nor a pixel of the padded box changes. The fixed list names it (CANNOT_SEE).
    const { finding, review } = await scan("focus-elsewhere.html");
    expect(finding?.elements.map((e) => e.selector)).toEqual(["#save", "#help"]);
    expect(review).toBeUndefined();
    expect(CANNOT_SEE.some((line) => line.startsWith("A focus indicator drawn away from the element"))).toBe(
      true,
    );
  });

  it("focus-faint.html: a change too faint to see is needs review, not a finding", async () => {
    const { finding, review } = await scan("focus-faint.html");
    expect(finding).toBeUndefined();
    expect(review?.elements.map((e) => e.selector)).toEqual(["#faint-fill", "#faint-ring"]);
    expect(review?.elements[0]?.reason).toContain("background-color");
    expect(review?.elements[0]?.reason).toContain("too faint");
    expect(review?.impact).toBe("serious");
  });

  it("focus-animated.html: a ring that arrives by a transition or an animation is judged as it ends", async () => {
    const { result, finding, review } = await scan("focus-animated.html");
    expect(result.walk?.stops.map((s) => s.selector)).toEqual(["#slide", "#grow", "#pulse"]);
    expect(finding).toBeUndefined();
    expect(review).toBeUndefined();
  });

  it("focus-watched.html: the page hears no focus or blur from the check, and the walk is the same without it", async () => {
    // `wcag2a` and `best-practice` run every own check but this one; `wcag2aa` adds it.
    const without = await scan("focus-watched.html", ["wcag2a", "best-practice"]);
    const withIt = await scan("focus-watched.html", ["wcag2a", "best-practice", "wcag2aa"]);
    expect(without.finding).toBeUndefined();
    expect(withIt.finding?.elements.map((e) => e.selector)).toEqual(["#menu-first", "#menu-second"]);
    expect(withIt.result.walk).toEqual(without.result.walk);
    expect(withIt.data).toEqual(without.data);
    // The menu closed once, when the walk's own Tab left it, not when the check took focus off a link in it.
    expect(withIt.data.closed).toBe("1");
  });

  it("focus-listening.html: a capture listener on window, added at load, hears the same events with the check as without it", async () => {
    const without = await scan("focus-listening.html", ["wcag2a", "best-practice"]);
    const withIt = await scan("focus-listening.html", ["wcag2a", "best-practice", "wcag2aa"]);
    expect(without.finding).toBeUndefined();
    expect(withIt.finding?.elements.map((e) => e.selector)).toEqual(["#one", "#two"]);
    // The walk's own two Tabs and its wrap-around: the page hears them, and nothing the check did.
    expect(Number(without.data.focusin)).toBeGreaterThan(0);
    expect(withIt.data).toEqual(without.data);
  });

  it("focus-running.html: a running animation and transition keep their time and play state, and fire no end event", async () => {
    const read = (s: Scanned) =>
      JSON.parse(s.report ?? "null") as {
        elapsed: number;
        animations: { id: string; time: number; state: string }[];
      };
    const without = await scan("focus-running.html", ["wcag2a", "best-practice"]);
    const withIt = await scan("focus-running.html", ["wcag2a", "best-practice", "wcag2aa"]);
    expect(withIt.finding?.elements.map((e) => e.selector)).toEqual(["#one", "#two"]);
    const a = read(without);
    const b = read(withIt);
    expect(b.animations.map((x) => [x.id, x.state])).toEqual(a.animations.map((x) => [x.id, x.state]));
    expect(b.animations.map((x) => x.id).sort()).toEqual(["animation", "transition"]);
    for (const x of b.animations) {
      expect(x.state).toBe("running");
      // Each is where the page's own clock says it should be, as it is without the check: not at its end, and
      // not behind by the time the check held it still.
      expect(x.time).toBeLessThan(30_000);
      expect(Math.abs(x.time - b.elapsed)).toBeLessThan(500);
    }
    expect(withIt.data).toEqual({});
    for (const name of [
      "animationend",
      "transitionend",
      "animationcancel",
      "transitioncancel",
      "finish",
      "cancel",
    ]) {
      expect(withIt.data[name], name).toBeUndefined();
    }
    expect(withIt.data).toEqual(without.data);
  });

  /**
   * What, in the ordered log `focus-transitioning.html` keeps, the page heard that no focus change it heard can
   * explain: each such transition event, with the rule it breaks. Empty when every one follows the page's own.
   */
  function unexplained(heard: [string, string][]): string[] {
    const broken: string[] = [];
    let changes = 0;
    // Per element: its focus changes the page heard, since its last run, start or end of each kind; and whether
    // the page heard it lose focus since it last gained it.
    const since = new Map<string, Map<string, number>>();
    const left = new Map<string, boolean>();
    heard.forEach(([type, id], at) => {
      if (type === "focus" || type === "blur") {
        changes += 1;
        left.set(id, type === "blur");
        const kinds = since.get(id) ?? new Map<string, number>();
        for (const kind of ["transitionrun", "transitionstart", "transitionend"])
          kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        since.set(id, kinds);
        return;
      }
      const where = `${type} on #${id}, event ${at.toString()}`;
      if (changes === 0) broken.push(`${where}: before any focus change the page heard`);
      if (type === "transitioncancel") {
        if (left.get(id) !== true) broken.push(`${where}: the page had not heard it lose focus`);
        return;
      }
      const kinds = since.get(id) ?? new Map<string, number>();
      if ((kinds.get(type) ?? 0) === 0)
        broken.push(`${where}: a second one with no focus change of its own heard`);
      kinds.set(type, 0);
      since.set(id, kinds);
    });
    return broken;
  }

  for (const slower of [1, 6]) {
    const pace = slower === 1 ? "" : `, with the CPU ${slower.toString()} times slower`;
    it(`focus-transitioning.html: a ring by a transition is seen, and the page hears no transition event of the check's making${pace}`, async () => {
      const heard = (s: Scanned) => JSON.parse(s.report ?? "[]") as [string, string][];
      const without = heard(
        await scan("focus-transitioning.html", ["wcag2a", "best-practice"], undefined, slower),
      );
      const withScan = await scan(
        "focus-transitioning.html",
        ["wcag2a", "best-practice", "wcag2aa"],
        undefined,
        slower,
      );
      expect(withScan.finding).toBeUndefined();
      // The walk's own Tabs start the ring's transitions, and the page hears those.
      expect(without.filter(([type]) => type === "transitionrun").length).toBeGreaterThan(0);
      // With the check, every transition event the page hears follows a focus change it heard itself: none comes
      // before the first, an element starts, runs or ends at most once for each of its own, and is cancelled only
      // after the page heard it lose focus. The check's blur and refocus are not heard, so what they start or
      // cancel breaks one of the three. How many there are is not compared: that depends on the walk's pace.
      expect(unexplained(heard(withScan)), JSON.stringify(heard(withScan))).toEqual([]);
      expect(unexplained(without), JSON.stringify(without)).toEqual([]);
    }, 60_000);
  }

  // A held transition the page cancels, by changing the style under it, is the page's: putting the page back
  // must not play it again, or it comes back as an animation no style owns, over what the page set.
  for (const [hold, still, resume] of [
    ["a screenshot's hold", STILL_FOR_TESTS, RESUME_FOR_TESTS],
    ["the witness's hold", WITNESS_STILL_FOR_TESTS, WITNESS_RESUME_FOR_TESTS],
  ] as const) {
    it(`a held transition the page cancels stays cancelled when ${hold} is put back`, async () => {
      await withBrowser(TEST_CHANNEL, async (browser) => {
        const context = await browser.newContext();
        const tab = await context.newPage();
        await tab.goto(server.url("focus-hidden.html"));
        const result = (await tab.evaluate(`(async () => {
          const style = document.createElement("style");
          style.textContent = "#fading { width: 50px; height: 50px; transition: opacity 10s linear; }" +
            " #fading.fade { opacity: 0; } #fading.set { opacity: 0.5; transition: none; }";
          document.head.append(style);
          const el = document.createElement("div");
          el.id = "fading";
          document.body.append(el);
          el.getBoundingClientRect();
          el.classList.add("fade");
          await new Promise((done) => setTimeout(done, 100));
          // The check's own hold, as it runs it.
          globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el, paused: [] };
          (${still})(null);
          (${still})(["opacity"]);
          // While it is held, the page sets the opacity outright, which cancels the transition.
          el.classList.add("set");
          getComputedStyle(el).opacity;
          await new Promise((done) => setTimeout(done, 100));
          (${resume})();
          await new Promise((done) => setTimeout(done, 300));
          return { animations: el.getAnimations().length, opacity: getComputedStyle(el).opacity };
        })()`)) as { animations: number; opacity: string };
        expect(result).toEqual({ animations: 0, opacity: "0.5" });
      });
    });
  }
  // Issue 308: the guard stopped every event of an animation the check held, so a page that cancelled a held
  // transition, by setting the property outright during a screenshot, did not hear its own cancel. A screenshot's
  // hold cancels nothing itself, so that cancel is let through now.
  it("a held transition the page cancels during a screenshot's hold is heard to cancel, as without the check", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await FocusGuard.install(tab);
      await tab.goto(server.url("focus-hidden.html"));
      const guard = await FocusGuard.of(tab);
      await tab.evaluate(`(async () => {
        const style = document.createElement("style");
        style.textContent = "#fading { width: 50px; height: 50px; transition: opacity 10s linear; }" +
          " #fading.fade { opacity: 0; } #fading.set { opacity: 0.5; transition: none; }";
        document.head.append(style);
        const el = document.createElement("div");
        el.id = "fading";
        document.body.append(el);
        window.heard = [];
        for (const type of ["transitionrun", "transitionstart", "transitionend", "transitioncancel"]) {
          window.addEventListener(type, (event) => window.heard.push(type + " " + event.propertyName), true);
        }
        el.getBoundingClientRect();
        el.classList.add("fade");
        await new Promise((done) => setTimeout(done, 100));
        // The check's own hold, as it runs it: it reads what runs, the guard keeps those, then they are held.
        globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el, paused: [] };
        (${STILL_FOR_TESTS})(null);
      })()`);
      await guard.still(["opacity"]);
      await tab.evaluate(`(async () => {
        (${STILL_FOR_TESTS})(["opacity"]);
        // While it is held, the page sets the opacity outright, which cancels the transition.
        const el = document.getElementById("fading");
        el.classList.add("set");
        getComputedStyle(el).opacity;
        await new Promise((done) => setTimeout(done, 100));
        (${RESUME_FOR_TESTS})();
      })()`);
      await guard.settle();
      const heard = await tab.evaluate("new Promise((done) => setTimeout(() => done(window.heard), 200))");
      expect(heard).toEqual(["transitionrun opacity", "transitionstart opacity", "transitioncancel opacity"]);
    });
  });
  // Issue 317: the screenshot's style hid the caret by changing caret-color, which cancelled a caret-color transition
  // running on the focused element or, inherited, inside it, and started a new one when the style came off. A held
  // caret-color transition there now hides the caret itself, by its keyframes, and the style leaves caret-color alone.
  for (const hold of ["a screenshot's hold", "the witness's hold"] as const) {
    it(`${hold} hides the caret through a held caret-color transition, and the page hears nothing of it`, async () => {
      await withBrowser(TEST_CHANNEL, async (browser) => {
        const context = await browser.newContext();
        const tab = await context.newPage();
        await FocusGuard.install(tab);
        await tab.goto(server.url("focus-hidden.html"));
        const guard = await FocusGuard.of(tab);
        // A focused element, two children, and a span in the shadow tree of one of them, each with a 10 s caret-color transition;
        // the children's and the span's colours are inherited.
        await tab.evaluate(`(async () => {
          const style = document.createElement("style");
          style.textContent = "#box { caret-color: #000000; } #box, #box * { transition: caret-color 10s linear; }" +
            " #box:focus { caret-color: #ff0000; }";
          document.head.append(style);
          const box = document.createElement("div");
          box.id = "box";
          box.tabIndex = 0;
          box.contentEditable = "true";
          const child = document.createElement("span");
          child.id = "child";
          child.textContent = "text";
          const chip = document.createElement("span");
          chip.id = "chip";
          const root = chip.attachShadow({ mode: "open" });
          root.innerHTML = "<style>span { transition: caret-color 10s linear; }</style><span id=inner>inner</span>";
          box.append(child, chip);
          document.body.append(box);
          window.heard = [];
          // On the window and in the shadow root: the shadow tree's events are not composed.
          for (const type of ["transitionrun", "transitionstart", "transitionend", "transitioncancel"]) {
            for (const target of [window, root]) {
              target.addEventListener(type, (event) => window.heard.push(type + " " + event.target.id), true);
            }
          }
          box.focus();
          await new Promise((done) => setTimeout(done, 100));
          window.held = [...document.getAnimations(), ...root.getAnimations()];
          window.keyframes = () => window.held.map((animation) =>
            animation.effect.target.id + " " + animation.effect.getKeyframes().map((frame) => frame.caretColor).join(" "));
          const inner = root.getElementById("inner");
          window.colours = () => [box, child, chip, inner].map((el) => el.id + " " + getComputedStyle(el).caretColor);
          window.before = window.keyframes();
          globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el: box, paused: [] };
        })()`);
        const [still, resume] =
          hold === "a screenshot's hold"
            ? [STILL_FOR_TESTS, RESUME_FOR_TESTS]
            : [WITNESS_STILL_FOR_TESTS, WITNESS_RESUME_FOR_TESTS];
        const names = (await tab.evaluate(`(${still})(null)`)) as string[];
        expect(names).toEqual(["caret-color", "caret-color", "caret-color", "caret-color"]);
        await guard.still(names);
        const result = await tab.evaluate(`(${still})(${JSON.stringify(names)})`);
        const during = (await tab.evaluate("window.colours()")) as string[];
        if (hold === "a screenshot's hold") {
          expect(result).toBe("caret");
          await tab.screenshot({ caret: "initial", style: screenshotStyle(result) });
        }
        const after = (await tab.evaluate(`(async () => {
          await new Promise((done) => setTimeout(done, 100));
          (${resume})();
          return {
            before: window.before,
            keyframes: window.keyframes(),
            states: window.held.map((animation) => animation.effect.target.id + " " + animation.playState),
          };
        })()`)) as { before: string[]; keyframes: string[]; states: string[] };
        await guard.settle();
        const heard = (await tab.evaluate(
          "new Promise((done) => setTimeout(() => done(window.heard), 200))",
        )) as string[];
        // Hidden while held, on the element, on its child and in the shadow tree.
        expect(during).toEqual([
          "box rgba(0, 0, 0, 0)",
          "child rgba(0, 0, 0, 0)",
          "chip rgba(0, 0, 0, 0)",
          "inner rgba(0, 0, 0, 0)",
        ]);
        // Its own keyframes back, and running on, neither cancelled nor started again.
        expect(after.keyframes).toEqual(after.before);
        expect(after.states.sort()).toEqual([
          "box running",
          "child running",
          "chip running",
          "inner running",
        ]);
        expect(heard.sort()).toEqual([
          "transitionrun box",
          "transitionrun child",
          "transitionrun chip",
          "transitionrun inner",
          "transitionstart box",
          "transitionstart child",
          "transitionstart chip",
          "transitionstart inner",
        ]);
      });
    });
  }
  // The keyframes are the page's own: a screenshot that fails still puts them back.
  it("focus-caret-running.html: a caret-color transition's keyframes are put back when the screenshot fails", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const attempted = await guardContext(context, server.origin);
      const tab = await context.newPage();
      await FocusGuard.install(tab);
      await tab.goto(server.url("focus-caret-running.html"));
      // The screenshot fails, after reading the keyframes as they are when it is taken: hidden.
      let whenTaken: string[] | null = null;
      const failing = tab as unknown as { screenshot: () => Promise<Buffer> };
      failing.screenshot = async () => {
        whenTaken = JSON.parse((await tab.evaluate("window.report()")) as string) as string[] | null;
        throw new Error("the screenshot failed");
      };
      const result = await scanPage(tab, undefined, ["wcag2a", "best-practice", "wcag2aa"], {
        maxTabs: 1000,
      });
      const keyframes = JSON.parse((await tab.evaluate("window.report()")) as string) as string[] | null;
      expect(attempted).toEqual([]);
      // The check reached the field, and its screenshot failed there.
      expect(
        result.needsReview.find((n) => n.rule.id === "focus-visible")?.elements.map((e) => e.selector),
      ).toEqual(["#name"]);
      expect(whenTaken).toEqual(["transparent", "transparent"]);
      expect(keyframes).toEqual(["rgb(0, 0, 0)", "rgb(204, 0, 0)"]);
    });
  });
  // Issue #193: the guard stopped the events of every animation under a name the check held, so a transition the
  // page started itself, under that name, while the page was held, went unheard. Only the events of the animations
  // the check holds are stopped now; a transition the page starts meanwhile, on the same property, is heard whole.
  it("a transition the page starts while the check holds the page still is heard whole, under the held name too", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      // Before the page loads, as `runScan` does: the guard is then first in line.
      await FocusGuard.install(tab);
      await tab.goto(server.url("focus-hidden.html"));
      const guard = await FocusGuard.of(tab);
      // A ring that comes in over 10 s, and a box beside it with a 20 ms transition on the same property.
      await tab.evaluate(`(async () => {
        const style = document.createElement("style");
        style.textContent = "#ring, #box { outline: 3px solid #ffffff; } #ring { transition: outline-color 10s linear; }" +
          " #box { transition: outline-color 20ms linear; } .on { outline-color: #000000 !important; }";
        document.head.append(style);
        for (const id of ["ring", "box"]) {
          const el = document.createElement("div");
          el.id = id;
          el.textContent = id;
          document.body.append(el);
        }
        window.heard = [];
        for (const type of ["transitionrun", "transitionstart", "transitionend", "transitioncancel"]) {
          window.addEventListener(type, (event) => window.heard.push(type + " " + event.target.id), true);
        }
        document.getElementById("ring").getBoundingClientRect();
        document.getElementById("ring").classList.add("on");
        await new Promise((done) => setTimeout(done, 100));
      })()`);
      // The check's own hold, as it runs it: it reads what runs, the guard keeps those, then the ring is set to its end.
      await tab.evaluate(`
        globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el: document.getElementById("ring"), paused: [] };
        (${STILL_FOR_TESTS})(null);
      `);
      await guard.still(["outline-color"]);
      await tab.evaluate(`(async () => {
        (${STILL_FOR_TESTS})(["outline-color"]);
        // The page starts its own transition on the box while the ring is held, and it ends while it is held.
        const box = document.getElementById("box");
        box.getBoundingClientRect();
        box.classList.add("on");
        await new Promise((done) => setTimeout(done, 200));
        (${RESUME_FOR_TESTS})();
      })()`);
      await guard.settle();
      const heard = (await tab.evaluate(
        "new Promise((done) => setTimeout(() => done(window.heard), 200))",
      )) as string[];
      // The box's run, start and end, as without the check; of the ring, only what the page heard before the hold.
      expect(heard.filter((event) => event.endsWith(" box"))).toEqual([
        "transitionrun box",
        "transitionstart box",
        "transitionend box",
      ]);
      expect(heard.filter((event) => event.endsWith(" ring"))).toEqual([
        "transitionrun ring",
        "transitionstart ring",
      ]);
    });
  });

  // Issue 305: the check turned transitions off on the whole page for each screenshot, and from its blur until its
  // refocus, so a change the page made then ran no transition. Now transitions are off only on the focused element
  // during a screenshot, and on the whole page only within the one call that blurs or refocuses.
  it("focus-beside-changing.html: a change the page makes while the check runs runs its transition", async () => {
    const { report, finding } = await scan("focus-beside-changing.html", [
      "wcag2a",
      "best-practice",
      "wcag2aa",
    ]);
    expect(finding).toBeUndefined();
    const counts = JSON.parse(report ?? "{}") as { changed: number; ran: number };
    // The check runs long enough for the page to change the box several times.
    expect(counts.changed).toBeGreaterThanOrEqual(5);
    // Each change runs a transition. One can be missed: the guard cannot always tell a 20 ms transition the page
    // starts on the box from one of the box's own the check holds (docs/ARCHITECTURE.md).
    expect(counts.ran, JSON.stringify(counts)).toBeGreaterThanOrEqual(counts.changed - 1);
  }, 60_000);

  it("focus-caret-transition.html: hiding the caret for a screenshot starts no transition, on fields that transition every property", async () => {
    const heard = (s: Scanned) => JSON.parse(s.report ?? "[]") as string[];
    const withScan = await scan("focus-caret-transition.html", ["wcag2a", "best-practice", "wcag2aa"]);
    expect(withScan.finding).toBeUndefined();
    expect(heard(withScan).filter((event) => event.endsWith(" caret-color"))).toEqual([]);
  }, 60_000);
  // A short transition the page starts on the element whose transition the check holds can run and end within one
  // frame: by the time its run is dispatched it is gone from getAnimations(), and the guard took the run for the held
  // transition's. A held transition was running before it was held, so it cannot fire a run: every run is heard now.
  it("a short transition the page starts on a held element, on the held property, is heard to run", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await FocusGuard.install(tab);
      await tab.goto(server.url("focus-hidden.html"));
      const guard = await FocusGuard.of(tab);
      await tab.evaluate(`(async () => {
        const style = document.createElement("style");
        style.textContent = "#ring { outline: 3px solid #ffffff; transition: outline-color 10s linear; }" +
          " #ring.on { outline-color: #000000; } #ring.quick { outline-color: #cc0000; transition: outline-color 5ms linear; }";
        document.head.append(style);
        const el = document.createElement("div");
        el.id = "ring";
        el.textContent = "ring";
        document.body.append(el);
        window.runs = 0;
        window.addEventListener("transitionrun", () => (window.runs += 1), true);
        el.getBoundingClientRect();
        el.classList.add("on");
        await new Promise((done) => setTimeout(done, 100));
      })()`);
      expect(await tab.evaluate("window.runs")).toBe(1);
      await tab.evaluate(`
        globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el: document.getElementById("ring"), paused: [] };
        (${STILL_FOR_TESTS})(null);
      `);
      await guard.still(["outline-color"]);
      await tab.evaluate(`(async () => {
        (${STILL_FOR_TESTS})(["outline-color"]);
        // While the ring is held, the page sends it to another colour in 5 ms: the held transition is cancelled, and
        // the new one runs and ends before the next frame.
        document.getElementById("ring").classList.add("quick");
        await new Promise((done) => setTimeout(done, 200));
        (${RESUME_FOR_TESTS})();
      })()`);
      await guard.settle();
      const runs = await tab.evaluate("new Promise((done) => setTimeout(() => done(window.runs), 200))");
      expect(runs).toBe(2);
    });
  });

  // Issue #306: animation and transition events inside a shadow tree are not composed, so they never reach the
  // guard on the window, and a listener of the page's inside the tree heard the events the check's hold made. Inside
  // a shadow tree the check now holds an animation where no phase or iteration boundary is crossed, so none fires.
  describe("inside a shadow tree, holding the page still fires no animation event", () => {
    /**
     * Puts `css` and an element `#it` with `className` in an open shadow root, waits `wait` ms, holds the page as
     * the check does (with `#it` as the stop, or another element when `own` is false) for 100 ms, and puts it back.
     * Returns what the shadow root's listener heard during the hold and the put-back, and `#it`'s animation time
     * just before the hold and while held. `setup`, when given, runs on `#it`'s animation as soon as it starts.
     */
    async function holdInShadow(css: string, wait: number, own: boolean, setup = "") {
      return withBrowser(TEST_CHANNEL, async (browser) => {
        const context = await browser.newContext();
        const tab = await context.newPage();
        await FocusGuard.install(tab);
        await tab.goto(server.url("focus-hidden.html"));
        const guard = await FocusGuard.of(tab);
        await tab.evaluate(`(async () => {
          const host = document.createElement("div");
          document.body.append(host);
          const root = host.attachShadow({ mode: "open" });
          root.innerHTML = "<style>" + ${JSON.stringify(css)} + "</style><div id=it>it</div><div id=other>other</div>";
          window.heard = [];
          const types = ["transitionrun", "transitionstart", "transitionend", "transitioncancel", "animationstart",
            "animationiteration", "animationend", "animationcancel"];
          for (const type of types) root.addEventListener(type, (event) => window.heard.push(type), true);
          window.it = root.getElementById("it");
          window.other = root.getElementById("other");
          window.it.getBoundingClientRect();
          window.it.classList.add("on");
          ${setup === "" ? "" : `(${setup})(window.it.getAnimations()[0]);`}
          await new Promise((done) => setTimeout(done, ${wait.toString()}));
        })()`);
        const result = (await tab.evaluate(`(async () => {
          const animation = window.it.getAnimations()[0];
          const before = animation.currentTime;
          const already = window.heard.length;
          globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el: ${own ? "window.it" : "window.other"}, paused: [] };
          (${STILL_FOR_TESTS})(null);
          return { before, already };
        })()`)) as { before: number; already: number };
        await guard.still(["outline-color", "pulse"]);
        const held = (await tab.evaluate(
          `(async () => {
          (${STILL_FOR_TESTS})(["outline-color", "pulse"]);
          const animation = window.it.getAnimations()[0];
          const at = animation.currentTime;
          await new Promise((done) => setTimeout(done, 100));
          (${RESUME_FOR_TESTS})();
          // Two frames, for the events the put-back would have queued.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          return { at, heard: window.heard.slice(${result.already.toString()}) };
        })()`,
        )) as { at: number; heard: string[] };
        await guard.settle();
        return { before: result.before, at: held.at, heard: held.heard };
      });
    }

    it("a transition on the element is held 1 ms before its end, and the page hears nothing of it", async () => {
      const { before, at, heard } = await holdInShadow(
        "#it { outline: 3px solid #ffffff; transition: outline-color 10s linear; } #it.on { outline-color: #000000; }",
        100,
        true,
      );
      expect(before).toBeLessThan(5_000);
      expect(at).toBe(9_999);
      expect(heard).toEqual([]);
    });

    it("an animation of three 1 s iterations stays in its current iteration, held 1 ms before its end, and fires no iteration event", async () => {
      const { before, at, heard } = await holdInShadow(
        "@keyframes pulse { from { opacity: 1; } to { opacity: 0.5; } } #it.on { animation: pulse 1s linear 3 alternate; }",
        1_300,
        true,
      );
      // In its second iteration (1 s to 2 s) when held, and still in it while held.
      expect(before).toBeGreaterThan(1_000);
      expect(before).toBeLessThan(1_900);
      expect(at).toBe(1_999);
      expect(heard).toEqual([]);
    });

    it("an infinite animation on the element is held where it is; one beside it at its first keyframe", async () => {
      const css =
        "@keyframes pulse { from { opacity: 1; } to { opacity: 0.5; } } #it.on { animation: pulse 1s linear infinite alternate; }";
      const own = await holdInShadow(css, 1_300, true);
      expect(own.at).toBeCloseTo(own.before, -2);
      expect(own.heard).toEqual([]);
      // Beside the element, in its second iteration, which runs backwards: 1 ms before that iteration's end.
      const beside = await holdInShadow(css, 1_300, false);
      expect(beside.at).toBe(1_999);
      expect(beside.heard).toEqual([]);
    });

    // Issue 316: the hold worked an animation's iteration out from its delay and duration alone, so one whose
    // iterationStart a script had set was held in another iteration, across a boundary, and the page heard it.
    it("an animation whose script set its iterationStart is held within its current iteration, and fires no event", async () => {
      const css = (direction: string) =>
        `@keyframes pulse { from { opacity: 1; } to { opacity: 0.5; } } #it.on { animation: pulse 1s linear 3 ${direction}; }`;
      const halfway = "(animation) => animation.effect.updateTiming({ iterationStart: 0.5 })";
      // Its first iteration runs from 0.5 to 1, so it ends at 500 ms: on the element, held 1 ms before that.
      const own = await holdInShadow(css("normal"), 200, true, halfway);
      expect(own.before).toBeLessThan(450);
      expect(own.at).toBe(499);
      expect(own.heard).toEqual([]);
      // Beside the element, at 700 ms it is in its second iteration (500 ms to 1500 ms), which runs backwards under
      // alternate: 1 ms before that iteration's end.
      const beside = await holdInShadow(css("alternate"), 700, false, halfway);
      expect(beside.before).toBeGreaterThan(500);
      expect(beside.before).toBeLessThan(1_400);
      expect(beside.at).toBe(1_499);
      expect(beside.heard).toEqual([]);
    });
  });

  it("a held animation whose time ran out ends where it would have, and does not start again", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await tab.goto(server.url("focus-hidden.html"));
      const result = (await tab.evaluate(`(async () => {
        const el = document.body;
        const animation = el.animate([{ opacity: 1 }, { opacity: 0.5 }], { duration: 150 });
        let finished = 0;
        animation.onfinish = () => (finished += 1);
        await new Promise((done) => setTimeout(done, 50));
        // The check's own hold and put-back, as it runs them, held past the animation's end.
        globalThis[${JSON.stringify(HELD_FOR_TESTS)}] = { el, paused: [] };
        (${STILL_FOR_TESTS})(null);
        (${STILL_FOR_TESTS})([""]);
        await new Promise((done) => setTimeout(done, 300));
        (${RESUME_FOR_TESTS})();
        const right = { state: animation.playState, time: animation.currentTime };
        await new Promise((done) => setTimeout(done, 300));
        return { ...right, finished };
      })()`)) as { state: string; time: number; finished: number };
      expect(result.state).toBe("finished");
      expect(result.time).toBe(150);
      expect(result.finished).toBe(1);
    });
  });

  it("the walk and the trap check read the same with the check as without it", async () => {
    for (const page of [
      "trap.html",
      "trap-stuck.html",
      "walk-order.html",
      "walk-shadow.html",
      "walk-frame.html",
    ]) {
      const without = await scan(page, ["wcag2a", "best-practice"]);
      const withIt = await scan(page, ["wcag2a", "best-practice", "wcag2aa"]);
      expect(withIt.result.walk, page).toEqual(without.result.walk);
      const trap = (s: Scanned): Finding | undefined =>
        s.result.findings.find((f) => f.rule.id === "keyboard-trap");
      expect(trap(withIt), page).toEqual(trap(without));
    }
    // Ten scans, each in a browser of its own.
  }, 120_000);

  it("--tags without its tags does not run it; wcag2aa, cat.keyboard or wcag247 does", async () => {
    expect((await scan("focus-hidden.html", ["wcag2a"])).finding).toBeUndefined();
    expect((await scan("focus-hidden.html", ["best-practice"])).review).toBeUndefined();
    for (const tag of ["wcag2aa", "cat.keyboard", "wcag247"]) {
      expect((await scan("focus-hidden.html", [tag])).finding?.elements, tag).toHaveLength(2);
    }
  });

  it(`takes screenshots of the first ${MAX_SCREENSHOT_STOPS.toString()} stops; the rest are needs review`, async () => {
    const extra = 3;
    const buttons = Array.from(
      { length: MAX_SCREENSHOT_STOPS + extra },
      (_, i) => `<p><button id="b${i.toString()}" type="button">Button ${i.toString()}</button></p>`,
    ).join("");
    const html = `<!doctype html><html lang="en"><head><title>Many</title><style>button:focus { outline: none; }</style></head><body><main>${buttons}</main></body></html>`;
    const { result, finding, review } = await scan("clean.html", ["wcag2aa"], html);
    expect(result.walk?.stops).toHaveLength(MAX_SCREENSHOT_STOPS + extra);
    expect(finding?.elements).toHaveLength(MAX_SCREENSHOT_STOPS);
    expect(review?.elements.map((e) => e.selector)).toEqual(
      Array.from({ length: extra }, (_, i) => `#b${(MAX_SCREENSHOT_STOPS + i).toString()}`),
    );
    expect(review?.elements[0]?.reason).toContain(`first ${MAX_SCREENSHOT_STOPS.toString()} Tab stops`);
  }, 90_000);

  it("the screenshots stay in memory: none reaches the scan's record", async () => {
    const attempted: string[][] = [];
    const record = await runScan({
      url: server.url("focus-hidden.html"),
      channel: TEST_CHANNEL,
      onContext: async (context) => {
        attempted.push(await guardContext(context, server.origin));
      },
    });
    expect(attempted.flat()).toEqual([]);
    expect(record.findings.some((f) => f.rule.id === "focus-visible")).toBe(true);
    const text = JSON.stringify(record);
    // A PNG's first bytes, raw and in base64.
    expect(text).not.toContain("iVBORw0KGgo");
    expect(text).not.toContain("PNG\\r\\n");
  });

  it("focus-hidden.html: with the early guard install failed, its stops are needs review, never a finding", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const attempted = await guardContext(context, server.origin);
      const tab = await context.newPage();
      // The install is made to fail once; `FocusGuard.of` then adds a late guard, and marks it.
      const real = context.newCDPSession.bind(context);
      let failures = 1;
      context.newCDPSession = (async (...args: Parameters<typeof real>) => {
        if (failures-- > 0) throw new Error("install stubbed to fail");
        return real(...args);
      }) as typeof real;
      await FocusGuard.install(tab).catch(() => undefined);
      await tab.goto(server.url("focus-hidden.html"));
      const result = await scanPage(tab, undefined, null, { maxTabs: 1000 });
      expect(attempted).toEqual([]);
      expect(result.findings.find((f) => f.rule.id === "focus-visible")).toBeUndefined();
      const review = result.needsReview.find((n) => n.rule.id === "focus-visible");
      expect(review?.elements.some((e) => e.selector === "#plain-link")).toBe(true);
      expect(review?.elements.find((e) => e.selector === "#plain-link")?.reason).toContain(
        "may have heard the check",
      );
    });
  });

  it("a page with no early guard at all reads the same: late, needs review, no finding", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await tab.goto(server.url("focus-hidden.html"));
      const result = await scanPage(tab, undefined, null, { maxTabs: 1000 });
      expect(result.findings.find((f) => f.rule.id === "focus-visible")).toBeUndefined();
      expect(result.needsReview.find((n) => n.rule.id === "focus-visible")?.elements.length).toBeGreaterThan(
        0,
      );
    });
  });

  it("an install made after the page loaded is late too: needs review, no finding", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const attempted = await guardContext(context, server.origin);
      const tab = await context.newPage();
      await tab.goto(server.url("focus-hidden.html"));
      // Installed, but after the load: no document has the guard's world, so the guard is added now, behind the
      // page's own listeners, and must say it is late.
      await FocusGuard.install(tab);
      const result = await scanPage(tab, undefined, null, { maxTabs: 1000 });
      expect(attempted).toEqual([]);
      expect(result.findings.find((f) => f.rule.id === "focus-visible")).toBeUndefined();
      const review = result.needsReview.find((n) => n.rule.id === "focus-visible");
      expect(review?.elements.find((e) => e.selector === "#plain-link")?.reason).toContain(
        "may have heard the check",
      );
    });
  });

  it("a failure after focus was given back is that stop's own: the later stops are still looked at", async () => {
    await withBrowser(TEST_CHANNEL, async (browser) => {
      const context = await browser.newContext();
      const attempted = await guardContext(context, server.origin);
      const tab = await context.newPage();
      await FocusGuard.install(tab);
      await tab.goto(server.url("focus-hidden.html"));
      // The first stop's second screenshot, the unfocused one, is not a PNG: it is taken before focus is given
      // back, and fails to decode after.
      const real = tab.screenshot.bind(tab);
      let calls = 0;
      tab.screenshot = (async (...args: Parameters<typeof real>) => {
        calls += 1;
        if (calls === 2) return Buffer.from("not a PNG");
        return real(...args);
      }) as typeof real;
      const result = await scanPage(tab, undefined, null, { maxTabs: 1000 });
      expect(attempted).toEqual([]);
      const finding = result.findings.find((f) => f.rule.id === "focus-visible");
      const review = result.needsReview.find((n) => n.rule.id === "focus-visible");
      expect(finding?.elements.map((e) => e.selector)).toEqual(["#plain-button"]);
      expect(review?.elements.map((e) => [e.selector, e.reason])).toEqual([
        ["#plain-link", expect.stringContaining("could not take or compare the screenshots")],
        ["#away", expect.stringContaining("outside the window")],
      ]);
      expect(JSON.stringify(review)).not.toContain("could not give focus back");
    });
  });
});
