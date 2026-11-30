import { test, expect } from '@playwright/test';

test('should load the Spooky Gothic Narrative Engine', async ({ page }) => {
  await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  
  // Wait for the page to load
  await expect(page.locator('h1')).toHaveText('The Haunted Manor');
  
  // Verify the app loaded successfully
  await expect(page.locator('.loader-title')).toBeVisible();
  
  console.log('✅ App loaded successfully!');
});

test('should have the correct title', async ({ page }) => {
  await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  
  await expect(page).toHaveTitle(/The Haunted Manor/);
  console.log('✅ Title verified!');
});
