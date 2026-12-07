/**
 * The guard that keeps the page from hearing the focus-visible check take focus off an element and give it back.
 *
 * The check blurs each stop and focuses it again (src/focus-visible.ts). While it does, `blur`, `focusout`,
 * `focus` and `focusin` must reach no handler of the page's. A listener on `window` in the capture phase runs
 * first, in the order listeners were added, so a guard added only when the check runs is behind any listener the
 * page added at load. This one is installed at document start, dormant, in an isolated world of its own, through
 * `Page.addScriptToEvaluateOnNewDocument`: it is first in line in every document the page opens, frames
 * included. While the check holds it (`hold`), each of its listeners calls `stopImmediatePropagation()`;
 * otherwise it does nothing.
 *
 * The listeners are added from an isolated world, but they are on the page's own `window`, and the browser keeps
 * one list of listeners per target: a listener of the isolated world that stops an event stops the page's
 * own main-world listeners after it (test/browser/focus-visible.test.ts, `focus-listening.html`).
 *
 * `FocusGuard.install(page)` must run before the page navigates, for the guard to be first. `FocusGuard.of(page)`
 * is what the scan uses: the guard installed on that page, or, for a page that has already loaded (a caller
 * that did not install one), a late guard added to the documents now open, behind whatever the page added.
 */

import type { CDPSession, Page } from "playwright-core";

/** The isolated world the guard lives in; the reader's world (src/walk.ts) is another. */
export const GUARD_WORLD = "a11y-genie-guard";

/** Where, in the isolated world's own global object, the guard keeps whether it is held. */
const STATE = "__a11yGenieGuard";

/** The events of animations and transitions that setting an animation to its end and back can fire. */
const ANIMATION_EVENTS = [
  "animationstart",
  "animationiteration",
  "animationend",
  "animationcancel",
  "transitionrun",
  "transitionstart",
  "transitionend",
  "transitioncancel",
];

/**
 * Runs in each document, in the guard's world. Idempotent: a second run adds nothing.
 *
 * Animation events are stopped by the animation they come from (issue #193). The check names what it is about to
 * hold, and `capture` keeps, in this world, the animations running under those names, before the check holds any
 * of them: one paused at its end is no longer listed by `getAnimations()`. From then on (`exact`), an event is
 * stopped only when it is theirs, and the events of a transition the page starts on another element, under any
 * name, pass as without the check. The check holds only animations it saw running before `capture`
 * (src/focus-visible.ts).
 */
const SOURCE = `(() => {
  if (globalThis.${STATE}) return;
  const state = { held: false, names: [], exact: false, still: [], kept: [] };
  Object.defineProperty(globalThis, ${JSON.stringify(STATE)}, { value: state });
  const stop = (event) => { if (state.held) event.stopImmediatePropagation(); };
  // DOMFocusIn and DOMFocusOut too: Chrome still fires them, beside focusin and focusout (checked at Chrome 159).
  for (const type of ["blur", "focusout", "focus", "focusin", "DOMFocusIn", "DOMFocusOut"]) {
    window.addEventListener(type, stop, true);
  }
  const nameOf = (animation) => animation.animationName ?? animation.transitionProperty ?? "";
  // The document and every open shadow root in it: a document's getAnimations() does not reach into them.
  const roots = () => {
    const found = [document];
    for (let i = 0; i < found.length; i++) {
      const walker = document.createTreeWalker(found[i], NodeFilter.SHOW_ELEMENT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.shadowRoot) found.push(node.shadowRoot);
    }
    return found;
  };
  // Keeps, under "which", the animations under "names" that run or are paused now: the ones the check holds.
  state.capture = (which, names) => {
    const kept = [];
    for (const root of roots()) {
      let animations = [];
      try { animations = root.getAnimations(); } catch (e) { animations = []; }
      for (const animation of animations) {
        try {
          if (names.includes(nameOf(animation)) && ["running", "paused"].includes(animation.playState)) kept.push(animation);
        } catch (e) {}
      }
    }
    state[which] = kept;
    state.exact = true;
  };
  const sameSource = (event, animation) => {
    const effect = animation.effect;
    return !!effect && effect.target === event.target && (effect.pseudoElement ?? "") === (event.pseudoElement ?? "") &&
      nameOf(animation) === (event.animationName ?? event.propertyName);
  };
  // Whether an event comes from an animation the check holds. When the page has started another one under the
  // same name on the same element, a start is that one's, and an end or a cancel is the held one's only if the held
  // one has ended or been cancelled.
  const fromHeld = (event) => {
    const held = [...state.still, ...state.kept].filter((animation) => sameSource(event, animation));
    if (held.length === 0) return false;
    let others = [];
    try {
      others = event.target.getAnimations().filter((animation) => sameSource(event, animation) && !held.includes(animation));
    } catch (e) { others = []; }
    if (others.length === 0) return true;
    if (event.type.endsWith("end")) return held.some((animation) => animation.playState === "finished");
    if (event.type.endsWith("cancel")) return held.some((animation) => animation.playState === "idle");
    return false;
  };
  // Whether a cancel is let through as the page's own: a screenshot's hold cancels nothing but the caret, so a cancel
  // of an animation only it holds comes from a style the page changed (issue 308). Two kinds stay stopped, whoever
  // causes them: on the element and name of an animation "keep" holds, as the blur cancels (issue 197); and of
  // caret-color on the focused element or inside it, which the screenshot style changes to hide the caret, and which
  // its children inherit (issue 317).
  const pagesCancel = (event) => {
    if (!event.type.endsWith("cancel")) return false;
    if (state.kept.some((animation) => sameSource(event, animation))) return false;
    if (event.propertyName === "caret-color") {
      try { if (event.target.closest(":focus")) return false; } catch (e) { return false; }
    }
    return true;
  };
  // The animation and transition events the check provokes by holding the page still.
  const stopHeld = (event) => {
    const name = event.animationName ?? event.propertyName;
    if (!state.names.includes(name)) return;
    // A held animation was running before it was held, so it cannot fire a run: every run is the page's own, even one
    // so short it is gone from getAnimations() by the time its run is dispatched.
    if (event.type === "transitionrun") return;
    if (state.exact && pagesCancel(event)) return;
    if (!state.exact || fromHeld(event)) event.stopImmediatePropagation();
  };
  for (const type of ${JSON.stringify(ANIMATION_EVENTS)}) window.addEventListener(type, stopHeld, true);
})();`;

