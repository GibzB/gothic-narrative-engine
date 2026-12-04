# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/githubpages.test.ts >> should show actual app content
- Location: tests/githubpages.test.ts:3:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('body')
Timeout: 5000ms
Expected pattern: /The Haunted Manor|Loading/i
Received string:  "
  Spooky Gothic Narrative EngineInteractive Gothic Story Coming Soon··
"

Call log:
  - Expect "toContainText" locator('body') with timeout 5000ms
  - waiting for locator('body')
    14 × locator resolved to <body>…</body>
       - unexpected value "
  Spooky Gothic Narrative EngineInteractive Gothic Story Coming Soon


"

```

```yaml
- banner:
  - heading "Spooky Gothic Narrative Engine" [level=1]
- main:
  - paragraph: Interactive Gothic Story Coming Soon
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test('should show actual app content', async ({ page }) => {
  4  |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  5  |   
  6  |   // Wait for content to load
> 7  |   await expect(page.locator('body')).toContainText(/The Haunted Manor|Loading/i);
     |                                      ^ Error: expect(locator).toContainText(expected) failed
  8  |   
  9  |   // Check if JavaScript is loading
  10 |   const scriptTags = await page.locator('script').count();
  11 |   console.log(`Found ${scriptTags} script tags`);
  12 |   
  13 |   // List all scripts
  14 |   const scripts = await page.locator('script').all();
  15 |   for (let i = 0; i < scripts.length; i++) {
  16 |     const src = await scripts[i].getAttribute('src');
  17 |     console.log(`Script ${i}: ${src}`);
  18 |   }
  19 | });
  20 | 
```