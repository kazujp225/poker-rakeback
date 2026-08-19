import re
import os
import json

root = '/Users/itouryuunosuke/Downloads/poker-rakeback-main 2'
overrides_path = os.path.join(root, 'src/lib/ui-translation-overrides.ts')

with open(overrides_path, 'r') as f:
    content = f.read()

existing = set()
for m in re.finditer(r'entry\("([^"]+)"', content):
    existing.add(m.group(1))

# Also check JSON files
for locale in ['en', 'zh', 'hk', 'ko']:
    jpath = os.path.join(root, f'src/lib/translations/ui.{locale}.json')
    with open(jpath, 'r') as f:
        data = json.load(f)
    for k in data:
        existing.add(k)

with open(os.path.join(root, '.gemini-scratch/round4-missing.txt'), 'r') as f:
    lines = [l.strip() for l in f if l.strip()]

filtered = []
for line in lines:
    # Skip template fragments
    if line.endswith('`') or line.endswith('`,') or '${' in line or line.endswith('`;'):
        continue
    # Skip code/comment fragments
    if line.endswith('*/') or 'ローカルモック' in line:
        continue
    # Skip fragments starting with particles (mid-sentence)
    if len(line) > 1 and line[0] in 'がのをにはでと' and not line.startswith('のプロモ'):
        continue
    if line in existing:
        continue
    filtered.append(line)

with open(os.path.join(root, '.gemini-scratch/round4-filtered.txt'), 'w') as f:
    for item in sorted(filtered):
        f.write(item + '\n')

print(f"Filtered: {len(filtered)} strings (from {len(lines)} total)")
