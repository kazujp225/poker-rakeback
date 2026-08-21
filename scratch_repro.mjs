import { chromium } from '@playwright/test';
const b = await chromium.launch();
const p = await b.newPage();
const logs = [];
p.on('console', m => logs.push(`[console.${m.type()}] ${m.text()}`));
p.on('pageerror', e => logs.push(`[pageerror] ${e.message}`));
p.on('requestfailed', r => logs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));
await p.goto('http://localhost:3000/login', { waitUntil: 'networkidle' });
console.log('URL before:', p.url());
// find taro_poker button
const btn = p.getByText('taro_poker', { exact: true });
await btn.first().click();
await p.waitForTimeout(3500);
console.log('URL after tap:', p.url());
console.log('--- logs ---');
console.log(logs.join('\n'));
await b.close();
