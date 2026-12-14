import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: false,
    projects: [
      {
        test: {
          name: "server-and-shared",
          environment: "node",
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/server/**/*.test.ts", "src/shared/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "client",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts", "./src/client/test-setup.ts"],
          include: ["src/client/**/*.test.{ts,tsx}"],
        },
      },
    ],
  },
});
