/**
 * Looking for ToolKit, by asking and never by guessing: `pwsh` on the PATH, else `powershell`, runs the package's
 * one PowerShell file, `toolkit/handoff.ps1 -Probe`, in a fresh shell with no profile and with PowerShell's own
 * telemetry and update check turned off. The probe resolves `<prefix>NewPrompt` and says the prefix, the Space
 * ToolKit files in and the Spaces it declares. A11y Genie never reads ToolKit's files.
 *
 * Only `a11y-genie cards` looks, after it has written the cards; `scan` and `check` start no PowerShell.
 * `--offline` skips the look, since a shell and the module it loads can make calls of their own.
 */

import { accessSync, constants, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

/** ToolKit's shipped command prefix. */
export const DEFAULT_PREFIX = "tk";

/** The shells asked, in order. */
export const SHELLS = ["pwsh", "powershell"] as const;

/** The hand-off script, beside `dist/` in the installed package. */
export const HANDOFF = fileURLToPath(new URL("../toolkit/handoff.ps1", import.meta.url));

/** The package's own folder: the probe runs there, never in the person's working folder. */
const OWN_FOLDER = fileURLToPath(new URL("..", import.meta.url));

/** How long the probe may take: loading ToolKit's module is the slow part. */
export const PROBE_TIMEOUT_MS = 60_000;

/** The most Spaces read from the probe, and the longest name kept: the rest is ToolKit's, not ours to print. */
export const PROBE_LIMITS = { spaces: 50, name: 80 } as const;

/** PowerShell's own calls off the machine, turned off for every child, whatever the person's own values. */
export const POWERSHELL_QUIET = { POWERSHELL_TELEMETRY_OPTOUT: "1", POWERSHELL_UPDATECHECK: "Off" } as const;

/** The execution policies under which PowerShell will not run an unsigned script with `-File`. */
export const BLOCKING_POLICIES = ["Restricted", "AllSigned"] as const;
export type BlockingPolicy = (typeof BLOCKING_POLICIES)[number];

/** Why ToolKit was not found when no PowerShell was started at all. */
export const NO_POWERSHELL = "no PowerShell on the PATH";

const PROBE_LINE = /^A11Y-GENIE-PROBE (.*)$/m;
const PREFIX = /^[A-Za-z0-9]{1,16}$/;

export interface Shell {
  name: (typeof SHELLS)[number];
  path: string;
}

export type ToolkitState =
  | { state: "absent"; reason: string }
  /** Not looked for: `--offline` starts no PowerShell. */
  | { state: "not-looked-for" }
  /** On Windows, PowerShell is there and its execution policy would not run the hand-off. It is never changed. */
  | { state: "blocked"; shell: Shell; policy: BlockingPolicy }
  | {
      state: "found";
      shell: Shell;
      prefix: string;
      /** The Space ToolKit files in, or null when it did not say. */
      space: string | null;
      /** The Spaces ToolKit declares, or null when it did not say. */
      spaces: string[] | null;
    };

export interface ProbeOptions {
  env: NodeJS.ProcessEnv;
  offline?: boolean;
  prefix?: string;
  platform?: NodeJS.Platform;
}

/** The first of `SHELLS` on the PATH, as an executable file; undefined when there is none. */
export function findShell(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform = process.platform,
): Shell | undefined {
  // Windows reads environment names without regard to case, and its PATH is often `Path`.
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH");
  const dirs = (pathKey === undefined ? "" : (env[pathKey] ?? "")).split(
    platform === "win32" ? ";" : delimiter,
  );
  for (const name of SHELLS) {
    const file = platform === "win32" ? `${name}.exe` : name;
    for (const dir of dirs) {
      if (dir === "") continue;
      const path = join(dir, file);
      if (isExecutable(path, platform)) return { name, path };
    }
  }
  return undefined;
}

function isExecutable(path: string, platform: NodeJS.Platform): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    if (platform !== "win32") accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The environment a child shell gets: the run's own, with PowerShell's own calls turned off. */
export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const quiet = Object.keys(POWERSHELL_QUIET);
  const own = Object.entries(env).filter(([name]) => !quiet.includes(name.toUpperCase()));
  return { ...Object.fromEntries(own), ...POWERSHELL_QUIET };
}

/** Runs `args` in `shell` with no profile, each value its own argument and no shell parsing any of it. */
function run(shell: Shell, args: readonly string[], env: NodeJS.ProcessEnv) {
  return spawnSync(shell.path, ["-NoProfile", "-NonInteractive", ...args], {
    cwd: OWN_FOLDER,
    env: childEnv(env),
    encoding: "utf8",
    windowsHide: true,
    timeout: PROBE_TIMEOUT_MS,
    maxBuffer: 1024 * 1024,
  });
}

/** Asks, in order: is there a shell, and does ToolKit's `<prefix>NewPrompt` resolve in it. */
export function probeToolkit(options: ProbeOptions): ToolkitState {
  if (options.offline === true) return { state: "not-looked-for" };
  const platform = options.platform ?? process.platform;
  const shell = findShell(options.env, platform);
  if (shell === undefined) return { state: "absent", reason: NO_POWERSHELL };
  const prefix = options.prefix ?? DEFAULT_PREFIX;
  const result = run(shell, ["-File", HANDOFF, "-Probe", "-Prefix", prefix], options.env);
  const line = result.status === 0 ? PROBE_LINE.exec(result.stdout.replace(/\r\n/g, "\n"))?.[1] : undefined;
  if (line === undefined) {
    // On Windows a policy that refuses the script reads the same as no ToolKit, so it is asked which.
    if (platform === "win32") {
      const policy = executionPolicy(shell, options.env);
      if (policy !== undefined) return { state: "blocked", shell, policy };
    }
    return { state: "absent", reason: `${prefix}NewPrompt does not resolve in ${shell.name}` };
  }
  return { state: "found", shell, ...readAnswer(line, prefix) };
}

/**
 * The shell's execution policy, when it is one that blocks the script. Asked with a fixed command: `-Command` is
 * not held to the policy, so it answers where `-File` was refused.
 */
function executionPolicy(shell: Shell, env: NodeJS.ProcessEnv): BlockingPolicy | undefined {
  const result = run(shell, ["-Command", "Get-ExecutionPolicy"], env);
  if (result.status !== 0) return undefined;
  const answer = result.stdout.trim().toLowerCase();
  return BLOCKING_POLICIES.find((policy) => policy.toLowerCase() === answer);
}

/** The probe's answer, read as typed data and cut to size; whatever does not read is null. */
export function readAnswer(
  line: string,
  prefix: string,
): { prefix: string; space: string | null; spaces: string[] | null } {
  let answer: { prefix?: unknown; space?: unknown; spaces?: unknown };
  try {
    const parsed: unknown = JSON.parse(line);
    answer = typeof parsed === "object" && parsed !== null ? (parsed as typeof answer) : {};
  } catch {
    answer = {};
  }
  const name = (value: unknown): string | null =>
    typeof value === "string" && value !== "" ? value.slice(0, PROBE_LIMITS.name) : null;
  // ConvertTo-Json writes a list of one as the value alone.
  const list = Array.isArray(answer.spaces)
    ? answer.spaces
    : typeof answer.spaces === "string"
      ? [answer.spaces]
      : null;
  return {
    prefix: typeof answer.prefix === "string" && PREFIX.test(answer.prefix) ? answer.prefix : prefix,
    space: name(answer.space),
    spaces:
      list === null
        ? null
        : list
            .map(name)
            .filter((s): s is string => s !== null)
            .slice(0, PROBE_LIMITS.spaces),
  };
}
