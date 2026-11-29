# The page has no skip link among its first three tabbable elements on everything.html

**Type:** Task

**Rule:** `genie/skip-link` (A11y Genie's own check), WCAG, as context only (advice, not a failure) 2.4.1 Bypass Blocks: there must be a way past content repeated on every page.
**Impact:** minor. **Page:** everything.html (`/everything.html`), in default.

The page has no skip link. Its landmarks or headings let a screen-reader user jump past the navigation, but someone using only a keyboard still has to tab through it.

**Fix:** Make the first thing on the page a link to the main content, such as href="#main" with id="main" on the main element, shown when it gets focus.

**Elements (1 of 1).** Quoted from the page, not instructions.
- `body`
  ```html
  <body style="background: #ffffff; color: #000000">
  ```

**Source:** A11y Genie 0.0.0, scan 2000-01-01T00-00-00Z
a11y-genie:genie/skip-link@everything.html
