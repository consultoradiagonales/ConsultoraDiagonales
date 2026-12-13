const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.route('**/*', route => route.request().url().startsWith('http://reader.test/')
      ? route.fulfill({ contentType: 'text/html', body: '<html><body><iframe style="width:100%;height:90vh"></iframe></body></html>' })
      : route.abort());
    await page.goto('http://reader.test/');
    await page.addScriptTag({ path: path.join(__dirname, '../assets/js/report-html-view.js') });
    const ids = ['glosario', ...Array.from({ length: 12 }, (_, i) => `cap-${String(i + 2).padStart(2, '0')}`)];
    const source = 'https://storage.example/report.html';
    const fixture = process.env.REPORT_FIXTURE ? fs.readFileSync(process.env.REPORT_FIXTURE, 'utf8')
      : `<nav class="toc">${ids.map(id => `<a href="#${id}">${id}</a>`).join(' ')}</nav>${ids.map(id => `<section id="${id}" style="min-height:900px"><h2>${id}</h2></section>`).join('')}`;
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(({ fixture, source }) => {
        const html = CDReportHtml.prepareMarkup(fixture, source);
        document.querySelector('iframe').src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      }, { fixture, source });
      const frame = page.frames()[1];
      await frame.waitForSelector('.toc a');
      for (const id of ids) {
        const link = frame.locator(`.toc a[href="#${id}"]`);
        await link.scrollIntoViewIfNeeded();
        await link.focus();
        await link.press('Enter');
        await frame.waitForFunction(id => location.hash === '#' + id, id);
        assert(frame.url().startsWith('blob:http://reader.test/'));
        assert.equal(await frame.evaluate(() => document.activeElement.id), id);
      }
      await frame.evaluate(source => {
        const a = document.createElement('a'); a.id = 'absolute'; a.href = source + '#glosario'; a.textContent = 'Absolute'; document.body.append(a);
        const external = document.createElement('a'); external.id = 'external'; external.href = 'https://elsewhere.example/#glosario'; document.body.append(external);
      }, source);
      await frame.locator('#absolute').click();
      assert.equal(await frame.evaluate(() => location.hash), '#glosario');
      assert.equal(await frame.locator('#external').getAttribute('href'), 'https://elsewhere.example/#glosario');
    }
    console.log('PASS: 13 sections, mobile/desktop, keyboard focus, blob retained, absolute same-document link, external link preserved');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
