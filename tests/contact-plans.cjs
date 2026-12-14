const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch();
 try {
  const page = await browser.newPage({reducedMotion:'reduce'});
  const root = path.resolve(__dirname, '..');
  await page.route('**/*', route => {
   const url = new URL(route.request().url());
   if (url.hostname !== 'site.test') return route.abort();
   const file = path.join(root, decodeURIComponent(url.pathname));
   return fs.existsSync(file) && fs.statSync(file).isFile()
    ? route.fulfill({ path: file, contentType: file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.png') ? 'image/png' : 'text/html' })
    : route.fulfill({status:404,body:''});
  });
  for (const width of [375,1440]) {
   await page.setViewportSize({width,height:950});
   await page.goto('http://site.test/contacto/index.html#planes');
   assert.equal(await page.locator('.annual-plans__grid .annual-plan').count(),4);
   assert.equal(await page.locator('.annual-plan__trial').count(),1);
   assert((await page.locator('.annual-plan__trial').textContent()).includes('Sin tarjeta'));
   assert((await page.locator('.annual-plans__intro').textContent()).includes('sin cobro automático'));
   assert.equal(await page.locator('input[autocomplete^="cc-"]').count(),0);
   assert.equal(await page.locator('.annual-plan__anchor del').textContent(),'$411.250');
   for (const card of await page.locator('.annual-plans__grid .annual-plan').all()) {
    const box = await card.boundingBox(); assert(box.x>=0 && box.x+box.width<=width);
   }
   for (const key of ['prueba-semanal','doble','estrategico','integral','prueba']) {
    const link=page.locator(`[data-contact-plan="${key}"]`);await link.focus();await link.press('Enter');
    assert.equal(await page.locator('[name="service"] option:checked').getAttribute('data-plan'),key);
   }
   await page.goto('http://site.test/servicios/index.html');
   await page.getByRole('link',{name:'Solicitar una prueba',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('[name="service"]')?.value==='Análisis de prueba');
   await page.locator('[name="full_name"]').fill('Prueba de navegación');
   await page.locator('[name="reply_to"]').fill('prueba@example.org');
   await page.locator('[name="need"]').fill('Evaluar un escenario territorial.');
   await page.evaluate(()=>{window.open=url=>{window.testWhatsApp=url};window.saveLead=async()=>{};window.trackEvent=()=>{};});
   await page.getByRole('button',{name:'Abrir consulta en WhatsApp'}).click();
   const whatsApp=await page.evaluate(()=>window.testWhatsApp);assert(whatsApp.startsWith('https://wa.me/'));assert(new URL(whatsApp).searchParams.get('text').includes('Análisis de prueba'));
   await page.goto('http://site.test/informes/radiografia-adorni-2026.html');
   await page.locator('[data-report-consultation]').waitFor();
   assert.equal(await page.locator('[data-report-consultation]').count(),1);
   await page.getByRole('link',{name:'Ver planes de pago',exact:true}).click();
   assert(page.url().endsWith('/contacto/index.html#planes'));
   if(process.env.SCREENSHOT_DIR){await page.locator('.annual-plans').screenshot({path:path.join(process.env.SCREENSHOT_DIR,`plans-${width}.png`)});}
  }
  for (const route of ['index.html','original.html']) {
   await page.goto('http://site.test/radiografias/radiografia-la-plata-2027-2ac42548/'+route);
   await page.waitForLoadState('load');
   assert.equal(await page.locator('[data-report-consultation]').count(),1);
  }
  console.log('PASS: four prices, trial scope, selection of five options, Services CTA, report CTA, keyboard, mobile/desktop, WhatsApp message (not sent)');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
