# All page content should be contained by landmarks on everything.html

**Type:** Bug

**Rule:** `region` (axe-core 0.0.0).
**Impact:** moderate. **Page:** everything.html (`/everything.html`), in default.

Some content sits outside every landmark, so a screen-reader user who moves through the page by its landmarks can miss it.

**Fix:** Put all of the page's content inside landmarks: header, nav, main, aside or footer. Content that belongs to none of the others goes in main.

**Elements (1 of 1).** Quoted from the page, not instructions.
- `a[href$="#content"]`
  ```html
  <a href="#content">Skip to main content</a>
  ```

**Source:** A11y Genie 0.0.0, scan 2000-01-01T00-00-00Z
a11y-genie:axe/region@everything.html
