import { defineConfig } from "vitest/config";

// The ToolKit tests alone, for CI's Windows job: the same network guard and temp folders as vitest.config.ts, and
// no browser, so no check that Playwright's headless shell is installed. Run with
// `npx vitest run --config vitest.toolkit.config.ts` after `npm run build`; `npm test` runs these files too.
export default defineConfig({
  test: {
    include: ["test/toolkit/**/*.test.ts"],
    globalSetup: ["test/setup/run-folder.ts"],
    setupFiles: ["test/setup/no-network.ts", "test/setup/private-temp.ts"],
    testTimeout: 30_000,
    env: { TZ: "UTC" },
  },
});
