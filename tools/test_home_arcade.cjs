'use strict';
const assert=require('node:assert/strict');
global.window=global;
require('../server/web/home-arcade.js');
const blooms=()=>HeartArcade.blooms(()=>.01);
{
  const a=blooms(),s=a.state;
  for(let k=0;k<12;k++)a.input('left');
  assert.equal(s.tile.x,0);a.input('turn');a.input('right');a.input('turn');
  assert.equal(s.tile.x,1);a.input('drop');
  assert.equal(s.tiles[11][1],1);
  a.input('left');a.input('left');a.input('drop');
  assert.equal(s.lines,1);assert.ok(!s.tiles.flat().some(Boolean));
  assert.ok(s.score>55);
  for(let i=0;i<8;i++)s.tiles[11][i]=i===3||i===4?0:i%3+1;
  a.input('drop');assert.equal(s.lines,2);
  for(let j=0;j<13;j++){s.tile.color=(j%4)+1;a.input('drop');}
  assert.ok(s.over);
  console.log('PASS rotations, wall collision, 2x2 clear, full row, game over');
}
{
  const a=HeartArcade.bounce(),s=a.state;
  a.aim(-100);assert.equal(s.paddle-s.width/2,8);a.aim(160);a.input('launch');
  const seen=new Set(),hp=s.bricks.length;
  for(let n=0;n<65000&&!s.over;n++){
    seen.add(s.level);
    if(s.ready)a.input('launch');
    a.aim(s.x+Math.sin(n*.0085)*21);
    a.tick(1/45);
    assert.ok(s.x>=13&&s.x<=307&&s.y>=38);
  }
  assert.ok(s.score>=15*hp);
  assert.equal(seen.size,5);assert.ok(s.over&&s.won);assert.equal(s.lives,3);
  const b=HeartArcade.bounce();
  for(let n=0;n<4000&&!b.state.over;n++){
    if(b.state.ready)b.input('launch');b.aim(b.state.x>160?60:260);b.tick(.05);
  }
  assert.ok(!b.state.won&&b.state.over);assert.equal(b.state.lives,0);
  console.log('PASS complete five-stage bounce, brick hits, paddle tracking and misses');
}

{
  const a=blooms(),s=a.state;
  const first=s.tile.shape;a.input('hold');assert.equal(s.held.shape,first);
  const next=s.tile;a.input('hold');assert.equal(s.tile,next);
  a.input('drop');assert.equal(s.swapped,false);a.input('hold');assert.equal(s.tile.shape,first);
  const b=HeartArcade.bounce(),v=b.state;
  b.input('launch');v.drops.push({x:160,y:257,kind:'wide'},{x:160,y:257,kind:'shield'});
  b.tick(.03);assert.equal(v.width,104);assert.ok(v.shield);
  v.y=284;v.vy=160;b.tick(.02);
  assert.ok(v.vy<0&&!v.shield);assert.equal(v.lives,3);
  v.wide=.01;b.tick(.03);assert.equal(v.width,71);
  console.log('PASS once-per-tile reserve, wide paddle expiry and one-use shield');
}
{
  const a=HeartArcade.lake(()=>.31),s=a.state;
  for(let n=1;n<=3;n++){
    assert.equal(s.level,n);assert.equal(s.cards.length,4*n+4);
    a.input(0);assert.equal(s.flips.length,0);a.tick(2);
    a.input(0);a.input(0);assert.equal(s.flips.length,1);
    a.input(s.cards.findIndex(c=>c.id!==s.cards[0].id));a.input(2);
    assert.equal(s.flips.length,2);a.tick(.8);assert.equal(s.flips.length,0);
    for(let i=0;i<s.cards.length;i++){
      if(s.cards[i].found)continue;
      a.input(i);a.input(s.cards.findIndex((c,j)=>i!==j&&c.id===s.cards[i].id));
      assert.ok(s.cards[i].found);
    }
    a.tick(1);
  }
  assert.ok(s.over&&s.won);assert.equal(s.moves,21);assert.ok(s.score>1500);
  console.log('PASS three memory stages, mismatch delay, duplicate taps and victory');
}
