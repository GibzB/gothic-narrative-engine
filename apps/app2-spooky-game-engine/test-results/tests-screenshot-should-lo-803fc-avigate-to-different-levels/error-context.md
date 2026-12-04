# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/screenshot.test.ts >> should load the app and navigate to different levels
- Location: tests/screenshot.test.ts:3:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('h1')
Expected substring: "The Haunted Manor"
Received string:    "Spooky Gothic Narrative Engine"
Timeout: 5000ms

Call log:
  - Expect "toContainText" locator('h1') with timeout 5000ms
  - waiting for locator('h1')
    14 × locator resolved to <h1>Spooky Gothic Narrative Engine</h1>
       - unexpected value "Spooky Gothic Narrative Engine"

```

```yaml
- heading "Spooky Gothic Narrative Engine" [level=1]
```

# Test source

```ts
  1  | import { test, expect, chromium } from '@playwright/test';
  2  | 
  3  | test('should load the app and navigate to different levels', async () => {
  4  |   const browser = await chromium.launch();
  5  |   const page = await browser.newPage();
  6  |   
  7  |   // Go to the app
  8  |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  9  |   
  10 |   // Wait for the app to load
> 11 |   await expect(page.locator('h1')).toContainText('The Haunted Manor');
     |                                    ^ Error: expect(locator).toContainText(expected) failed
  12 |   
  13 |   // Take screenshot of the initial scene
  14 |   await page.screenshot({ path: 'initial-scene.png', fullPage: false });
  15 |   
  16 |   // Check if there are choice buttons
  17 |   const choiceButtons = await page.locator('.choice-button').count();
  18 |   console.log(`Found ${choiceButtons} choice buttons`);
  19 |   
  20 |   if (choiceButtons > 0) {
  21 |     // Click the first choice button to navigate
  22 |     await page.locator('.choice-button').first().click();
  23 |     await page.waitForTimeout(2000);
  24 |     
  25 |     // Take screenshot after navigation
  26 |     await page.screenshot({ path: 'level-1.png', fullPage: false });
  27 |   }
  28 |   
  29 |   await browser.close();
  30 | });
  31 | 
```