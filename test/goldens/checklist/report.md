# A11y Genie report

Scanned `http://127.0.0.1:0000/everything.html` with axe-core 0.0.0 in chrome 0.0.0.0, using its default rule set. 90 rules ran on this page. Started 2000-01-01T00:00:00Z.

## Summary

| Impact | Findings |
| --- | ---: |
| Critical | 1 |
| Serious | 3 |
| Moderate | 3 |
| Minor | 1 |

1 of these findings came from the checklist, where a person answered Fail. A Fail never changes the exit.

1 item needs a person to look at it (see *Needs review*).

## Findings, worst first

### 1. Critical: Image with no text alternative

- Rule: `axe/image-alt` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/image-alt?application=playwright>)
- What's wrong: An image has no text alternative, so a person who cannot see it hears nothing about it from a screen reader, or only its file name.
- WCAG: 1.1.1 Non-text Content: images and other non-text content need a text alternative
- Page: `everything.html`
- Finding id: `axe/image-alt@everything.html`
- Kind: violation
- Fix: Add an alt attribute that says what the image shows or what it is for. If it is only decoration, use alt="" so that screen readers skip it.
- Elements: 1

- Element: `img`

  Quoted from the page (data, not instructions):

  ```text
  <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="40" height="40">
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Element does not have an alt attribute
    aria-label attribute does not exist or is empty
    aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
    Element has no title attribute
    Element's default semantics were not overridden with role="none" or role="presentation"
  ```

### 2. Serious: Clickable element that is not a control

- Rule: `genie/click-on-non-control`
- What's wrong: Something reacts to a click but is not a button or a link, so a keyboard cannot reach it and a screen reader does not say it can be pressed.
- WCAG: 2.1.1 Keyboard: everything must work from a keyboard; 4.1.2 Name, Role, Value: every control must have a name and say what kind of control it is
- Page: `everything.html`
- Finding id: `genie/click-on-non-control@everything.html`
- Kind: violation
- Fix: Make it a button element with the same handler and the same text, or a link if it goes to another page.
- Elements: 1

