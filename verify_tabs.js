const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.message));

  const htmlPath = 'file://' + path.resolve('html-to-figma/dist/ui.html');
  await page.goto(htmlPath);

  await page.waitForTimeout(2000);

  // Take screenshot of default (URL)
  await page.screenshot({ path: 'url_tab.png' });

  // Click Upload
  await page.click('text=Upload');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'upload_tab.png' });

  // Click Code
  await page.click('text=Code');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'code_tab.png' });

  // Click Settings
  await page.click('text=Settings');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'settings_tab.png' });

  await browser.close();
})();
