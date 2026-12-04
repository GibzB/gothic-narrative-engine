# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests/playwright.test.ts >> should have the correct title
- Location: tests/playwright.test.ts:15:1

# Error details

```
Error: expect(page).toHaveTitle(expected) failed

Expected pattern: /The Haunted Manor/
Received string:  "Spooky Gothic Narrative Engine"
Timeout: 5000ms

Call log:
  - Expect "toHaveTitle" with timeout 5000ms
    14 × locator resolved to <html lang="en">…</html>
       - unexpected value "Spooky Gothic Narrative Engine"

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
  3  | test('should load the Spooky Gothic Narrative Engine', async ({ page }) => {
  4  |   await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  5  |   
  6  |   // Wait for the page to load
  7  |   await expect(page.locator('h1')).toHaveText('The Haunted Manor');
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
> 18 |   await expect(page).toHaveTitle(/The Haunted Manor/);
     |                      ^ Error: expect(page).toHaveTitle(expected) failed
  19 |   console.log('✅ Title verified!');
  20 | });
  21 | 
```