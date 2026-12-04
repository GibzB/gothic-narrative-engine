import { test, expect, chromium } from '@playwright/test';

test('should load the app and navigate to different levels', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  // Go to the app
  await page.goto('https://GibzB.github.io/gothic-narrative-engine/');
  
  // Wait for the app to load
  await expect(page.locator('h1')).toContainText('The Haunted Manor');
  
  // Take screenshot of the initial scene
  await page.screenshot({ path: 'initial-scene.png', fullPage: false });
  
  // Check if there are choice buttons
  const choiceButtons = await page.locator('.choice-button').count();
  console.log(`Found ${choiceButtons} choice buttons`);
  
  if (choiceButtons > 0) {
    // Click the first choice button to navigate
    await page.locator('.choice-button').first().click();
    await page.waitForTimeout(2000);
    
    // Take screenshot after navigation
    await page.screenshot({ path: 'level-1.png', fullPage: false });
  }
  
  await browser.close();
});
