'use strict';

// Preserve the shared outfit protocol. Model code loads only when Home opens.
window.HomeWardrobe=(()=>{
  const catalog = {
    hat: [['straw','奶油渔夫帽'],['moss-beret','青绿贝雷帽'],['berry-bonnet','莓粉针织帽'],['star-cap','夜蓝针织帽']],
    top: [['mist-jacket','雾蓝毛衣'],['sage-vest','薄荷毛衣'],['cable-cardigan','奶油毛衣'],['rose-cape','玫瑰毛衣']],
    bottom: [['linen-trousers','亚麻长裤'],['plum-pleats','梅紫背带裙'],['denim-shorts','靛蓝卷边裤']],
    dress: [['daisy-dress','雏菊背带裙'],['indigo-overalls','白衫蓝裤']],
    shoes: [['cream-slippers','奶油帆布鞋'],['caramel-boots','焦糖皮鞋'],['sage-wellies','青色帆布鞋'],['berry-maryjanes','莓紫小皮鞋']],
    accessory: [['wheat-scarf','麦黄小花'],['acorn-bag','花朵胸针'],['cherry-pin','奶油小花'],['lavender','淡紫小花']],
  };
  const labels = {hat:'帽子',top:'上装',bottom:'下装',dress:'连体衣',shoes:'鞋子',accessory:'配饰'};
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
      return [legacy,index<0?null:index];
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
  const shades={
    top:['#778cae','#89b6a5','#f7dabb','#c67885'],hat:['#e7c593','#748572','#cf8799','#7786ac'],
    bottom:['#e3bb8a','#965778','#617fa7'],dress:['#d68556','#4b6895'],shoes:['#f4ddc9','#926043','#799c83','#95436d'],
    accessory:['#edb940','#d16655','#fff6d3','#9d88ce'],base:['#7285a2','#d78157','#ecd2af','#ae9cca','#d69b5b','#689988'],
    hair:['#35272a','#884e3d','#79442b','#a3673e','#30263a','#6e3a50'],face:['#392e30','#664139','#4e3a38','#945045','#51303d','#7a3933']
  };
  return {catalog,labels,poses,resolve,project,defaults,features,load,shades};
})();
