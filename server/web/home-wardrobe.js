'use strict';

// Preserve the shared outfit protocol. Model code loads only when Home opens.
window.HomeWardrobe=(()=>{
  const designs=[
    ['daisy-dress','雏菊背带上衣','雏菊半裙',1],['indigo-overalls','白衫工装上衣','靛蓝工装裤',0],
    ['tartan-dress','森林格上衣',null,1],['sky-dress','晴空水玉上衣','晴空水玉半裙',1],
    ['berry-dress','草莓上衣','草莓蛋糕半裙',1],
    ['academyf',null,'铃兰学院半裙',1],['harborf','柠檬汽水上衣',null,1],
    ['coffeef','蓝莓摩卡上衣',null,1],
  ];
  const formerDresses=new Set([...designs.map(([id])=>id),'academym','weekendm','weekendf','motom','motof','harborm','coffeem']);
  // Standalone pieces have their own tiles, never a legacy whole-dress ID.
  const latest=[
    ['c13','泡泡小鸭',null,0],
    ['ck13',null,'泡泡蓝短裤',0],
    ['c14','橡果菱格',null,0],
    ['ck14',null,'灯芯短裤',0],
    ['x13','口袋奶兔',null,1],
    ['xk13',null,'桃粉波点裤',1],
    ['x14','莓红开衫',null,1],
    ['xk14',null,'枫糖格裙',1],
  ];
  const separates=[
    ['c05','竹影盘扣',null,0],
    ['c08','栗子学院',null,0],
    ['c09','小熊邮差',null,0],
    ['c10','星轨赛车',null,0],
    ['x02','月湾水手',null,1],
    ['x04','白兔云朵',null,1],
    ['x05','紫藤来信',null,1],
    ['x06','法式山茶',null,1],
    ['ck02',null,'栗子短裤',0],
    ['ck03',null,'邮差口袋',0],
    ['ck05',null,'云纹阔腿',0],
    ['ck08',null,'闪电冲刺',0],
    ['ck09',null,'墨竹对襟',0],
    ['xk01',null,'紫藤叠香',1],
    ['xk02',null,'月湾百褶',1],
    ['xk04',null,'山茶方格',1],
    ['xk05',null,'月白风帆',1],
    ['xk06',null,'香芋风琴',1],
    ['xk07',null,'绒雪兔兜',1],
    ['xk08',null,'海盐裙裤',1],
    ['xk09',null,'鸢尾流苏',1],
    ['xk10',null,'黑茶褶边',1],
    ...latest,
  ];
  const pieces=[...designs,...separates];
  const splitOwners=new Map(pieces.flatMap(([id,top,bottom,side])=>[
    ...(top?[[id+'-top',side]]:[]),...(bottom?[[id+'-bottom',side]]:[])
  ]));
  const splitTiles=[...splitOwners.keys()];
  const splitAtlas={columns:10,rows:Math.ceil(splitTiles.length/10),cell:152};
  const catalog = {
    hat: [['straw','奶油渔夫帽'],['moss-beret','松绿贝雷帽'],['berry-bonnet','莓粉针织帽'],['star-cap','夜蓝针织帽'],
      ['honey-wool','蜂蜜针织帽'],['snow-knit','初雪针织帽'],['cherry-beret','樱桃贝雷帽'],['lilac-beret','丁香贝雷帽'],
      ['vanilla-wool','香草针织帽'],['tea-beret','青茶贝雷帽']],
    top: [['mist-jacket','雾蓝毛衣'],['sage-vest','薄荷毛衣'],['cable-cardigan','奶油毛衣'],['rose-cape','玫瑰毛衣'],
      ['navy-sailor','海盐条纹衫'],['pine-varsity','松绿棒球服'],['honey-hoodie','蜂蜜连帽衫'],['cherry-knit','樱桃毛衣'],['lilac-cable','丁香毛衣'],['apricot-knit','杏色毛衣'],['night-varsity','夜蓝棒球服'],
      ['peach-hoodie','蜜桃连帽衫'],['sage-varsity','青茶棒球服'],['berry-varsity','莓果棒球服']],
    bottom: [['linen-trousers','亚麻长裤'],['plum-pleats','梅紫格裙'],['denim-shorts','靛蓝卷边裤'],
      ['check-skirt','红茶格裙'],['sea-pleats','海盐格裙'],['cocoa-cords','可可灯芯绒'],['ice-jeans','水洗牛仔裤'],['petal-pants','藕粉卷边裤']],
    shoes: [['cream-slippers','奶油帆布鞋'],['caramel-boots','焦糖皮鞋'],['sage-wellies','青色帆布鞋'],['berry-maryjanes','莓紫皮鞋'],
      ['varsity-canvas','海军帆布鞋'],['cocoa-shoes','栗棕小皮鞋'],['blush-steps','蜜桃小皮鞋'],['everyday-sneaker','日常帆布鞋']],
    accessory: [['wheat-scarf','麦黄小花'],['acorn-bag','花朵胸针'],['cherry-pin','奶油小花'],['lavender','淡紫小花'],
      ['plush-bag','小熊腰包'],['mocha-bag','摩卡熊包']],
  };
  const originalTiles=Object.values(catalog).flat().map(([id])=>id);
  catalog.top.push(...pieces.filter(([,name])=>name).map(([id,label])=>[id+'-top',label]));
  catalog.bottom.push(...pieces.filter(([,,name])=>name).map(([id,,label])=>[id+'-bottom',label]));
  // The paired identity is stable across handset and body changes. Keep the
  // full catalog in its original order so pre-2.12 outfits still decode.
  const chaoItems=new Set([
    'straw','moss-beret','star-cap','honey-wool','snow-knit',
    'mist-jacket','cable-cardigan','navy-sailor','pine-varsity','honey-hoodie','apricot-knit','night-varsity',
    'linen-trousers','denim-shorts','cocoa-cords','ice-jeans',
    'cream-slippers','sage-wellies','varsity-canvas','everyday-sneaker','acorn-bag','mocha-bag'
  ]);
  const sideOf=id=>splitOwners.get(id)??(chaoItems.has(id)?0:1);
  const sideFor=(model,role=model.role)=>role===model.boyRole?0:1;
  const racks=[0,1].map(side=>Object.fromEntries(Object.entries(catalog)
    .map(([slot,items])=>[slot,items.filter(([id])=>sideOf(id)===side)])));
  // Group by cut, including printed and dyed variants. The original
  // color IDs stay in the outfit protocol and retain their individual tiles.
  const colorFamilies=[
    ['麻花毛衣',[
      ['mist-jacket','雾蓝'],['cable-cardigan','奶油'],['apricot-knit','杏色'],
      ['sage-vest','薄荷'],['rose-cape','玫瑰'],['cherry-knit','樱桃'],['lilac-cable','丁香']]],
    ['棒球服',[
      ['pine-varsity','松绿'],['night-varsity','夜蓝'],['sage-varsity','青茶'],['berry-varsity','莓果']]],
    ['翻领衬衫',[
      ['indigo-overalls-top','米白'],['navy-sailor','海盐条纹']]],
    ['背带上衣',[
      ['daisy-dress-top','雏菊'],['tartan-dress-top','森林格'],['sky-dress-top','晴空水玉'],['berry-dress-top','草莓']]],
    ['花朵半裙',[
      ['daisy-dress-bottom','雏菊'],['sky-dress-bottom','晴空水玉'],['berry-dress-bottom','草莓']]],
    ['蓬松短发',[['hair-0','墨色'],['hair-2','茶色'],['hair-4','蓝黑']]],
    ['短卷波波头',[['hair-1','栗色'],['hair-3','蜂蜜'],['hair-5','红棕']]],
    ['卷边长裤',[
      ['linen-trousers','亚麻色'],['denim-shorts','靛蓝'],['indigo-overalls-bottom','灰蓝'],
      ['cocoa-cords','可可绒'],['ice-jeans','水洗蓝'],['petal-pants','藕粉']]],
    ['格纹半裙',[
      ['plum-pleats','梅紫'],['check-skirt','红茶'],['sea-pleats','海盐']]],
    ['针织帽',[
      ['star-cap','夜蓝'],['honey-wool','蜂蜜'],['snow-knit','初雪蓝'],['berry-bonnet','莓粉'],['vanilla-wool','香草']]],
    ['贝雷帽',[
      ['moss-beret','松绿'],['cherry-beret','樱桃'],['lilac-beret','丁香'],['tea-beret','青茶']]],
    ['帆布鞋',[
      ['cream-slippers','奶油'],['sage-wellies','青色'],['varsity-canvas','海军蓝'],['everyday-sneaker','原色']]],
    ['搭扣小皮鞋',[
      ['caramel-boots','焦糖'],['berry-maryjanes','莓紫'],['cocoa-shoes','栗棕'],['blush-steps','蜜桃']]],
    ['小花发饰',[
      ['wheat-scarf','麦黄'],['cherry-pin','奶油'],['lavender','淡紫']]],
  ];
  const families=new Map(colorFamilies.flatMap(family=>family[1].map(([id])=>[id,family])));
  const hairNames=['墨色短发','栗色短卷','茶色短发','蜂蜜波波','蓝黑短发','红棕短卷',
    '焦糖侧分','茉莉长卷发','栗子碎卷','铃铛双长辫'];
  const groups=racks.map((rack,side)=>{
    // Hair tiles use the same picker as clothing, keeping numeric save IDs.
    const hair=hairNames.map((name,i)=>['hair-'+i,name]).filter((_,i)=>i%2===side);
    return Object.fromEntries(Object.entries({...rack,hair}).map(([slot,items])=>{
      const used=new Set(),result=[];
      for(const [id,name] of items){
        if(used.has(id))continue;
        const family=families.get(id);
        const variants=family?items.filter(([key])=>families.get(key)===family)
          .map(([key])=>({id:key,name:family[1].find(([value])=>value===key)[1]})):[];
        if(variants.length>1){
          for(const variant of variants)used.add(variant.id);
          result.push({id,name:family[0],variants});
        }else result.push({id,name,variants:[{id,name}]});
      }
      return [slot,result];
    }));
  });
  function normalize(look){
    const garments=defaults();
    for(const slot of Object.keys(garments)){
      if(Object.hasOwn(look.garments??{},slot))garments[slot]=look.garments[slot];
    }
    const dress=look.garments?.dress;
    if(formerDresses.has(dress)){
      garments.top=dress+'-top';
      garments.bottom=dress+'-bottom';
    }
    // Old local fitting drafts may still mention a garment removed after review.
    for(const [slot,id] of Object.entries(garments)){
      if(id!==null&&id!=='default'&&!catalog[slot].some(([key])=>key===id))garments[slot]='default';
    }
    return {avatar:look.avatar,garments,features:{...features(),...look.features}};
  }
  const equal=(a,b)=>!!a&&!!b&&JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
  function wornPieces(look){
    const a=look.avatar,g={...look.garments};
    if(g.hat==='default')g.hat=a===2?'straw':a===5?'lilac-beret':null;
    if(g.shoes==='default')g.shoes=a%2?'caramel-boots':'everyday-sneaker';
    if(g.accessory==='default')g.accessory=a===1?'cherry-pin':null;
    if(g.top==='default')g.top=['mist-jacket','daisy-dress-top','cable-cardigan','lilac-cable','apricot-knit','sage-vest'][a];
    if(g.bottom==='default')g.bottom=a===1?'daisy-dress-bottom':'linen-trousers';
    return g;
  }
  const legacyKeys = {hat:'hat',top:'clothes',shoes:'shoes',accessory:'accessory'};
  const poses = {idle:'站',walk:'走',sit:'坐',sleep:'躺',up:'上楼',down:'下楼',wave:'挥手'};
  const defaults = () => Object.fromEntries(Object.keys(catalog).map(key => [key,'default']));
  const features = () => ({hair:null,face:null});
  function resolve(model, role) {
    const garments=defaults();
    for (const [slot,legacy] of Object.entries(legacyKeys)) {
      const index=model.outfits?.[role]?.[legacy];
      if(Number.isInteger(index) && catalog[slot][index])garments[slot]=catalog[slot][index][0];
    }
    Object.assign(garments,model.garments?.[role]);
    return normalize({avatar:model.bodyAvatars?.[role]??model.avatars[role],garments,features:model.features?.[role]});
  }
  function project(garments) {
    return Object.fromEntries(Object.entries(legacyKeys).map(([slot,legacy])=>{
      const index=catalog[slot].findIndex(([id])=>id===garments[slot]);
      return [legacy,index<0||index>3?null:index];
    }));
  }
  let loading;
  function load(){
    if(window.HomeResidents)return Promise.resolve(window.HomeResidents);
    if(loading)return loading;
    loading=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='home-residents.js';
      const fail=()=>{script.remove();loading=null;reject(Error('3D engine unavailable'));};
      script.onerror=fail;
      script.onload=()=>window.HomeResidents?resolve(window.HomeResidents):fail();
      document.head.append(script);
    });
    return loading;
  }
  const tiles=[
    ...['base','hair','face'].flatMap(slot=>Array.from({length:slot==='hair'?hairNames.length:6},(_,i)=>slot+'-'+i)),
    ...originalTiles,
  ];
  // The generator and every thumbnail must use the same grid, including the
  // last partial row. The order of the legacy catalog above stays unchanged.
  const columns=10;
  const atlas={columns,rows:Math.ceil(tiles.length/columns),cell:152};
  const itemKey=([id,top])=>id+(top?'-top':'-bottom');
  const latestPieces=new Set(latest.map(itemKey));
  const newPieces=new Set(separates.map(itemKey));
  return {latestPieces,newPieces,catalog,hairNames,sideFor,sideOf,racks,groups,poses,resolve,project,defaults,features,load,normalize,equal,tiles,atlas,splitTiles,splitAtlas,wornPieces};
})();
