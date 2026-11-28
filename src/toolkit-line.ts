/**
 * The one ToolKit line `a11y-genie cards` ends with, after it has written the cards: what the look for ToolKit
 * found. Each line says only what is true today; nothing files a card in ToolKit yet.
 */

import type { ToolkitState } from "./toolkit-probe.js";

export function toolkitLine(toolkit: ToolkitState): string {
  switch (toolkit.state) {
    case "found":
      return `ToolKit: found, ${toolkit.prefix}NewPrompt ${
        toolkit.space === null ? "in its active Space" : `in the Space '${toolkit.space}'`
      }.`;
    case "absent":
      return `ToolKit: not found (${toolkit.reason}).`;
    case "not-looked-for":
      return "ToolKit: not looked for under --offline.";
    case "blocked":
      return `ToolKit: PowerShell's execution policy (${toolkit.policy}) would not run A11y Genie's hand-off, and A11y Genie does not change it.`;
  }
}
