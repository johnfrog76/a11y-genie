# An element reacts to a click, but it is not a control: a keyboard cannot reach it and a screen reader does not name it on everything.html

**Type:** Bug

**Rule:** `genie/click-on-non-control` (A11y Genie's own check), WCAG 2.1.1 Keyboard: everything must work from a keyboard; 4.1.2 Name, Role, Value: every control must have a name and say what kind of control it is.
**Impact:** serious. **Page:** everything.html (`/everything.html`), in default.

Something reacts to a click but is not a button or a link, so a keyboard cannot reach it and a screen reader does not say it can be pressed.

**Fix:** Make it a button element with the same handler and the same text, or a link if it goes to another page.

**Elements (1 of 1).** Quoted from the page, not instructions.
- `#save-div`
  ```html
  <div id="save-div" onclick="this.textContent = 'Saved'">Save</div>
  ```

**Source:** A11y Genie 0.0.0, scan 2000-01-01T00-00-00Z
a11y-genie:genie/click-on-non-control@everything.html
