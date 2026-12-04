import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Whether Microsoft Edge is installed where playwright-core looks for its `msedge` channel (checked at 1.65.1). The
 * tests that launch `msedge` expecting none skip where there is one, before they start: a test never starts a
 * branded browser (GitHub's Ubuntu runners have Edge, which also fails to start there headless).
 */
export function edgeInstalled(): boolean {
  if (process.platform === "darwin")
    return existsSync("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge");
  if (process.platform === "linux") return existsSync("/opt/microsoft/msedge/msedge");
  if (process.platform === "win32") {
    return ["LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)"].some((name) => {
      const base = process.env[name];
      return base !== undefined && existsSync(join(base, "Microsoft", "Edge", "Application", "msedge.exe"));
    });
  }
  return false;
}
