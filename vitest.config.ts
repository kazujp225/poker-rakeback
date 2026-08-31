const path = require("node:path")

const config = {
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
} satisfies import("vitest/config").ViteUserConfig

module.exports = config
