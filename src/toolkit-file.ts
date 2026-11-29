/**
 * Filing one card through ToolKit's `<prefix>NewPrompt`, by the package's `toolkit/handoff.ps1`: the title, the
 * type and the body, each its own argument, and nothing else. ToolKit writes the card; A11y Genie never writes a
 * card file in ToolKit's hub. ToolKit answers with lines of text a person reads (gap G2), so its card id is read
 * from its success line with a tolerant pattern; a line that does not match leaves the id unknown, and the card is
 * still filed.
 */

import { printableLine } from "./printable.js";
import { HANDOFF, runShell, type ToolkitState } from "./toolkit-probe.js";

/** How long one filing may take: ToolKit loads its module and writes the card. */
export const FILE_TIMEOUT_MS = 120_000;

/** A card ToolKit filed, whose id its success line did not show. */
export const UNKNOWN_CARD = "unknown";

/** The longest card id kept from ToolKit's line, and the longest sentence of a refusal. */
const LIMITS = { card: 40, sentence: 300 } as const;

export type FileResult =
  | { status: "filed"; card: string }
  | { status: "refused"; sentence: string }
  | { status: "failed"; sentence: string };

// `[+] Created Bug-K7M2-title.prompt.md in backlog/ -- Bug K7M2, offline.`
const CREATED = /\[\+\]\s+Created\s+\S.*?\s+--\s+([A-Za-z][\w-]{0,19})\s+([A-Za-z0-9]{1,16}),\s+offline\b/;

/** The card ToolKit says it made, as `<Type> <id>`, or UNKNOWN_CARD. */
export function readCreated(output: string): string {
  const created = CREATED.exec(output.replace(/\r\n/g, "\n"));
  return created === null ? UNKNOWN_CARD : `${created[1]} ${created[2]}`.slice(0, LIMITS.card);
}

/** The sentence ToolKit stated: its `Error:` line, else its last line, on one line and cut to size. */
function sentenceOf(stdout: string, stderr: string): string {
  const lines = `${stderr}\n${stdout}`
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const error = lines.find((line) => line.startsWith("Error:"));
  return printableLine((error ?? lines.at(-1) ?? "").replace(/^Error:\s*/, "")).slice(0, LIMITS.sentence);
}

/**
 * A value bound to its parameter as one token, `-Type:Bug`. Given as the next token instead, a value that is
 * itself `-Probe`, `--` or `-x: y` would be read by PowerShell as a parameter.
 */
export function bound(name: string, value: string): string[] {
  return value === "" ? [`-${name}`, ""] : [`-${name}:${value}`];
}

/**
 * A text value for the hand-off: `x`, then the base64 of its UTF-8 bytes. PowerShell's parser never reads it, so a
 * value such as `$true`, `-Probe`, a quote or a newline reaches ToolKit as written (#252), in pwsh 7 and in Windows
 * PowerShell 5.1 alike; the `x` keeps an empty value a token of its own.
 */
export function encoded(value: string): string {
  return `x${Buffer.from(value, "utf8").toString("base64")}`;
}

/** Files one card. `found` is the probe's answer; `space` is `--toolkit-space`, when it was given. */
export function fileCard(
  found: Extract<ToolkitState, { state: "found" }>,
  card: { title: string; type: "Bug" | "Task"; body: string },
  options: { env: NodeJS.ProcessEnv; space?: string; timeoutMs?: number; moduleRoot?: string },
): FileResult {
  const args = [
    "-File",
    HANDOFF,
    "-Prefix",
    found.prefix,
    ...(options.moduleRoot === undefined ? [] : ["-ModuleRoot", options.moduleRoot]),
    ...bound("TitleBase64", encoded(card.title)),
    ...bound("Type", card.type),
    ...bound("DescriptionBase64", encoded(card.body)),
  ];
  const result = runShell(
    found.shell,
    args,
    options.env,
    options.timeoutMs ?? FILE_TIMEOUT_MS,
    options.space,
  );
  if (result.noAnswer !== undefined) return { status: "failed", sentence: result.noAnswer };
  if (result.status === 0) return { status: "filed", card: readCreated(result.stdout) };
  const sentence = sentenceOf(result.stdout, result.stderr);
  if (result.status === 2) return { status: "refused", sentence };
  return { status: "failed", sentence: sentence || `exit code ${result.status}` };
}