/** The longest `settle` waits for frames that do not come, in milliseconds. */
const FRAME_CAP_MS = 10_000;

const sessions = new WeakMap<Page, Promise<FocusGuard>>();

export class FocusGuard {
  /**
   * True when this guard was not in place before the page loaded: the early install did not happen, it failed,
   * or it came after the page had loaded, so no document has its world and `reach` added the guard now. It then
   * sits behind the page's own window-level listeners, which can hear the check's blur and
   * refocus, so `hold` cannot promise the page heard nothing. The focus-visible check reads this.
   */
  late = false;

  /** The guard's worlds now alive: the page's documents, one each. */
  private readonly contexts = new Set<number>();

  private constructor(private readonly session: CDPSession) {
    session.on("Runtime.executionContextCreated", ({ context }) => {
      if (context.name === GUARD_WORLD) this.contexts.add(context.id);
    });
    session.on("Runtime.executionContextDestroyed", ({ executionContextId }) => {
      this.contexts.delete(executionContextId);
    });
    session.on("Runtime.executionContextsCleared", () => {
      this.contexts.clear();
    });
  }

  /** Installs the guard for every document `page` opens from now on. Call it before `page.goto`. */
  static install(page: Page): Promise<FocusGuard> {
    let found = sessions.get(page);
    if (found === undefined) {
      found = FocusGuard.open(page);
      sessions.set(page, found);
      found.catch(() => sessions.delete(page));
    }
    return found;
  }

  /** The guard installed on `page`, or a late one on the documents it has open now. */
  static async of(page: Page): Promise<FocusGuard> {
    // An install that failed was removed from `sessions`, so a page without a settled early install is late.
    const early = sessions.has(page);
    const guard = await FocusGuard.install(page);
    if (!early) guard.late = true;
    await guard.reach();
    return guard;
  }

  private static async open(page: Page): Promise<FocusGuard> {
    const session = await page.context().newCDPSession(page);
    try {
      const guard = new FocusGuard(session);
      await session.send("Page.enable");
      await session.send("Runtime.enable");
      await session.send("Page.addScriptToEvaluateOnNewDocument", { source: SOURCE, worldName: GUARD_WORLD });
      return guard;
    } catch (error) {
      await session.detach().catch(() => undefined);
      throw error;
    }
  }

  /**
   * Makes sure every open document has the guard: when it was installed before the page loaded they all do, and
   * this is one call; on a page that loaded without it, each frame gets the guard now, behind the page's own
   * listeners, so the guard is late, whatever the install was.
   */
  private async reach(): Promise<void> {
    if (this.contexts.size > 0) return;
    this.late = true;
    const { frameTree } = await this.session.send("Page.getFrameTree");
    const frames = [frameTree];
    for (let i = 0; i < frames.length; i++) frames.push(...(frames[i]?.childFrames ?? []));
    for (const { frame } of frames) {
      try {
        const { executionContextId } = await this.session.send("Page.createIsolatedWorld", {
          frameId: frame.id,
          worldName: GUARD_WORLD,
        });
        this.contexts.add(executionContextId);
        await this.session.send("Runtime.evaluate", { expression: SOURCE, contextId: executionContextId });
      } catch {
        // A frame that went away, or one in another process, is not one the check can read either.
      }
    }
  }

