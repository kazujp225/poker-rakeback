import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// A dev render does not expose useSearchParams' static-rendering bailout.
// Inspect the actual production artifact so slow JS cannot leave an empty login page.
const html = await readFile(new URL("../.next/server/app/login.html", import.meta.url), "utf8");
assert.ok(!/<template\b[^>]*data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"/.test(html), "Prerendered login must not require client-side rendering.");
assert.match(html, /<form\b/);
for (const [id, type] of [["login-email", "email"], ["login-password", "password"]]) {
  const input = html.match(new RegExp(`<input\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
  assert.ok(input, `Prerendered login is missing ${id}`);
  assert.match(input, new RegExp(`\\btype="${type}"`));
  assert.match(input, /\sdisabled(?:=""|(?=\s|>))/, `${id} must wait for hydration`);
}
const submit = html.match(/<button\b[^>]*type="submit"[^>]*>/)?.[0];
assert.ok(submit, "Prerendered login is missing its submit button");
assert.match(submit, /\sdisabled(?:=""|(?=\s|>))/, "Submit must wait for hydration");
console.log("Production login HTML includes a disabled form without a CSR bailout.");
