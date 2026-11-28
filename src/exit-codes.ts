/**
 * The exit codes, in one place. docs/EXIT-CODES.md says what each one means for a person or an agent.
 *
 * A page that answered and could not be scanned (a hostile-page rule of src/context.ts, or a limit) makes
 * `scan` exit `findings` (1), so a page nobody saw never exits 0.
 *
 * `partial` (4) is a refusal after something was already written: `cards --toolkit`, when ToolKit refuses a card
 * after one or more were filed (PartialStop in src/refusal.ts). When it refuses the first, nothing was filed, and
 * the run exits 2.
 */
export const EXIT = {
  /** Scanned, and nothing found. */
  clean: 0,
  /** Scanned, and at least one finding; or a page that was not scanned. */
  findings: 1,
  /** A stated refusal: one `Error:` line, one `Hint:` line, nothing scanned or written. */
  refusal: 2,
  /** Something unexpected. */
  unexpected: 3,
  /** A refusal after something was already written: ToolKit refused a card after others were filed. */
  partial: 4,
  /** Ctrl-C (SIGINT). */
  interrupted: 130,
  /** A hang-up (SIGHUP): the terminal was closed. */
  hangUp: 129,
  /** A plain `kill` (SIGTERM). */
  terminated: 143,
} as const;
