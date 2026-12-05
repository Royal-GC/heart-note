'use strict';

// Keep the synchronized destinations on the existing 16 × 16 floor grid.
window.HeartFloor = (() => {
  const size = 16;
  const grid = value => Math.max(0, Math.min(size - 1, Math.floor(value * 4)));
  const center = cell => (cell + 0.5) / 4;
  const footprint = id => ['bed','daybed','loveseat','range','dining'].includes(id) ? [.53,.46] : [.34,.34];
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
  return {footprint,route,center,grid};
})();
