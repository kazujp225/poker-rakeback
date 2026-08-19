#!/bin/bash
# Extract all unique Japanese strings from TSX/TS files (excluding i18n files themselves)
# and check which ones are NOT covered by ui-translation-overrides.ts or ui.en.json

cd "/Users/itouryuunosuke/Downloads/poker-rakeback-main 2"

# Step 1: Extract Japanese string literals from source files
grep -roh '"[^"]*[ぁ-んァ-ヶ一-龠][^"]*"' --include='*.tsx' --include='*.ts' \
  src/app/ src/components/ 2>/dev/null \
  | grep -v 'node_modules' \
  | grep -v 'i18n.tsx' \
  | grep -v 'estimate/' \
  | grep -v 'ui-translation-overrides.ts' \
  | grep -v 'availability-i18n.ts' \
  | sort -u \
  | sed 's/^"//;s/"$//' \
  > /tmp/all_ja_strings.txt

# Step 2: Check against ui.en.json keys  
echo "=== Japanese strings NOT found in ui.en.json ==="
while IFS= read -r line; do
  # Check if the string exists as a key in ui.en.json
  escaped=$(echo "$line" | sed 's/[[\.*^$()+?{|]/\\&/g')
  if ! grep -qF "\"$line\"" src/lib/translations/ui.en.json 2>/dev/null && \
     ! grep -qF "\"$line\"" src/lib/ui-translation-overrides.ts 2>/dev/null; then
    echo "$line"
  fi
done < /tmp/all_ja_strings.txt
