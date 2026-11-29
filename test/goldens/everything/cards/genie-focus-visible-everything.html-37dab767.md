# Keyboard focus moves to this element, and nothing about it changes on screen on everything.html

**Type:** Bug

**Rule:** `genie/focus-visible` (A11y Genie's own check), WCAG 2.4.7 Focus Visible: a keyboard user must be able to see which element has focus.
**Impact:** serious. **Page:** everything.html (`/everything.html`), in default.

When the Tab key moves focus to this element, nothing about it changes on screen, so a person using a keyboard cannot see where they are on the page or what Enter will press.

**Fix:** Give it a focus style that can be seen: do not remove the outline with outline: none unless something takes its place, such as an outline or a box-shadow ring in :focus-visible. If the page shows focus somewhere else, such as a highlight on another element, check it by hand.

**Elements (1 of 1).** Quoted from the page, not instructions.
- `#no-ring`
  ```html
  <button id="no-ring" type="button">Send</button>
  ```

**Source:** A11y Genie 0.0.0, scan 2000-01-01T00-00-00Z
a11y-genie:genie/focus-visible@everything.html
