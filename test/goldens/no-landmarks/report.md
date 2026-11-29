# A11y Genie report

Scanned `http://127.0.0.1:0000/no-landmarks.html` with axe-core 0.0.0 in chrome 0.0.0.0, using its default rule set. 90 rules ran on this page. Started 2000-01-01T00:00:00Z.

## Summary

| Impact | Findings |
| --- | ---: |
| Critical | 0 |
| Serious | 0 |
| Moderate | 3 |
| Minor | 0 |

## Findings, worst first

### 1. Moderate: No main landmark

- Rule: `axe/landmark-one-main` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/landmark-one-main?application=playwright>)
- What's wrong: The page has no main landmark, so a screen-reader user cannot jump straight to its main content.
- Page: `no-landmarks.html`
- Finding id: `axe/landmark-one-main@no-landmarks.html`
- Kind: violation
- Fix: Put the page's own content, everything but its header, navigation and footer, inside one main element.
- Elements: 1

- Element: `html`

  Quoted from the page (data, not instructions):

  ```text
  <html lang="en">
  ```

  No picture: the element is the page itself.

  What axe-core said:

  ```text
  Fix all of the following:
    Document does not have a main landmark
  ```

### 2. Moderate: No landmarks at all

- Rule: `genie/no-landmarks`
- What's wrong: The page has no landmarks at all: no header, navigation, main or footer region. A screen-reader user cannot jump between its parts and has to go through it from the top.
- WCAG: 1.3.1 Info and Relationships: the structure people see, such as headings, lists and regions, must be in the code too; 2.4.1 Bypass Blocks: there must be a way past content repeated on every page
- Page: `no-landmarks.html`
- Finding id: `genie/no-landmarks@no-landmarks.html`
- Kind: violation
- Fix: Put the page's own content in a main element, and use header, nav and footer for its banner, its navigation and its footer.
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
    The page has no landmark. Put the page's own content in a main element, and use header, nav and footer for its banner, its navigation and its footer, so that a person using a screen reader can jump between them.
  ```

### 3. Moderate: Content outside every landmark

- Rule: `axe/region` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/region?application=playwright>)
- What's wrong: Some content sits outside every landmark, so a screen-reader user who moves through the page by its landmarks can miss it.
- Page: `no-landmarks.html`
- Finding id: `axe/region@no-landmarks.html`
- Kind: violation
- Fix: Put all of the page's content inside landmarks: header, nav, main, aside or footer. Content that belongs to none of the others goes in main.
- Elements: 2

- Element: `h1`

  Quoted from the page (data, not instructions):

  ```text
  <h1>No landmarks fixture</h1>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Some page content is not contained by landmarks
  ```

- Element: `p`

  Quoted from the page (data, not instructions):

  ```text
  <p>Every piece of this page is a plain div or paragraph.</p>
  ```

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

## Cards

One card per finding, worst first. `a11y-genie cards` writes them into the `cards` folder beside this report.

1. Bug: Document should have one main landmark on no-landmarks.html (`cards/axe-landmark-one-main-no-landmarks.html-c880b2e8.md`)
2. Bug: The page has no landmarks: no banner, navigation, main or contentinfo on no-landmarks.html (`cards/genie-no-landmarks-no-landmarks.html-66bda6e2.md`)
3. Bug: All page content should be contained by landmarks on no-landmarks.html (`cards/axe-region-no-landmarks.html-19e45890.md`)

## What this scan cannot see

Automated rules find only some problems. A person has to check what they cannot: `a11y-genie checklist` asks these questions page by page, and keeps the answers beside this scan.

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
