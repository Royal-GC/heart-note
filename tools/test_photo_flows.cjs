'use strict';
// Run with tools/play_home.py --local-album. All sessions and uploads are local.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const root = 'http://127.0.0.1:' + Number(process.argv[2] || 8318) + '/heart-note/';
const digest = value => createHash('sha256').update(value).digest('hex');
const jpg = { name: 'pair.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync('ops/ios-ui/widget-pair.jpg') };
const png = { name: 'logo.png', mimeType: 'image/png', buffer: fs.readFileSync('ios/AppIcon60x60@3x.png') };
const errors = [];
async function open(browser, user) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true,
    hasTouch: true, timezoneId: 'Asia/Shanghai', serviceWorkers: 'block' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(16000);
  await page.addInitScript(token => localStorage.setItem('heart-note-session', token), user.token);
  await page.goto(root);
  await page.locator('#photo-pick:enabled').waitFor();
  return page;
}
const tab = (p, name) => p.locator('[data-tab="' + name + '"]').tap();
const visible = (p, selector) => p.waitForFunction(css => {
  const img = document.querySelector(css);
  return !!(img?.naturalWidth && img.getClientRects().length);
}, selector);
async function choose(p, button, file) {
  const [dialog] = await Promise.all([p.waitForEvent('filechooser'), p.locator(button).tap()]);
  await dialog.setFiles(file);
}
async function preview(p, selector, save = false) {
  await visible(p, selector + ' img');
  await p.locator(selector).tap();
  await visible(p, '#photo-full');
  if (save) {
    const [download] = await Promise.all([p.waitForEvent('download'), p.locator('#photo-save').tap()]);
    const bytes = fs.readFileSync(await download.path());
    assert.ok(bytes.length > 256);
    await download.delete();
  }
  await p.locator('#photo-close').tap();
}
async function run(browser) {
  const api = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const create = async (path, data) => {
    const response = await api.request.post(root + 'api/' + path, { data });
    assert.equal(response.status(), 200);
    return response.json();
  };
  const self = await create('rooms', {}), peer = await create('join', { invite: self.invite });
  const page = await open(browser, self);
  const large = { name: 'large.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = 1240; canvas.height = 1770;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let s = 29;
    for (let i = 0; i < pixels.data.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = i % 4 === 3 ? 255 : s >>> 24;
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64') };
  assert.ok(large.buffer.length > 3 * 1024 * 1024);
  const posts = { meals: [], photos: [] };
  let fail = 0;
  for (const [path, entries] of Object.entries(posts)) {
    await page.route('**/api/' + path, async route => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      const p = req.postDataJSON();
      entries.push({ id: p.id, mime: p.mime, replaced: p.replaceId, size: Buffer.from(p.data, 'base64').length,
        hash: digest(req.postDataBuffer()) });
      if (fail) return route.fulfill({ status: fail, contentType: 'text/html', body: 'gateway' });
      const response = await route.fetch();
      if (!response.ok()) errors.push(path + ' POST ' + response.status());
      if (entries.length === 1) return route.abort('connectionreset');
      return route.fulfill({ response });
    });
  }
  await tab(page, 'album');
  const meal = 'button[data-meal-photo]';
  const breakfast = '[aria-label="添加早餐打卡照片"]';
  const add = async file => {
    await page.locator(breakfast).tap();
    await choose(page, '#meal-source-album', file);
  };
  for (const [status, message] of [[413, '太大'], [507, '空间不足']]) {
    fail = status;
    const previous = posts.meals.length;
    await add(png);
    await page.locator('#feedback').filter({ hasText: message }).waitFor();
    assert.equal(posts.meals.length, previous + 1);
    await page.locator(breakfast + ':enabled').waitFor();
  }
  posts.meals.length = fail = 0;
  await add(large);
  await preview(page, meal, true);
  assert.equal(posts.meals.length, 2);
  assert.deepEqual(posts.meals[0], posts.meals[1]);
  assert.ok(posts.meals[0].size <= 3 * 1024 * 1024);
  assert.equal(posts.meals[0].mime, 'image/jpeg');
  const mate = await open(browser, peer);
  await tab(mate, 'album');
  await preview(mate, meal);
  assert.equal(await mate.locator('[aria-label="移除早餐打卡"]').count(), 0);
  console.log('PASS 413 and 507, oversized photo, lost acknowledgement, identical retry, preview, download and peer access');
  const before = posts.meals[0].id;
  await page.locator('[aria-label="重拍早餐"]').tap();
  await choose(page, '#meal-confirm-action', jpg);
  await visible(page, 'button[data-meal-photo]:not([data-meal-photo="' + before + '"]) img');
  assert.equal(posts.meals.length, 3);
  assert.equal(posts.meals[2].replaced, before);
  const headers = { Authorization: 'Bearer ' + peer.token };
  const read = id => api.request.get(root + 'api/meals/photos/' + id, { headers });
  assert.equal((await read(before)).status(), 404);
  await page.locator('[aria-label="移除早餐打卡"]').tap();
  await page.locator('#meal-confirm-action').tap();
  await page.locator(breakfast + ':enabled').waitFor();
  assert.equal((await read(posts.meals[2].id)).status(), 404);
  console.log('PASS meal camera file input, replacement, removal, invalidation of both former URLs');
  await tab(page, 'chat');
  await choose(page, '#photo-pick', png);
  await preview(page, 'button[data-photo]');
  assert.equal(posts.photos.length, 2);
  assert.deepEqual(posts.photos[0], posts.photos[1]);
  await tab(mate, 'chat');
  await preview(mate, 'button[data-photo]', true);
  assert.equal(await mate.locator('button[data-photo]').count(), 1);
  console.log('PASS chat photo lost acknowledgement, single private message and partner download');
  await tab(page, 'settings');
  await choose(page, '#cover-choose', large);
  await visible(page, '#cover-view');
  await tab(mate, 'settings');
  await visible(mate, '#cover-view');
  const cover = async p => digest(await p.locator('#cover-view').getAttribute('src'));
  assert.equal(await cover(mate), await cover(page));
  await page.locator('#background-setting').selectOption('photo');
  await choose(page, '#wallpaper-pick', jpg);
  await page.waitForFunction(() => localStorage.getItem('heart-note-wallpaper')?.startsWith('data:image/jpeg;base64,'));
  assert.equal(await mate.evaluate(() => localStorage.getItem('heart-note-wallpaper')), null);
  page.once('dialog', d => d.accept());
  await page.locator('#cover-remove').tap();
  await page.locator('#cover-view').waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('#photo-pick:enabled').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.style.getPropertyValue('--wallpaper-photo').length > 32));
  await tab(mate, 'chat'); await tab(mate, 'settings');
  await mate.locator('#cover-view').waitFor({ state: 'hidden' });
  console.log('PASS widget cover compression, pair sync, removal and device-local wallpaper reload');
  assert.deepEqual(errors, []);
  await api.close();
}
(async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
