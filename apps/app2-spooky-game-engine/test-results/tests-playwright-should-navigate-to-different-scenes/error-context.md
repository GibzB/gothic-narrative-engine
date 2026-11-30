# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/playwright.test.ts >> should navigate to different scenes
- Location: tests/playwright.test.ts:15:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('.scene-title')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('.scene-title') with timeout 5000ms
  - waiting for locator('.scene-title')

```

```yaml
- heading "The Haunted Manor" [level=1]
- text: Connecting to the spirit realm...
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test('should load the Haunted Manor app', async ({ page }) => {
  4  |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  5  |   
  6  |   // Wait for the page to load
  7  |   await expect(page.locator('h1')).toContainText('The Haunted Manor');
  8  |   
  9  |   // Verify the app loaded
  10 |   await expect(page.locator('.story-panel')).toBeVisible();
  11 |   
  12 |   console.log('✅ Haunted Manor app loaded successfully!');
  13 | });
  14 | 
  15 | test('should navigate to different scenes', async ({ page }) => {
  16 |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  17 |   
  18 |   // Wait for scene to load
> 19 |   await expect(page.locator('.scene-title')).toBeVisible();
     |                                              ^ Error: expect(locator).toBeVisible() failed
  20 |   
  21 |   // Take screenshot
  22 |   await page.screenshot({ path: 'haunted-manor-scene.png' });
  23 |   
  24 |   // Check if choices are available
  25 |   const choices = await page.locator('.choice-button').count();
  26 |   console.log(`Found ${choices} choices available`);
  27 |   
  28 |   if (choices > 0) {
  29 |     // Take screenshot after choices loaded
  30 |     await page.screenshot({ path: 'haunted-manor-choices.png' });
  31 |     console.log('✅ Can navigate to different scenes!');
  32 |   }
  33 | });
  34 | 
```