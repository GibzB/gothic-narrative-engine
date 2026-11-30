import { test, expect } from '@playwright/test';

test('should show actual app content', async ({ page }) => {
  await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  
  // Wait for content to load
  await expect(page.locator('body')).toContainText(/The Haunted Manor|Loading/i);
  
  // Check if JavaScript is loading
  const scriptTags = await page.locator('script').count();
  console.log(`Found ${scriptTags} script tags`);
  
  // List all scripts
  const scripts = await page.locator('script').all();
  for (let i = 0; i < scripts.length; i++) {
    const src = await scripts[i].getAttribute('src');
    console.log(`Script ${i}: ${src}`);
  }
});
