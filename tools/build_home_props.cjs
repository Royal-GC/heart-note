// Run after building client/home3d, with the local play_home.py server running.
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const sharp=require('sharp');
const server=path.join(__dirname,'..','server');
const catalog=JSON.parse(fs.readFileSync(path.join(server,'home_geometry.json'),'utf8'));
const base='http://127.0.0.1:'+Number(process.argv[2]||18419)+'/heart-note/';
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    page.on('pageerror',e=>console.error(e));
    await page.goto(base+'home.html');
    await page.evaluate(data=>{window.HeartGeometry=data;},catalog);
    if(!await page.evaluate(()=>!!window.HomeResidents))await page.addScriptTag({url:base+'home-residents.js'});
    const cells=[];
    for(const [id,spec] of Object.entries(catalog.pieces)){
      const data=await page.evaluate(async id=>{
        if(!await HomeResidents.prepareProp(id))throw Error('Failed to load '+id);
        const pic=HomeResidents.prop(id,{angle:0,phase:0,on:true,occupied:false,track:0,pixels:640});
        return pic.image.toDataURL('image/png').split(',')[1];
      },id);
      const input=await sharp(Buffer.from(data,'base64')).resize(320,320).png().toBuffer();
      cells.push({input,left:(spec.tile%4)*320,top:Math.floor(spec.tile/4)*320});
    }
    await sharp({create:{width:1280,height:320*catalog.atlasRows,channels:4,background:'#00000000'}})
      .composite(cells).webp({quality:96,alphaQuality:100,smartSubsample:true,effort:6})
      .toFile(path.join(server,'web/home-props.webp'));
    console.log('Rendered',cells.length,'pieces. Run python tools/build_home_geometry.py next.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
