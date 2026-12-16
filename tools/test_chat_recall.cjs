// Run with tools/play_home.py on a loopback port. All messages are disposable.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright-core');
const base = 'http://127.0.0.1:' + Number(process.argv[2] || 8318) + '/heart-note/';
const dir = process.argv[3] || 'output/playwright/recall';

(async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    await fs.mkdir(dir, { recursive: true });
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2
    });
    const post = async (route, data, user) => {
      const r = await context.request.post(base + 'api/' + route, {
        data, headers: user ? { Authorization: 'Bearer ' + user.token } : {}
      });
      assert.equal(r.status(), 200, route);
      return r.json();
    };
    const first = await post('rooms', {});
    const second = await post('join', { invite: first.invite });
    const send = async (user, text, replyTo) =>
      (await post('messages', { kind: 'note', id: randomUUID(), text, replyTo }, user)).message.seq;
    const above = await send(second, '屏幕外的消息');
    for (let n = 0; n < 11; n++) await send(n % 2 ? first : second, '周末去公园走走吧 ' + n);
    const clip = await send(second, '一半在屏幕上方，另一半还看得见，请留意气泡的可见范围。');
    const peer = await send(second, '等花开的时候，我们一起去看吧。记得带上小熊包。', clip);
    const mine = await send(first, '好呀');
    const quiet = await send(second, '收到啦');
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(token => localStorage.setItem('heart-note-session', token), first.token);
    await p.goto(base);
    const bubble = seq => p.locator('[data-seq="' + seq + '"] .bubble');
    const save = name => p.screenshot({ path: path.join(dir, name + '.png'), scale: 'css' });
    await bubble(quiet).waitFor();
    await p.evaluate(() => {
      const list = document.getElementById('messages');
      list.scrollTop = list.scrollHeight;
      window.observedBursts = [];
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!node.matches?.('.shatter-effect')) continue;
          const { x, y, width, height } = node.getBoundingClientRect();
          window.observedBursts.push({ x, y, width, height, count: node.childElementCount });
        }
      }).observe(list.parentElement, { childList: true, subtree: true });
    });
    const check = async (seq, label, submit, animate = true) => {
      const before = await bubble(seq).evaluate(node => {
        const r = node.getBoundingClientRect(), c = document.querySelector('#messages').getBoundingClientRect();
        const x = Math.max(c.left, r.left), y = Math.max(c.top, r.top);
        return { x, y, width: Math.min(c.right, r.right) - x, height: Math.min(c.bottom, r.bottom) - y };
      });
      const initial = await p.evaluate(() => window.observedBursts.length);
      await save(label + '-before');
      await submit();
      await bubble(seq).waitFor({ state: 'detached' });
      if (animate) await save(label + '-effect');
      if (animate) {
        await p.waitForTimeout(520);
        const remaining = await p.locator('.shatter-effect i').evaluateAll(nodes =>
          nodes.filter(node => Number(getComputedStyle(node).opacity) > .15).length);
        assert.ok(remaining >= 20, label + ' disappeared too early');
        await p.locator('.shatter-effect').waitFor({ state: 'detached', timeout: 1400 });
      } else await p.waitForTimeout(150);
      const events = await p.evaluate(i => window.observedBursts.slice(i), initial);
      assert.equal(events.length, Number(animate), label);
      if (animate) {
        for (const [key, value] of Object.entries(before)) {
          assert.ok(Math.abs(events[0][key] - value) < 1, label + ' ' + key + ' ' + JSON.stringify({ before, events }));
        }
        assert.ok(events[0].count >= 24);
      }
      assert.equal(await p.locator('.shatter-effect').count(), 0);
      console.log(label, JSON.stringify(events));
    };
    await p.locator('[data-retract="' + mine + '"]').tap();
    await check(mine, 'mine', () => p.locator('#retract-accept').tap());
    const retract = seq => () => post('messages/retract', { seq }, second);
    await p.setViewportSize({ width: 360, height: 650 });
    await p.addStyleTag({ content: '.thread { transform: translateY(5px) scale(.95) }' });
    await p.waitForTimeout(200);
    await check(peer, 'quoted-peer', retract(peer));
    await check(above, 'offscreen', retract(above), false);
    await bubble(clip).evaluate(node => {
      const list = document.querySelector('#messages');
      // Simulate a keyboard covering all but the last couple of messages.
      list.parentElement.style.cssText += ';max-height:123px';
      list.scrollTop += (node.getBoundingClientRect().top - list.getBoundingClientRect().top) / .95 + 31;
    });
    assert.ok(await bubble(clip).evaluate(node =>
      node.getBoundingClientRect().top < document.querySelector('#messages').getBoundingClientRect().top));
    await check(clip, 'partial', retract(clip));
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await check(quiet, 'reduced', retract(quiet), false);
    await p.reload();
    await p.locator('.message').first().waitFor();
    await p.waitForTimeout(300);
    for (const seq of [above, mine, peer, clip, quiet]) assert.equal(await bubble(seq).count(), 0);
    assert.equal(await p.locator('.shatter-effect').count(), 0);
    const settings = p.locator('[data-tab=settings]');
    await settings.tap();
    assert.equal(await p.locator('#notify-enable').count(), 0);
    assert.match(await p.locator('.settings-version').innerText(), /v\d+\.\d+\.\d+/);
    await p.locator('#cover-file').setInputFiles(path.join(__dirname, '../ops/ios-ui/widget-pair.jpg'));
    const photo = p.locator('#cover-view');
    await photo.waitFor();
    const otherCover = async () => {
      const result = await context.request.get(base + 'api/widget/cover', {
        headers: { Authorization: 'Bearer ' + second.token }
      });
      assert.equal(result.status(), 200);
      return (await result.json()).jpeg;
    };
    const shared = await otherCover();
    assert.ok(shared && shared.length <= 150 * 1024 * 4 / 3);
    assert.ok((await photo.getAttribute('src')) === 'data:image/jpeg;base64,' + shared);
    await save('cover');
    // Simulate a rejected replacement. The original thumbnail and the other
    // member's cover must survive every failure with a useful reason.
    for (const [status, error, expected] of [
      [400, 'invalid_cover', '合照格式无法识别'],
      [413, 'body_too_large', '这张照片太大'],
      [401, 'unauthorized', '登录已失效'],
      [429, 'rate_limited', '操作有点快']
    ]) {
      await p.route('**/api/widget/cover', route => route.fulfill({ status, json: { error } }), { times: 1 });
      await p.locator('#cover-file').setInputFiles(path.join(__dirname, '../ios/AppIcon60x60@3x.png'));
      await p.locator('#feedback').filter({ hasText: expected }).waitFor();
      assert.ok((await photo.getAttribute('src')) === 'data:image/jpeg;base64,' + shared);
      assert.ok(await otherCover() === shared);
    }
    await p.locator('#cover-file').setInputFiles(path.join(__dirname, '../ios/AppIcon60x60@3x.png'));
    await p.locator('#feedback').filter({ hasText: '合照已保存' }).waitFor();
    const replacement = await otherCover();
    assert.ok(replacement && replacement !== shared);
    assert.ok((await photo.getAttribute('src')) === 'data:image/jpeg;base64,' + replacement);
    for (const [width, height] of [[360, 640], [640, 360]]) {
      // Reshape only the disposable local sample. Check the actual layout
      // after a new upload and ensure the server did not crop either edge.
      const bytes = await photo.evaluate(async (img, [w, h]) => {
        await img.decode();
        const sample = document.createElement('canvas');
        sample.width = w;
        sample.height = h;
        sample.getContext('2d').drawImage(img, 0, 0, w, h);
        return sample.toDataURL('image/jpeg').split(',')[1];
      }, [width, height]);
      await p.locator('#cover-file').setInputFiles({
        name: 'fit.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(bytes, 'base64')
      });
      await p.waitForFunction(([w, h]) => {
        const img = document.querySelector('#cover-view');
        return img.complete && img.naturalWidth === w && img.naturalHeight === h;
      }, [width, height]);
      const bounds = await photo.boundingBox();
      assert.ok(bounds.width <= 68 && bounds.height <= 72);
      assert.ok(Math.abs(bounds.width / bounds.height - width / height) < 0.01);
      assert.equal(await photo.getAttribute('src'), 'data:image/jpeg;base64,' + await otherCover());
    }
    console.log('PASS native aspect ratios for portrait and landscape thumbnails');
    await post('widget/cover', { jpeg: shared }, second);
    const scroller = p.locator('.settings-scroll');
    const bottom = await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop; });
    assert.ok(bottom > 0);
    await p.locator('[data-tab=chat]').tap();
    await settings.tap();
    assert.equal(await scroller.evaluate(el => el.scrollTop), bottom);
    await p.waitForFunction(value => document.querySelector('#cover-view').src === 'data:image/jpeg;base64,' + value, shared);
    console.log('PASS upload errors, no data loss, replacement by both members');
    await save('restored');
    p.once('dialog', dialog => dialog.accept());
    await p.locator('#cover-remove').tap();
    await photo.waitFor({ state: 'hidden' });
    assert.ok(!(await otherCover()));
    console.log('PASS shared cover, settings position and removal');
    assert.deepEqual(errors, []);
    console.log('PASS local, remote, clip, offscreen, reduced motion and reload');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
