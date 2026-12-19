'use strict';
// Run against tools/play_home.py. Render the actual terrace in both directions,
// with a second resident or someone stopped on the threshold.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const base = 'http://127.0.0.1:' + Number(process.argv[2] || 8318) + '/heart-note/';
const out = path.resolve(process.argv[3] || 'output/playwright/terrace');
(async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    await fs.mkdir(out, { recursive: true });
    const page = await browser.newPage({viewport:{width:393,height:852}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + 'home.html');
    const result = await page.evaluate(async () => {
      const s = HeartScenes, files = [...Object.values(s.artNames), 'garden-view', 'living-view', 'leaves', 'portals'];
      const art = Object.fromEntries(await Promise.all(files.map(async name => {
        const image = new Image();
        image.src = 'home-' + name + '.webp';
        await image.decode();
        return [name, image];
      })));
      const views = { garden: art['garden-view'], living: art['living-view'], portals: art.portals };
      const make = (width, height) => Object.assign(document.createElement('canvas'), {width, height});
      const frame = make(478, 500), c = frame.getContext('2d', { willReadFrequently: true });
      const modes = ['morning', 'afternoon', 'sunset', 'night'], gate = 'bedroom-terrace';
      const gallery = make(3 * frame.width + 32, 4 * frame.height + 268);
      const g = gallery.getContext('2d');
      const summary = make(2 * 792, 2 * 405), q = summary.getContext('2d');
      g.fillStyle = '#fff9f0'; g.fillRect(0, 0, gallery.width, gallery.height);
      g.fillStyle = '#503224'; g.font = 'bold 28px Microsoft YaHei';
      ['关门', '半开', '全开'].forEach((label, col) => g.fillText(label, 215 + col * 486, 45));
      const stats = [];
      for (let offset = 0; offset <= 1000; offset++) {
        for(const [name,lo,hi] of [[gate,821,987],['balcony-kitchen',397,492],['kitchen-living',1140,1241]]){
          const p=s.standing({gate:name,offset});
          if(p.x>lo&&p.x<hi)throw Error('hidden saved stop '+name+' '+offset);
          const reload=s.standing(p.stop);
          if(Math.abs(reload.x-p.x)>.4)throw Error('unstable saved stop '+name+' '+offset);
        }
      }
      let frames = 0, peak = 0, worst = 0;
      function render(ctx, mode, finish, crossing) {
        const model = {fixtures: {[gate]: finish}}, house = art[s.artNames[s.baseLight(mode)]];
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(house, 0, 0, s.width, s.height);
        s.architecture(ctx,house);
        s.sunlight(ctx, mode);
        s.fixtures(ctx, model, crossing, house, views, mode, art.leaves);
        s.foreground(ctx,house,crossing,model,art.portals,{night:Number(mode==='night'),sunset:Number(mode==='sunset')});
        s.light(ctx, mode, 0);
      }
      for (const [row, mode] of modes.entries()) {
        const top = 120 + row * 548;
        g.fillText(['上午    06:00 – 12:00','午后    12:00 – 17:00','晚霞    17:00 – 19:00','星夜    19:00 – 06:00'][row], 14, top-12);
        const wide = make(1584, 810);
        const w = wide.getContext('2d');
        w.setTransform(1.5, 0, 0, 1.5, -665, -10);
        render(w, mode, 'oak', [{gate, open: 1}]);
        q.drawImage(wide, row % 2 * 792, Math.floor(row / 2) * 405, 792, 405);
        for (const finish of ['oak', 'cream', 'sage']) {
          c.setTransform(2, 0, 0, 2, -1704, -240);
          const sample = crossings => {
            render(c, mode, finish, crossings);
            frames++;
            const pixels = c.getImageData(0, 260, frame.width, 10).data;
            let hash = 0;
            for (const x of pixels) hash = Math.imul(31, hash) + x | 0;
            return { hash, pixels };
          };
          const band = i => sample([{ gate, open: i / 36 }]);
          const trace = [];
          band(0);
          for (let i = 0; i <= 36; i++) {
            trace.push(band(i));
            if (finish === 'oak' && i % 18 === 0) g.drawImage(frame, 8 + i / 18 * (frame.width + 8), top);
          }
          const check = (ok, message) => { if (!ok) throw Error(mode + ' ' + finish + ' ' + message); };
          const match = (a, b) => {
            if (a.hash === b.hash) return true;
            let total = 0;
            for (let j = 0; j < a.pixels.length; j++) {
              const diff = Math.abs(a.pixels[j] - b.pixels[j]);
              peak = Math.max(peak, diff);
              total += diff;
            }
            worst = Math.max(worst, total / a.pixels.length);
            return worst < 0.2 && peak < 10;
          };
          check(new Set(trace.map(x => x.hash)).size >= 35, 'stalled hinge');
          check(match(sample([{gate, still:true, open:0}]), trace[36]), 'door closed on stopped resident');
          check(match(sample([{gate, open:0.25}, {gate, open:0.75}]), trace[27]), 'second resident ignored');
          for (let i = 35; i >= 0; i--) check(match(band(i), trace[i]), 'unstable projection ' + i + ' mean ' + worst + ' peak ' + peak);
          check(match(trace[0], sample([])), 'door did not return to rest');
          stats.push([mode, finish, trace[0].hash, trace[36].hash]);
        }
      }
      return {stats, frames, peak, worst, gallery: gallery.toDataURL('image/jpeg', 0.94), summary: summary.toDataURL('image/jpeg', 0.94)};
    });
    for (const key of ['gallery', 'summary']) {
      await fs.writeFile(path.join(out, key + '.jpg'), Buffer.from(result[key].split(',')[1], 'base64'));
    }
    assert.equal(new Set(result.stats.map(row => row[2])).size, 12);
    assert.equal(new Set(result.stats.map(row => row[3])).size, 12);
    assert.deepEqual(errors, []);
    console.log({maxChannelDelta: result.peak, maxMeanDelta: result.worst});
    console.log('PASS', result.frames, 'frames, four phases, three finishes, stationary and overlapping residents, reversible glass doors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
