'use strict';

// Preserve the shared outfit protocol. Model code loads only when Home opens.
window.HomeWardrobe=(()=>{
  const pairs=[
    ['榛果与铃兰',['academym','榛果学院',6,'everyday-sneaker'],['academyf','铃兰学院',7,'cocoa-shoes']],
    ['樱桃周末',['weekendm','海盐单车',8,'cream-slippers'],['weekendf','樱桃周末',9,'blush-steps']],
    ['橘子球场',['motom','赛道蓝调',6,'varsity-canvas'],['motof','橘子网球',9,'caramel-boots']],
    ['柠檬海风',['harborm','薄荷海风',6,'cream-slippers'],['harborf','柠檬汽水',7,'blush-steps']],
    ['午后咖啡',['coffeem','榛子拿铁',8,'everyday-sneaker'],['coffeef','蓝莓摩卡',9,'cocoa-shoes']],
  ];
  const designs=pairs.flatMap(([,m,f])=>[m,f]);
  const studio=designs.map(([key])=>key);
  const catalog = {
    hat: [['straw','奶油渔夫帽'],['moss-beret','松绿贝雷帽'],['berry-bonnet','莓粉针织帽'],['star-cap','夜蓝针织帽'],
      ['honey-wool','蜂蜜针织帽'],['snow-knit','初雪针织帽'],['cherry-beret','樱桃贝雷帽'],['lilac-beret','丁香贝雷帽'],
      ['vanilla-wool','香草针织帽'],['tea-beret','青茶贝雷帽']],
    top: [['mist-jacket','雾蓝毛衣'],['sage-vest','薄荷毛衣'],['cable-cardigan','奶油毛衣'],['rose-cape','玫瑰毛衣'],
      ['navy-sailor','海盐条纹衫'],['pine-varsity','松绿棒球服'],['honey-hoodie','蜂蜜连帽衫'],['cherry-knit','樱桃毛衣'],['lilac-cable','丁香毛衣'],['apricot-knit','杏色毛衣'],['night-varsity','夜蓝棒球服'],
      ['peach-hoodie','蜜桃连帽衫'],['sage-varsity','青茶棒球服'],['berry-varsity','莓果棒球服'],['lagoon-sailor','浅湾条纹衫']],
    bottom: [['linen-trousers','亚麻长裤'],['plum-pleats','梅紫格裙'],['denim-shorts','靛蓝卷边裤'],
      ['check-skirt','红茶格裙'],['sea-pleats','海盐格裙'],['cocoa-cords','可可灯芯绒'],['ice-jeans','水洗牛仔裤'],['petal-pants','藕粉卷边裤']],
    dress: [['daisy-dress','雏菊背带裙'],['indigo-overalls','白衫蓝裤'],
      ['tartan-dress','森林格裙'],['sky-dress','晴空水玉裙'],['berry-dress','草莓蛋糕裙'],
      ...designs.map(([key,name])=>[key,name])],
    shoes: [['cream-slippers','奶油帆布鞋'],['caramel-boots','焦糖皮鞋'],['sage-wellies','青色帆布鞋'],['berry-maryjanes','莓紫皮鞋'],
      ['varsity-canvas','海军帆布鞋'],['cocoa-shoes','栗棕小皮鞋'],['blush-steps','蜜桃小皮鞋'],['everyday-sneaker','日常帆布鞋']],
    accessory: [['wheat-scarf','麦黄小花'],['acorn-bag','花朵胸针'],['cherry-pin','奶油小花'],['lavender','淡紫小花'],
      ['plush-bag','小熊腰包'],['mocha-bag','摩卡熊包']],
  };
  const labels = {hat:'帽饰',top:'上装',bottom:'下装',dress:'连体衣',shoes:'鞋子',accessory:'配饰'};
  // The paired identity is stable across handset and body changes. Keep the
  // full catalog in its original order so pre-2.12 outfits still decode.
  const chaoItems=new Set([
    'straw','moss-beret','star-cap','honey-wool','snow-knit',
    'mist-jacket','cable-cardigan','navy-sailor','pine-varsity','honey-hoodie','apricot-knit','night-varsity',
    ...pairs.map(([,m])=>m[0]),
    'linen-trousers','denim-shorts','cocoa-cords','ice-jeans','indigo-overalls',
    'cream-slippers','sage-wellies','varsity-canvas','everyday-sneaker','acorn-bag','mocha-bag'
  ]);
  const sideOf=id=>chaoItems.has(id)?0:1;
  const sideFor=(model,role=model.role)=>role===model.boyRole?0:1;
  const racks=[0,1].map(side=>Object.fromEntries(Object.entries(catalog)
    .map(([slot,items])=>[slot,items.filter(([id])=>sideOf(id)===side)])));
  const hairNames=['墨色短发','栗色短卷','茶色短发','蜂蜜波波','蓝黑短发','红棕短卷',
    '焦糖侧分','茉莉长卷发','栗子碎卷','铃铛双长辫'];
  // A hand-picked hairstyle always wins. With “随造型” the suggested hair is
  // derived at render time, so trying on a set cannot overwrite a saved choice.
  function suggestedHair(g){
    const item=g.dress&&g.dress!=='default'?g.dress:g.top;
    return designs.find(([key])=>key===item)?.[2];
  }
  const sets = [
    ['松林来信',['moss-beret','pine-varsity','cocoa-cords',null,'everyday-sneaker',null],
      ['tea-beret','sage-varsity','check-skirt',null,'cocoa-shoes',null]],
    ['海盐汽水',[null,'navy-sailor','ice-jeans',null,'varsity-canvas',null],
      [null,'lagoon-sailor','sea-pleats',null,'caramel-boots','cherry-pin']],
    ['蜂蜜面包',['honey-wool','honey-hoodie','cocoa-cords',null,'cream-slippers',null],
      ['vanilla-wool','peach-hoodie','check-skirt',null,'blush-steps','plush-bag']],
    ['樱桃茶会',[null,null,'linen-trousers','indigo-overalls','everyday-sneaker','acorn-bag'],
      ['cherry-beret',null,'petal-pants','berry-dress','blush-steps',null]],
    ['初雪散步',['snow-knit','mist-jacket','ice-jeans',null,'cream-slippers','mocha-bag'],
      ['lilac-beret','lilac-cable','plum-pleats',null,'berry-maryjanes','wheat-scarf']],
    ['晴空野餐',['straw','cable-cardigan','linen-trousers',null,'sage-wellies','mocha-bag'],
      [null,null,'petal-pants','sky-dress','caramel-boots','cherry-pin']],
    ['红茶书屋',[null,'apricot-knit','denim-shorts',null,'everyday-sneaker','mocha-bag'],
      [null,null,'petal-pants','tartan-dress','cocoa-shoes','plush-bag']],
    ['夜航星星',['star-cap','night-varsity','ice-jeans',null,'varsity-canvas','mocha-bag'],
      [null,'berry-varsity','sea-pleats',null,'berry-maryjanes','lavender']],
    ...pairs.map(([title,m,f])=>[title,[null,null,'linen-trousers',m[0],m[3],null],
      [null,null,'petal-pants',f[0],f[3],null]]),
  ];
  const forSet=(index,avatar)=>Object.fromEntries(Object.keys(catalog).map((slot,i)=>[slot,sets[index][1+avatar%2][i]]));
  const normalize=look=>({avatar:look.avatar,garments:{...defaults(),...look.garments},features:{...features(),...look.features}});
  const equal=(a,b)=>!!a&&!!b&&JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
  const nameOf=(slot,id)=>catalog[slot]?.find(([value])=>value===id)?.[1];
  function description(look,side=look.avatar%2){
    const {garments:g,avatar}=look;
    const theme=sets.findIndex((_,i)=>equal(look,{...look,garments:forSet(i,side)}));
    if(theme>=0)return sets[theme][0];
    return nameOf('dress',g.dress)||nameOf('top',g.top)||nameOf('bottom',g.bottom)||nameOf('hat',g.hat)||nameOf('accessory',g.accessory)||'日常搭配';
  }
  function wornPieces(look){
    const a=look.avatar,g={...look.garments};
    if(g.hat==='default')g.hat=a===2?'straw':a===5?'lilac-beret':null;
    if(g.shoes==='default')g.shoes=a%2?'caramel-boots':'everyday-sneaker';
    if(g.accessory==='default')g.accessory=a===1?'cherry-pin':null;
    if(g.dress==='default')g.dress=a===1&&g.bottom==='default'&&g.top==='default'?'daisy-dress':null;
    if(g.top==='default')g.top=['mist-jacket','cable-cardigan','cable-cardigan','lilac-cable','apricot-knit','sage-vest'][a];
    if(g.bottom==='default')g.bottom='linen-trousers';
    return g;
  }
  // When the partner is mixing pieces, choose the closest coordinating
  // theme. Do not copy their clothes, face, features or body.
  function matchTheme(look,partnerSide){
    const worn=wornPieces(look);
    let best=0,score=-1;
    sets.forEach((_,index)=>{
      const other=forSet(index,partnerSide);
      let value=0;
      for(const [slot,weight] of Object.entries({dress:24,top:14,bottom:6,hat:4,shoes:2,accessory:1})){
        if(worn.dress && (slot==='top'||slot==='bottom'))continue;
        if(worn[slot]&&worn[slot]===other[slot])value+=weight;
      }
      if(value>score){best=index;score=value;}
    });
    return best;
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
    return {avatar:model.bodyAvatars?.[role]??model.avatars[role], garments, features:{...features(),...model.features?.[role]}};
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
    ...sets.flatMap((_,i)=>['set-'+i+'-0','set-'+i+'-1']),
    ...['base','hair','face'].flatMap(slot=>Array.from({length:slot==='hair'?hairNames.length:6},(_,i)=>slot+'-'+i)),
    ...Object.values(catalog).flat().map(([id])=>id),
  ];
  // The generator and every thumbnail must use the same grid, including the
  // last partial row. The order of the legacy catalog above stays unchanged.
  const columns=10;
  const atlas={columns,rows:Math.ceil(tiles.length/columns),cell:152};
  return {studio,catalog,hairNames,suggestedHair,sideFor,sideOf,racks,matchTheme,labels,poses,resolve,project,defaults,features,load,sets,forSet,normalize,equal,description,tiles,atlas,wornPieces};
})();
