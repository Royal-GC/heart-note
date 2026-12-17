'use strict';

// Keep the synchronized destinations on the existing 16 × 16 floor grid.
window.HeartFloor = (() => {
  const size = 16;
  const grid = value => Math.max(0, Math.min(size - 1, Math.floor(value * 4)));
  const center = cell => (cell + 0.5) / 4;
  const dimensions=(id,angle=0)=>{
    const [x,y]=window.HeartGeometry.pieces[id].foot;
    const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return [Math.ceil(Math.hypot(x*c,y*s)-1e-8),Math.ceil(Math.hypot(y*c,x*s)-1e-8)];
  };
  const footprint=(id,angle)=>dimensions(id,angle).map(v=>v/100);
  const approach=(id,flip,angle=0,offset=0)=>{
    const [shift,dy]=window.HeartGeometry.pieces[id].approach;
    const dx=(shift+offset)*(flip?-1:1),a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return [dx*c+dy*s,dy*c-dx*s];
  };
  // The bitsets are shipped with the art. Reading a local WebP back from a
  // canvas is restricted by file-origin WebViews, even after successful decode.
  const silhouettes = window.HeartGeometry?.hitMasks;
  const masks = new Map(Object.entries(silhouettes?.pieces || {}).map(
    ([id, packed]) => [id, atob(packed)]
  ));
  function hitPiece(id, x, y, width, height, flipped) {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const mask = masks.get(id);
    if (!mask) return true; // Old catalogs and non-prop hit targets use their rectangle.
    const tile = silhouettes.tile;
    const col = Math.floor(x * tile / width);
    const row = Math.floor(y * tile / height);
    const bit = row * tile + (flipped ? tile - 1 - col : col);
    return (mask.charCodeAt(bit >> 3) & (1 << (bit & 7))) !== 0;
  }
  const directions = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
  const index = (x,y) => y * size + x;

  function route(start, target, objects, interaction = null) {
    const clear = ([x,y]) => x >= 0 && y >= 0 && x <= 4 && y <= 4 && !objects.some(piece =>
      Math.abs(x-piece.x) < piece.radius[0] && Math.abs(y-piece.y) < piece.radius[1]);
    const lineClear = (a,b) => {
      const steps = Math.max(1, Math.ceil(distance(a,b) / .04));
      for (let i=1; i<=steps; i++) {
        const t=i/steps;
        if (!clear([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])) return false;
      }
      return true;
    };
    const from=start.map(grid), dest=target.map(grid);
    const destination=dest.map(center);
    if(!interaction && clear(start) && lineClear(start,destination)) {
      return {points:[start,destination],x:dest[0],y:dest[1],reached:true};
    }
    const origin={cell:from, point:start, cost:0, before:null};
    const first=index(...from), open=[origin], visited=new Map([[first,origin]]);
    let best=null, bestScore=Infinity;

    while (open.length) {
      let nearest=0;
      for (let i=1;i<open.length;i++) if (open[i].cost<open[nearest].cost) nearest=i;
      const node=open.splice(nearest,1)[0];
      const [cx,cy]=node.cell;
      if (visited.get(index(cx,cy))!==node) continue;
      const landing=node.cell.map(center);
      if (clear(landing) && (!interaction || distance(landing,interaction.point)<=interaction.reach)) {
        if (!interaction && cx===dest[0] && cy===dest[1] && (node!==origin || lineClear(start,landing))) {
          best=node;break;
        }
        const score=distance(landing,target)+node.cost*.12;
        if (score<bestScore && (node!==origin || lineClear(start,landing))) {
          best=node;bestScore=score;
        }
      }
      for (const [dx,dy] of directions) {
        const x=cx+dx,y=cy+dy;
        if (x<0 || y<0 || x>=size || y>=size) continue;
        const point=[center(x),center(y)];
        if (!clear(point)) continue;
        // A layout changed by the other resident may leave the actor on a covered cell.
        // Allow stepping out of that cell, then require unobstructed segments.
        if ((node!==origin || clear(start)) && !lineClear(node.point,point)) continue;
        const cost=node.cost+distance(node.point,point), key=index(x,y);
        if ((visited.get(key)?.cost ?? Infinity)<=cost) continue;
        const next={cell:[x,y],point,cost,before:node};
        visited.set(key,next);open.push(next);
      }
    }

    if (!best) return {points:[start],x:from[0],y:from[1],reached:false};
    const points=[];
    for (let node=best;node;node=node.before) points.push(node.point);
    points.reverse();
    if (best===origin && distance(start,from.map(center))>.006) points.push(from.map(center));
    // Keep the corners that skirt furniture, smoothing the rest into straight runs.
    const smooth=[points[0]];
    for (let i=0;i<points.length-1;) {
      let next=points.length-1;
      while (next>i+1 && !lineClear(points[i],points[next])) next--;
      smooth.push(points[next]);i=next;
    }
    return {points:smooth,x:best.cell[0],y:best.cell[1],reached:!!interaction || best.cell.every((cell,i)=>cell===dest[i])};
  }
  function nearestCell(x,y,clear){
    if(clear(x,y))return [x,y];
    let best=null,score=Infinity;
    for(let i=0;i<size;i++)for(let j=0;j<size;j++){
      const d=(x-i)**2+(y-j)**2;
      if(d<score && clear(i,j)){score=d;best=[i,j];}
    }
    return best;
  }
  function landing(point,items){
    const cell=nearestCell(grid(point[0]),grid(point[1]),(i,j)=>!items.some(p=>
      Math.abs(center(i)-p.x)<p.radius[0] && Math.abs(center(j)-p.y)<p.radius[1]));
    return cell?cell.map(center):point;
  }
  function layoutIssues(place, items) {
    const rules=window.HeartGeometry, issues=new Map(), obstacles=[];
    const record=(key,n)=>{if(n>0)issues.set(key,n);};
    for(const key of Object.keys(items).sort()){
      const [id,x,y,,angle]=items[key],[rx,ry]=dimensions(id,angle);
      record('edge/'+key,Math.max(rx-x,ry-y,x+rx-400,y+ry-400));
      for(const [other,ox,oy,sx,sy] of obstacles)
        record('overlap/'+other+'/'+key,Math.max(0,rx+sx-Math.abs(x-ox))*Math.max(0,ry+sy-Math.abs(y-oy)));
      for(const [to,[dx,dy]] of Object.entries(rules.doors[place]))
        record('door/'+key+'/'+to,Math.max(0,rx+34-Math.abs(x-dx))*Math.max(0,ry+34-Math.abs(y-dy)));
      obstacles.push([key,x,y,rx,ry]);
    }
    const clear=(x,y)=>obstacles.every(([,ox,oy,rx,ry])=>Math.abs(x-ox)>=rx||Math.abs(y-oy)>=ry);
    const queue=[],seen=new Set();
    const seed=nearestCell(11,13,(i,j)=>clear(25*i+12.5,25*j+12.5));
    if(!clear(287.5,337.5))record('route/entry',1);
    if(seed){queue.push(seed);seen.add(index(...seed));}
    for(let n=0;n<queue.length;n++){
      const [i,j]=queue[n];
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const a=i+dx,b=j+dy,k=a+b*16;
        if(a<0||a>15||b<0||b>15||seen.has(k))continue;
        if(clear(a*25+12.5,b*25+12.5)&&clear((i+a+1)*12.5,(j+b+1)*12.5)){queue.push([a,b]);seen.add(k);}
      }
    }
    const reach=(key,x,y,r)=>{if(!queue.some(([i,j])=>(25*i+12.5-x)**2+(25*j+12.5-y)**2<=r*r))record('route/'+key,1);};
    reach('spawn',337.5,312.5,18);
    for(const [to,xy] of Object.entries(rules.doors[place]))reach(to,...xy,62);
    rules.fixed[place].forEach((xy,n)=>reach('fixed-'+n,...xy,78));
    for(const [key,[id,x,y,flip,angle]] of Object.entries(items)){
      const [dx,dy]=approach(id,flip,angle);reach(key,x+dx,y+dy,40);
    }
    return issues;
  }
  return {footprint,approach,route,center,grid,layoutIssues,hitPiece,landing};
})();