  /**
   * Switches the guard on (`true`) or off in every document: while on, the page hears no focus event. Switching
   * on throws when it could not reach every document, so the check does not blur a page it cannot shield.
   */
  async hold(held: boolean): Promise<void> {
    let failed = this.contexts.size === 0;
    for (const contextId of [...this.contexts]) {
      try {
        const { exceptionDetails } = await this.session.send("Runtime.evaluate", {
          expression: `globalThis.${STATE}.held = ${held ? "true" : "false"}`,
          contextId,
        });
        if (exceptionDetails !== undefined) failed = true;
      } catch {
        this.contexts.delete(contextId);
        failed = true;
      }
    }
    if (held && failed) throw new Error("the focus guard could not be switched on");
  }

  /** Whether `still` named any animation, so `settle` has events to wait for. */
  private named = false;

  /** The names `keep` holds, from before the check's blur until `release`, beside the ones `still` names. */
  private kept: string[] = [];

  /**
   * Names the animations and transitions (by `animationName` and `propertyName`) whose events the page must not
   * hear while the check holds them still: until `settle`. An empty list names none. The names `keep` holds stay
   * held beside them. In the same step, keeps the animations running under them: the check then holds only
   * animations it saw running before this call (src/focus-visible.ts), so every one it holds is kept here.
   */
  async still(names: readonly string[]): Promise<void> {
    this.named = names.length > 0;
    // In one step in each document: the names, and the animations running under them, kept before any is held.
    await this.everywhere(
      `globalThis.${STATE}.names = ${JSON.stringify([...names, ...this.kept])}; ` +
        `globalThis.${STATE}.capture("still", ${JSON.stringify(names)})`,
      false,
    );
  }

  /**
   * Holds the events of the transitions and animations running before the check's blur, by name, until `release`.
   * The blur changes the focus style under a transition that is running, and the browser cancels it a frame later:
   * that `transitioncancel` is the check's making, and nothing a screenshot holds is still running by then.
   */
  async keep(names: readonly string[]): Promise<void> {
    this.kept = [...names];
    // In one step in each document, as `still` does.
    await this.everywhere(
      `globalThis.${STATE}.names = ${JSON.stringify(this.kept)}; ` +
        `globalThis.${STATE}.capture("kept", ${JSON.stringify(this.kept)})`,
      false,
    );
  }

  /** Lets go of what `keep` held, once the browser has dispatched the events queued since (as `settle` waits). */
  async release(): Promise<void> {
    if (this.kept.length === 0) return;
    await this.frames();
    this.kept = [];
    await this.everywhere(`globalThis.${STATE}.kept = []`, false);
    await this.names([]);
  }

  /**
   * Stops the events under `names`: all of them until `capture` has kept the animations held, or, with `exact`, only
   * those of the animations already kept.
   */
  private async names(names: readonly string[], exact = false): Promise<void> {
    await this.everywhere(
      `globalThis.${STATE}.names = ${JSON.stringify(names)}; globalThis.${STATE}.exact = ${exact ? "true" : "false"}`,
      false,
    );
  }

  private async frames(): Promise<void> {
    await this.everywhere(
      `new Promise((done) => { setTimeout(done, ${FRAME_CAP_MS.toString()}); ` +
        `requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))); })`,
      true,
    );
  }

  /**
   * Lets the named events through again, once the browser has dispatched the ones that were queued. The wait
   * follows frames and not a clock: the browser dispatches an animation's events in the step that opens a frame,
   * before that frame's `requestAnimationFrame` callbacks, so when the third callback registered after the
   * animations were put back has run, every event their restore queued has been dispatched, however slow the
   * machine. The only time limit is a ten-second cap for a page whose frames never come (a hidden page), where
   * the wait ends and the events are let through.
   */
  async settle(): Promise<void> {
    if (this.named) await this.frames();
    this.named = false;
    await this.everywhere(`globalThis.${STATE}.still = []`, false);
    await this.names(this.kept, true);
  }

  private async everywhere(expression: string, awaitPromise: boolean): Promise<void> {
    for (const contextId of [...this.contexts]) {
      await this.session
        .send("Runtime.evaluate", { expression, contextId, awaitPromise })
        .catch(() => this.contexts.delete(contextId));
    }
  }
}
