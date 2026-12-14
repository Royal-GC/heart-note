'use strict';
// Exercise the standalone Scriptable template without a device, a pair or a network.
// The surface is a local stub for text, tap URLs and scheduling, not a WidgetKit test.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
const raw=fs.readFileSync(path.join(__dirname,'../ios/OfflineWidget.js'),'utf8');
assert(!/fetch\(|\bRequest\b|\bKeychain\b|FileManager|Pasteboard|https?:/.test(raw));
async function run(instant,entry,parameter,size='small'){
  let output,complete=false;
  const lines=[],links=[];
  class Widget {
    setPadding(){} centerAlignContent(){} layoutVertically(){} addSpacer(){}
    addStack(){return new Widget();}
    set url(value){this._url=value;links.push(value);}
    addText(s){lines.push(s);return {};}
  }
  class Clock extends Date {static now(){return Date.parse(instant);}}
  const template=raw.replace('const savedDate = "";','const savedDate = '+JSON.stringify(entry)+';');
  const code=new AsyncFunction('Date','args','config','ListWidget','Script','Color','Font',template);
  await code(Clock,{widgetParameter:parameter},{runsInWidget:true,widgetFamily:size},Widget,
             {setWidget:x=>output=x,complete:()=>complete=true},class Color {},
             {boldSystemFont(){},mediumSystemFont(){}});
  assert(complete);
  assert(output.refreshAfterDate.getTime()>Clock.now());
  return {lines,url:output._url,links,refresh:output.refreshAfterDate.toISOString()};
}
(async()=>{
  const at='2026-12-12T15:59:59Z',next='2026-12-12T16:00:01Z';
  const normal = await run(at,'2026-12-12','');
  assert(normal.lines.includes('第 1 天'));
  assert.equal(normal.refresh,'2026-12-12T16:00:30.000Z');
  assert.equal(normal.url,'heartnote://anniversary');
  assert((await run(next,'2026-12-12','')).lines.includes('第 2 天'));
  assert((await run('2024-03-01T00:00:00Z','','2024-02-28')).lines.includes('第 3 天'));
  for (const invalid of ['2026-02-31','12-20','2027-01-01','toString','javascript:bad']) {
    assert((await run(at,'',invalid)).lines.includes('请检查日期'));
  }
  assert.equal((await run(at,'','对方位置')).url,'heartnote://location');
  assert.equal((await run(at,'','小家')).url,'heartnote://home');
  assert.deepEqual((await run(at,'','2022-11-12','medium')).links,[
    'heartnote://anniversary','heartnote://home','heartnote://location']);
  console.log('PASS offline day count, Shanghai date boundary, leap day, invalid dates, shortcuts and medium links');
})().catch(err=>{console.error(err);process.exitCode=1;});
