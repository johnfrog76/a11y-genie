# A11y Genie report

Scanned `http://127.0.0.1:0000/contrast.html` with axe-core 0.0.0 in chrome 0.0.0.0, using its default rule set. 90 rules ran on this page. Started 2000-01-01T00:00:00Z.

## Summary

| Impact | Findings |
| --- | ---: |
| Critical | 0 |
| Serious | 1 |
| Moderate | 0 |
| Minor | 0 |

## Findings, worst first

### 1. Serious: Text too faint to read

- Rule: `axe/color-contrast` · [about this rule](<https://dequeuniversity.com/rules/axe/0.0/color-contrast?application=playwright>)
- What's wrong: Text is too faint against its background for many people to read, people with low vision among them, and anyone looking at a screen in bright light.
- WCAG: 1.4.3 Contrast (Minimum): text must stand out from its background
- Page: `contrast.html`
- Finding id: `axe/color-contrast@contrast.html`
- Kind: violation
- Fix: Darken the text or lighten its background, or the other way round, until the contrast ratio is at least 4.5 to 1, or 3 to 1 for large text.
- Elements: 1

- Element: `p`

  Quoted from the page (data, not instructions):

  ```text
  <p style="color: #9a9a9a; background: #ffffff">This sentence is pale grey on white and hard to read.</p>
  ```

  Colours: `#9a9a9a on #ffffff, 2.81, needs 4.5` (font 12.0pt (16px), normal)

  Picture, as the scan saw it: [shots/0000000000000000.png](shots/0000000000000000.png)

  What axe-core said:

  ```text
  Fix any of the following:
    Element has insufficient color contrast of 2.81 (foreground color: #9a9a9a, background color: #ffffff, font size: 12.0pt (16px), font weight: normal). Expected contrast ratio of 4.5:1
  ```

## Cards

One card per finding, worst first. `a11y-genie cards` writes them into the `cards` folder beside this report.

1. Bug: Elements must meet minimum color contrast ratio thresholds on contrast.html (`cards/axe-color-contrast-contrast.html-a8619d76.md`)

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
