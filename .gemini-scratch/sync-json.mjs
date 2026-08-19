import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Read the overrides file and extract all entries that might be missing from JSONs
const overridesPath = path.join(ROOT, "src/lib/ui-translation-overrides.ts");
const content = fs.readFileSync(overridesPath, "utf-8");

// Parse all entry() calls
const entryRegex = /entry\("([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)",\s*"([^"]*)"/g;
const entries = [];
let match;
while ((match = entryRegex.exec(content)) !== null) {
  entries.push({
    ja: match[1],
    en: match[2],
    zh: match[3],
    hk: match[4],
    ko: match[5],
  });
}

console.log(`Found ${entries.length} entries in overrides`);

// Update JSON files
const locales = ["en", "zh", "hk", "ko"];

for (const locale of locales) {
  const jsonPath = path.join(ROOT, `src/lib/translations/ui.${locale}.json`);
  const json = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));

  let added = 0;
  for (const entry of entries) {
    const key = entry.ja;
    const translated = entry[locale];
    if (!json[key] && translated) {
      json[key] = translated;
      added++;
    }
  }

  const sorted = Object.fromEntries(
    Object.entries(json).sort(([a], [b]) => a.localeCompare(b, "ja"))
  );

  fs.writeFileSync(jsonPath, JSON.stringify(sorted, null, 2) + "\n", "utf-8");
  console.log(`Updated ui.${locale}.json - added ${added} entries`);
}

console.log("\nJSON sync complete!");
