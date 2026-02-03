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
  await page.screenshot({ path: 'debug_ui.png' });

  const content = await page.content();
  console.log('Page content length:', content.length);

  await browser.close();
})();