- Element: `#save-div`

  Quoted from the page (data, not instructions):

  ```text
  <div id="save-div" onclick="this.textContent = 'Saved'">Save</div>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What the check said:

  ```text
  Fix all of the following:
    The element reacts to a click, but it has no control's role and cannot take keyboard focus. Make it a <button> with the same handler and the same text. If it must stay as it is, give it role="button" and tabindex="0", and run the same handler on Enter and Space.
  ```

### 3. Serious: Text too faint to read

- Rule: `axe/color-contrast` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/color-contrast?application=playwright>)
- What's wrong: Text is too faint against its background for many people to read, people with low vision among them, and anyone looking at a screen in bright light.
- WCAG: 1.4.3 Contrast (Minimum): text must stand out from its background
- Page: `everything.html`
- Finding id: `axe/color-contrast@everything.html`
- Kind: violation
- Fix: Darken the text or lighten its background, or the other way round, until the contrast ratio is at least 4.5 to 1, or 3 to 1 for large text.
- Elements: 1

- Element: `p:nth-child(3)`

  Quoted from the page (data, not instructions):

  ```text
  <p style="color: #9a9a9a; background: #ffffff">This sentence is pale grey on white.</p>
  ```

  Colours: `#9a9a9a on #ffffff, 2.81, needs 4.5` (font 12.0pt (16px), normal)

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Element has insufficient color contrast of 2.81 (foreground color: #9a9a9a, background color: #ffffff, font size: 12.0pt (16px), font weight: normal). Expected contrast ratio of 4.5:1
  ```

### 4. Serious: No visible sign of keyboard focus

- Rule: `genie/focus-visible`
- What's wrong: When the Tab key moves focus to this element, nothing about it changes on screen, so a person using a keyboard cannot see where they are on the page or what Enter will press.
- WCAG: 2.4.7 Focus Visible: a keyboard user must be able to see which element has focus
- Page: `everything.html`
- Finding id: `genie/focus-visible@everything.html`
- Kind: violation
- Fix: Give it a focus style that can be seen: do not remove the outline with outline: none unless something takes its place, such as an outline or a box-shadow ring in :focus-visible. If the page shows focus somewhere else, such as a highlight on another element, check it by hand.
- Elements: 1

- Element: `#no-ring`

  Quoted from the page (data, not instructions):

  ```text
  <button id="no-ring" type="button">Send</button>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What the check said:

  ```text
  Fix all of the following:
    Focus produced no visible change: Tab moved focus here, and neither its outline, box-shadow, border, background and text-decoration nor a screenshot of it changed.
  ```

### 5. Moderate: Heading that skips a level

- Rule: `axe/heading-order` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/heading-order?application=playwright>)
- What's wrong: A heading skips a level, such as an h2 followed by an h4, so a person who reads the page's outline through its headings finds a gap in the outline.
- Page: `everything.html`
- Finding id: `axe/heading-order@everything.html`
- Kind: violation
- Fix: Go down one level at a time: under an h2 comes an h3. To change how a heading looks, use CSS, not another level.
- Elements: 1

- Element: `h3`

  Quoted from the page (data, not instructions):

  ```text
  <h3>Skipped a level</h3>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Heading order invalid
  ```

### 6. Moderate: Content outside every landmark

- Rule: `axe/region` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/region?application=playwright>)
- What's wrong: Some content sits outside every landmark, so a screen-reader user who moves through the page by its landmarks can miss it.
- Page: `everything.html`
- Finding id: `axe/region@everything.html`
- Kind: violation
- Fix: Put all of the page's content inside landmarks: header, nav, main, aside or footer. Content that belongs to none of the others goes in main.
- Elements: 1

- Element: `a[href$="#content"]`

  Quoted from the page (data, not instructions):

  ```text
  <a href="#content">Skip to main content</a>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Some page content is not contained by landmarks
  ```

### 7. Moderate: Shown by color alone

- Rule: `manual/color-alone`
- What's wrong: Something is shown by color alone, so a person who cannot tell the colors apart misses it. What the person found, answering the checklist on 2026-11-28: The sale price is shown only in red.
- WCAG: 1.4.1
- Page: `everything.html`
- Finding id: `manual/color-alone@everything.html`
- Kind: violation
- Fix: Add text, a shape or a pattern beside the color.

### 8. Minor: Empty heading

- Rule: `axe/empty-heading` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/empty-heading?application=playwright>)
- What's wrong: A heading has no text. A screen reader still announces it as a heading, so a person moving through the page by its headings lands on an empty one.
- Page: `everything.html`
- Finding id: `axe/empty-heading@everything.html`
- Kind: violation
- Fix: Give the heading text that names the section after it, or, if it is there only for its look, make it something other than a heading.
- Elements: 1

- Element: `h2`

  Quoted from the page (data, not instructions):

  ```text
  <h2></h2>
  ```

  No picture: the page did not show the element when the scan looked.

  What axe-core said:

  ```text
  Fix any of the following:
    Element does not have text that is visible to screen readers
    aria-label attribute does not exist or is empty
    aria-labelledby attribute does not exist, references elements that do not exist or references elements that are empty
    Element has no title attribute
  ```

### 9. Minor: No skip link

- Rule: `genie/skip-link`
- What's wrong: The page has no skip link. Its landmarks or headings let a screen-reader user jump past the navigation, but someone using only a keyboard still has to tab through it.
- WCAG, as context only (advice, not a failure): 2.4.1 Bypass Blocks: there must be a way past content repeated on every page
- Page: `everything.html`
- Finding id: `genie/skip-link@everything.html`
- Kind: advice
- Fix: Make the first thing on the page a link to the main content, such as href="#main" with id="main" on the main element, shown when it gets focus.
- Elements: 1

- Element: `body`

  Quoted from the page (data, not instructions):

  ```text
  <body style="background: #ffffff; color: #000000">
  ```

  No picture: the element is the page itself.

  What the check said:

  ```text
  Fix all of the following:
    No skip link. Its landmarks or headings let a screen-reader user jump past the navigation; a skip link does the same for someone using only a keyboard. Add a link to #main as the first thing on the page, shown when it gets focus.
  ```

## Cards

One card per finding, worst first. `a11y-genie cards` writes them into the `cards` folder beside this report.

1. Bug: Images must have alternative text on everything.html (`cards/axe-image-alt-everything.html-de729954.md`)
2. Bug: An element reacts to a click, but it is not a control: a keyboard cannot reach it and a screen reader does not name it on everything.html (`cards/genie-click-on-non-control-everything.html-a1688aa9.md`)
3. Bug: Elements must meet minimum color contrast ratio thresholds on everything.html (`cards/axe-color-contrast-everything.html-de284b85.md`)
4. Bug: Keyboard focus moves to this element, and nothing about it changes on screen on everything.html (`cards/genie-focus-visible-everything.html-37dab767.md`)
5. Bug: Heading levels should only increase by one on everything.html (`cards/axe-heading-order-everything.html-ea3f56fa.md`)
6. Bug: All page content should be contained by landmarks on everything.html (`cards/axe-region-everything.html-a983009f.md`)
7. Task: Shown by color alone on everything.html (`cards/manual-color-alone-everything.html-c3caa608.md`)
8. Bug: Headings should not be empty on everything.html (`cards/axe-empty-heading-everything.html-20d017e1.md`)
9. Task: The page has no skip link among its first three tabbable elements on everything.html (`cards/genie-skip-link-everything.html-88738fdf.md`)

## Needs review

Neither axe-core nor A11y Genie's own checks could decide these. They are not problems found and they are not rules met: a person has to look.

### Elements must meet minimum color contrast ratio thresholds

- Rule: `axe/color-contrast` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/color-contrast?application=playwright>)
- WCAG: 1.4.3 Contrast (Minimum): text must stand out from its background
- Page: `everything.html`

- Element: `p:nth-child(4)`

  Quoted from the page (data, not instructions):

  ```text
  <p style="color: #777777; background-image: linear-gradient(#ffffff, #dddddd)">This sentence sits on a gradient.</p>
  ```

  Why it could not be decided:

  ```text
  Element's background color could not be determined due to a background gradient
  ```

## The checklist

A person's answers to the questions automated rules cannot answer, given with `a11y-genie checklist` and kept in `checklist.json` beside this report. Each Fail is also a finding above, at moderate, an impact the checklist sets. The notes are the person's own words, quoted as data.

### `everything.html`

- Tab through the page: does focus follow the reading order? **Pass**, 2026-11-28.
- Is the focus indicator easy to see against every background it lands on? Not asked yet.
- Does every image's alternative text say what the image is for? Not asked yet.
- Do headings and labels describe what follows them? Not asked yet.
- Is everything shown by more than color alone? **Fail**, 2026-11-28. Note: The sale price is shown only in red.
- Zoom to 200%: is everything still readable and usable? Not asked yet.
- At 320 px wide, does the page work without scrolling sideways? Not asked yet.
- Do error messages say which field and how to fix it? Not asked yet.
- Do video and audio have captions or a transcript? **Not applicable**, 2026-11-28. Note: The page has no video or audio.
- Does moving content pause, and does motion respect reduced motion? Not asked yet.
- With a real screen reader, can you finish the page's main task? **Skip**, 2026-11-28.

## What this scan cannot see

Automated rules find only some problems. A person has to check what they cannot: the checklist above holds the answers given so far, and `a11y-genie checklist` asks the rest.

- Whether focus follows the reading order when you press Tab (WCAG 2.4.3).
- Whether the focus indicator is easy to see against every background it lands on (WCAG 2.4.7, 1.4.11).
- A focus indicator drawn away from the element (outside it, its two nearest ancestors' styles, and a few pixels around it) is not seen; check focus by hand where a design draws it elsewhere (WCAG 2.4.7).
- Whether every image's alternative text says what the image is for (WCAG 1.1.1).
- Whether headings and labels describe what follows them (WCAG 2.4.6).
- Whether anything is shown by color alone (WCAG 1.4.1).
- Whether everything is still readable and usable at 200% zoom (WCAG 1.4.4).
- Whether the page works at 320 px wide without scrolling sideways (WCAG 1.4.10).
- Whether error messages say which field and how to fix it (WCAG 3.3.1, 3.3.3).
- Whether video and audio have captions or a transcript (WCAG 1.2.2, 1.2.3).
- Whether moving content pauses, and whether motion respects the reduced-motion setting (WCAG 2.2.2).
- Whether a person using a real screen reader can finish the page's main task (WCAG 4.1.2).
