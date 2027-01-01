import { defineConfig } from "vitest/config";

// Starts the real server in child processes. Run with `pnpm test:e2e`.
export default defineConfig({
  test: {
    include: ["test/**/*.e2e.test.ts"],
    setupFiles: ["@ai-bootstrap/test-utils/network-guard"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // The image build would starve the real server's start-up time limit.
    fileParallelism: false,
  },
});
