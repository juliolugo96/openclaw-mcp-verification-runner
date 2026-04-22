import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts"],
    globals: true
  },
  resolve: {
    alias: {
      "@openclaw/schema": new URL("./packages/schema/src/index.ts", import.meta.url).pathname,
      "@openclaw/core": new URL("./packages/core/src/index.ts", import.meta.url).pathname
    }
  }
});
