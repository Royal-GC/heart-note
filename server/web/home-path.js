'use strict';

// Navigation uses the same 16 × 16 floor grid as the synchronized avatar destinations.
window.HeartFloor = (() => {
  const size = 16;
  const grid = v => Math.max(0, Math.min(size - 1, Math.floor(v * 4)));
  const center = v => (v + 0.5) / 4;
  const footprint = id => ['bed','daybed','loveseat','range','dining'].includes(id) ? [.53,.46] : [.34,.34];
  function layout(slots) {
    return Object.entries(slots).filter(([,piece]) => piece).map(([slot,[id,col,row]]) => ({
      slot, id, x: .78 + col * 1.13, y: .82 + row * 1.02, radius: footprint(id)
    }));
  }
  function route(start, target, objects) {
    const inside = (x,y) => x >= 0 && y >= 0 && x < size && y < size;
    const clear = (x,y) => inside(x,y) && !objects.some(p =>
      Math.abs(center(x)-p.x) < p.radius[0] && Math.abs(center(y)-p.y) < p.radius[1]);
    const index = (x,y) => y * size + x;
    const distance = (a,b) => (a[0]-b[0])**2 + (a[1]-b[1])**2;
    const from = [grid(start[0]),grid(start[1])];
    const dest = [grid(target[0]),grid(target[1])];
    const queue = [from], previous = new Map([[index(...from), null]]);
    let closest = from;
    for (let i=0; i<queue.length; i++) {
      const cell = queue[i];
      if (distance(cell,dest) < distance(closest,dest)) closest = cell;
      if (cell[0] === dest[0] && cell[1] === dest[1]) break;
      for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
        const x=cell[0]+dx, y=cell[1]+dy;
        if (!clear(x,y) || previous.has(index(x,y))) continue;
        if (dx && dy && (!clear(x,cell[1]) || !clear(cell[0],y))) continue;
        previous.set(index(x,y),cell);
        queue.push([x,y]);
      }
    }
    const points=[];
    for(let cell=closest; cell; cell=previous.get(index(...cell))) points.push(cell.map(center));
    points.reverse();
    points[0]=start;
    if (points.length === 1) points.push(closest.map(center));
    return {points, x:closest[0], y:closest[1]};
  }
  return {layout,route,center,grid};
})();
