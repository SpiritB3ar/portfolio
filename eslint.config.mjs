import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  // Ignore build outputs and local agent/tool directories.
  globalIgnores([
    ".next/**",
    ".open-next/**",
    "mcp-server/**",
    "generated/**",
    "node_modules/**",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
    ".devin/**",
    ".omc/**",
    ".opencode/**",
    ".playwright-mcp/**",
    ".wrangler/**",
  ]),
  ...nextVitals,
]);
