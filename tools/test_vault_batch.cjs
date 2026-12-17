'use strict';
// Requires tools/play_home.py --local-album. Both members and all media are disposable.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright-core');
const base = 'http://127.0.0.1:' + Number(process.argv[2] || 8318) + '/heart-note/';
(async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const create = async (route, data) => {
      const response = await ctx.request.post(base + 'api/' + route, { data });
      assert.equal(response.status(), 200);
      return response.json();
    };
    const a = await create('rooms', {}), b = await create('join', { invite: a.invite });
    const errors = [];
    const open = async (user, context = ctx) => {
      const p = await context.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', error => errors.push(error.message));
      await p.addInitScript(value => localStorage.setItem('heart-note-session', value), user.token);
      await p.goto(base);
      await p.locator('[data-tab="album"]').click();
      await p.locator('[data-photo-tab="vault"]').click();
      await p.locator('#vault-pick:enabled').waitFor();
      return p;
    };
    const page = await open(a);
    const jpg = { name: 'pair.jpg', mimeType: 'image/jpeg', buffer: readFileSync('ops/ios-ui/widget-pair.jpg') };
    const png = { name: 'icon.png', mimeType: 'image/png', buffer: readFileSync('ios/AppIcon60x60@3x.png') };
    const bad = { name: 'unreadable.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') };
    const choose = async files => {
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#vault-pick').click()]);
      assert(picker.isMultiple());
      await picker.setFiles(files);
    };
    assert.deepEqual(await page.locator('input[type=file][multiple]').evaluateAll(els => els.map(el => el.id)), ['vault-input']);
    const posts = [];
    let active = 0, peak = 0;
    await page.route('**/api/vault', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      const item = route.request().postDataJSON();
      posts.push(item.id);
      active++;
      peak = Math.max(peak, active);
      try {
        if (posts.length === 1) {
          assert(await page.locator('#vault-pick').isDisabled());
          await route.fulfill({ status: 503, json: { error: 'temporary_unavailable' } });
        } else {
          const response = await route.fetch();
          assert.equal(response.status(), 200, item.mime + ' ' + response.status());
          await route.fulfill({ response });
        }
      } catch (error) {
        errors.push(error.message);
        await route.abort().catch(() => {});
      } finally { active--; }
    });
    const progress = page.locator('#vault-progress');
    const waitFor = async part => {
      await page.waitForFunction(part => document.querySelector('#vault-progress').textContent.includes(part)
        && !document.querySelector('#vault-pick').disabled, part, { timeout: 16000 }).catch(async e => {
          throw new Error([e.message, await progress.textContent(), posts.length, ...errors].join(' / '));
        });
    };
    await choose([jpg, bad, png]);
    await waitFor('1 张仅存本机');
    assert.match(await progress.textContent(), /已上传 1 张.*1 张未能保存/);
    assert.equal(posts.length, 2);
    assert.notEqual(posts[0], posts[1]);
    assert.equal(peak, 1);
    await page.locator('#vault-list li').nth(1).waitFor();
    await page.locator('#vault-backup').click();
    await waitFor('已上传 1 张');
    await page.locator('#vault-backup').waitFor({ state: 'hidden' });
    assert.deepEqual(posts, [posts[0], posts[1], posts[0]]);
    assert.equal(await page.locator('#vault-list li').count(), 2);
    console.log('PASS mixed files, first upload failed, second succeeded, stable retry ID, two unique photos');
    const peer = await open(b, await browser.newContext({viewport:{width:393,height:852}}));
    await peer.locator('#vault-list li').nth(1).waitFor();
    assert.equal(await peer.locator('#vault-list li').count(), 2);
    assert.equal(await peer.getByText('删除', { exact: true }).filter({ visible: true }).count(), 0);
    await peer.waitForFunction(() => [...document.querySelectorAll('#vault-list img')].filter(img => img.naturalWidth).length === 2);
    console.log('PASS partner sees both images');
    await choose([jpg]);
    await page.waitForFunction(() => document.querySelectorAll('#vault-list li').length === 3 && !document.querySelector('#vault-pick').disabled);
    assert.equal(posts.length, 4);
    assert.equal(new Set(posts).size, 3);
    await choose([png, jpg]);
    await page.locator('[data-tab="chat"]').click();
    await waitFor('已上传 2 张');
    await page.locator('[data-tab="album"]').click();
    await page.locator('[data-photo-tab="vault"]').click();
    await page.locator('#vault-list li').nth(4).waitFor();
    assert.equal(posts.length, 6);
    assert.deepEqual(errors, []);
    console.log('PASS single selection, uploads while reading chat, no duplicates');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
