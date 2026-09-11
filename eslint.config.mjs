import typescriptParser from "@typescript-eslint/parser"
import reactHooks from "eslint-plugin-react-hooks"

const shopHookPages = [
  "src/app/(admin)/admin/admins/page.tsx",
  "src/components/theme-menu.tsx",
  "src/components/ui/toaster.tsx",
  "src/app/(player)/player/session/active/page.tsx",
  "src/app/(player)/player/points/page.tsx",
  "src/app/(shop)/shop/point-approvals/page.tsx",
  "src/app/(shop)/shop/players/page.tsx",
  "src/app/(shop)/shop/billing/page.tsx",
  "src/app/(shop)/shop/sessions/page.tsx",
]

export default [
  {
    files: shopHookPages,
    languageOptions: {
      parser: typescriptParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
]
