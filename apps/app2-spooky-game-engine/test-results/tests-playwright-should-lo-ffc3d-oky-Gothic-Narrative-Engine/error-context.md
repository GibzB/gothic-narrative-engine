# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/playwright.test.ts >> should load the Spooky Gothic Narrative Engine
- Location: tests/playwright.test.ts:3:1

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  locator('h1')
Expected: "The Haunted Manor"
Received: "Spooky Gothic Narrative Engine"
Timeout:  5000ms

Call log:
  - Expect "toHaveText" locator('h1') with timeout 5000ms
  - waiting for locator('h1')
    14 × locator resolved to <h1>Spooky Gothic Narrative Engine</h1>
       - unexpected value "Spooky Gothic Narrative Engine"

```

```yaml
- heading "Spooky Gothic Narrative Engine" [level=1]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test('should load the Spooky Gothic Narrative Engine', async ({ page }) => {
  4  |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  5  |   
  6  |   // Wait for the page to load
> 7  |   await expect(page.locator('h1')).toHaveText('The Haunted Manor');
     |                                    ^ Error: expect(locator).toHaveText(expected) failed
  8  |   
  9  |   // Verify the app loaded successfully
  10 |   await expect(page.locator('.loader-title')).toBeVisible();
  11 |   
  12 |   console.log('✅ App loaded successfully!');
  13 | });
  14 | 
  15 | test('should have the correct title', async ({ page }) => {
  16 |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  17 |   
  18 |   await expect(page).toHaveTitle(/The Haunted Manor/);
  19 |   console.log('✅ Title verified!');
  20 | });
  21 | 
```