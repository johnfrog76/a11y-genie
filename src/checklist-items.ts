/**
 * The guided checklist's items: the questions a person has to answer, page by page, because automated rules cannot.
 * Each has a fixed id, the WCAG criteria it bears on, the question `a11y-genie checklist` asks, the line the reports'
 * *What this scan cannot see* lists for it (`CANNOT_SEE`, src/scan-record.ts, is built from these), and the words of
 * the finding a Fail becomes (src/plain.ts holds them under `manual/<id>`).
 *
 * Data, written by hand, and nothing else; the words never call a site accessible or say it passes (AGENTS.md, rule 1).
 */

import type { Wording } from "./plain.js";

export interface ChecklistItem {
  /** The item's id: the `rule.id` of the finding a Fail becomes, `manual/<id>`. */
  id: string;
  wcag: string[];
  /** What `a11y-genie checklist` asks. */
  question: string;
  /** The item's line in *What this scan cannot see*. */
  cannotSee: string;
  /** The words of a Fail's finding. */
  words: Wording;
}

export const CHECKLIST_ITEMS: readonly ChecklistItem[] = Object.freeze([
  {
    id: "focus-order",
    wcag: ["2.4.3"],
    question: "Tab through the page: does focus follow the reading order?",
    cannotSee: "Whether focus follows the reading order when you press Tab (WCAG 2.4.3).",
    words: {
      title: "Focus does not follow the reading order",
      plain:
        "Focus moves through the page out of reading order, so a keyboard user meets it out of sequence.",
      fix: "Put the elements in the source in reading order, and take out positive tabindex values.",
    },
  },
  {
    id: "focus-indicator",
    wcag: ["2.4.7", "1.4.11"],
    question: "Is the focus indicator easy to see against every background it lands on?",
    cannotSee:
      "Whether the focus indicator is easy to see against every background it lands on (WCAG 2.4.7, 1.4.11).",
    words: {
      title: "Focus indicator hard to see",
      plain:
        "The focus indicator is hard to see on some backgrounds, so a keyboard user can lose their place.",
      fix: "Give focus a clear outline, at least 3 to 1 against every background it lands on.",
    },
  },
  {
    id: "alt-text",
    wcag: ["1.1.1"],
    question: "Does every image's alternative text say what the image is for?",
    cannotSee: "Whether every image's alternative text says what the image is for (WCAG 1.1.1).",
    words: {
      title: "Alternative text that misses the point",
      plain:
        "An image's alternative text does not say what the image is for, so a screen reader user misses it.",
      fix: "Rewrite the alternative text to say what the image is for, or make it empty for an image that only decorates.",
    },
  },
  {
    id: "headings-labels",
    wcag: ["2.4.6"],
    question: "Do headings and labels describe what follows them?",
    cannotSee: "Whether headings and labels describe what follows them (WCAG 2.4.6).",
    words: {
      title: "Headings or labels that do not describe",
      plain: "A heading or a label does not say what follows it, so people cannot find their way.",
      fix: "Reword the headings and labels to say what each section or field holds.",
    },
  },
  {
    id: "color-alone",
    wcag: ["1.4.1"],
    question: "Is everything shown by more than color alone?",
    cannotSee: "Whether anything is shown by color alone (WCAG 1.4.1).",
    words: {
      title: "Shown by color alone",
      plain: "Something is shown by color alone, so a person who cannot tell the colors apart misses it.",
      fix: "Add text, a shape or a pattern beside the color.",
    },
  },
  {
    id: "zoom-200",
    wcag: ["1.4.4"],
    question: "Zoom to 200%: is everything still readable and usable?",
    cannotSee: "Whether everything is still readable and usable at 200% zoom (WCAG 1.4.4).",
    words: {
      title: "Not usable at 200% zoom",
      plain: "At 200% zoom, some text or controls cannot be read or used.",
      fix: "Size text and boxes in relative units, and let content wrap instead of being cut off.",
    },
  },
  {
    id: "reflow-320",
    wcag: ["1.4.10"],
    question: "At 320 px wide, does the page work without scrolling sideways?",
    cannotSee: "Whether the page works at 320 px wide without scrolling sideways (WCAG 1.4.10).",
    words: {
      title: "Sideways scrolling at 320 px",
      plain: "At 320 px wide, the page needs scrolling sideways, which is hard for a person who zooms in.",
      fix: "Let the layout reflow into one column at narrow widths.",
    },
  },
  {
    id: "error-messages",
    wcag: ["3.3.1", "3.3.3"],
    question: "Do error messages say which field and how to fix it?",
    cannotSee: "Whether error messages say which field and how to fix it (WCAG 3.3.1, 3.3.3).",
    words: {
      title: "Error messages that do not help",
      plain: "An error message does not say which field is wrong or how to put it right.",
      fix: "Name the field in each error message, and say what a valid value looks like.",
    },
  },
  {
    id: "captions",
    wcag: ["1.2.2", "1.2.3"],
    question: "Do video and audio have captions or a transcript?",
    cannotSee: "Whether video and audio have captions or a transcript (WCAG 1.2.2, 1.2.3).",
    words: {
      title: "No captions or transcript",
      plain: "Video or audio has no captions or transcript, so a person who cannot hear it misses it.",
      fix: "Add captions to the video, and a transcript for the audio.",
    },
  },
  {
    id: "motion",
    wcag: ["2.2.2"],
    question: "Does moving content pause, and does motion respect reduced motion?",
    cannotSee:
      "Whether moving content pauses, and whether motion respects the reduced-motion setting (WCAG 2.2.2).",
    words: {
      title: "Motion that does not stop",
      plain: "Moving content cannot be paused, or ignores the reduced-motion setting.",
      fix: "Add a control that pauses the moving content, and follow prefers-reduced-motion.",
    },
  },
  {
    id: "screen-reader",
    wcag: ["4.1.2"],
    question: "With a real screen reader, can you finish the page's main task?",
    cannotSee: "Whether a person using a real screen reader can finish the page's main task (WCAG 4.1.2).",
    words: {
      title: "Main task blocked with a screen reader",
      plain: "A person using a screen reader cannot finish the page's main task.",
      fix: "Find the step where the task stops with the screen reader, and give that control a name, a role and a state it announces.",
    },
  },
]);

/** The item with this id, or undefined. */
export function checklistItem(id: string): ChecklistItem | undefined {
  return CHECKLIST_ITEMS.find((item) => item.id === id);
}
