import test from 'node:test';
import assert from 'node:assert/strict';
import { getTemplate } from '../../../agent/templates/gameTemplates.js';
import { getEngine } from './registry.js';
import { createLane, variants } from './trials.js';

function campaign(genre) {
  const game = { genre, config:getTemplate(genre).config };
  return createLane(genre,variants(game)[0],42);
}

for (const genre of ['shooter','platformer','adventure']) {
  test(genre + ' waits for the first action and survives a checkpoint round trip', () => {
    const lane = campaign(genre);
    for (let i=0;i<120;i++) lane.step({});
    assert.equal(lane.state.frame,0);
    lane.step({right:true});
    const copy = JSON.parse(JSON.stringify(lane.state));
    getEngine(genre).update(copy,{left:true});
    assert.equal(copy.frame,2);
    assert.equal(lane.state.frame,1);
  });
}

test('all three island courses can be cleared with movement and double jumps', () => {
  const lane = campaign('platformer');
  const s = lane.state;
  for (let i=0;i<5000 && !s.over;i++) {
    const p = s.player;
    const ground = s.platforms[p.ground];
    const patrol = s.enemies.some(e=>e.x>p.x && e.x-p.x<57 && Math.abs(e.y-p.y)<36);
    const next = s.platforms.find(t=>t.x>p.x+14);
    const jump = ground ? patrol || (ground.kind!=='flag' && p.x+14>ground.x+ground.w-9)
      : p.vy>2 && p.jumps>0 && next && next.x-p.x>30;
    lane.step({right:true,jump});
  }
  assert.equal(s.level,3);
  assert.ok(s.solved);
});

test('temple gates require the crystals and every room has a navigable route', () => {
  const lane = campaign('adventure');
  const s = lane.state;
  const paths = [
    [[4,4],[8,4],[8,2],[7,2],[3,2],[3,0],[2,0],[8,0]],
    [[2,4],[3,4],[3,0],[0,0],[3,0],[3,2],[5,2],[5,1],[6,1],[6,4],[8,4],[6,4],[6,0],[8,0]],
    [[0,0],[2,0],[6,0],[8,0],[8,4],[6,4],[2,4],[8,4],[8,2]],
    [[0,0],[0,4],[0,2],[4,2],[8,2],[8,4],[8,0],[8,2]],
  ];
  for (let i=0;i<3000 && !s.over;i++) {
    const path = paths[s.level-1];
    const [col,row] = path[0];
    const p = s.player;
    const dx=64+col*64-p.x-12, dy=90+row*62-p.y-12;
    if (Math.hypot(dx,dy)<4) path.shift();
    const danger = s.enemies.some(e=>Math.hypot(e.x-p.x-12,e.y-p.y-12)<57 && !e.stun) ||
      s.rays.some(r=>r.life<31 && Math.abs(r.at-p[r.dir]-12)<24);
    lane.step({left:dx< -2.5,right:dx>2.5,up:dy< -2.5,down:dy>2.5,shoot:danger && !s.cooldown && !s.held});
  }
  assert.equal(s.level,4);
  assert.equal(s.coins.length,0);
  assert.ok(s.solved);
});

test('the pulse clears incoming fire and refitting requires a fresh press', () => {
  const lane = campaign('shooter');
  const s = lane.state;
  lane.step({left:true});
  s.time=s.waveFrames;
  lane.step({});
  assert.equal(s.phase,'boss');
  s.enemies[0].hp=1;
  s.energy=100;
  s.shots.push({x:100,y:100,vx:2,vy:0});
  s.beams.push({x:305,life:25});
  lane.step({shoot:true});
  assert.equal(s.energy,12); // The killing blow earns a fresh charge.
  assert.equal(s.shots.length+s.beams.length,0);
  assert.equal(s.phase,'refit');
  const before=s.fireRate;
  lane.step({right:true,shoot:true});
  assert.equal(s.phase,'refit');
  lane.step({});
  lane.step({shoot:true});
  assert.equal(s.level,2);
  assert.ok(s.fireRate<before);
});

test('a pilot can clear the fleet using only movement, pulses and wing upgrades', () => {
  const lane = campaign('shooter');
  const s = lane.state;
  for(let i=0;i<12000 && !s.over;i++) {
    if (s.phase==='refit') {
      lane.step({shoot:!s.held});
      continue;
    }
    const x=s.player.x+17, y=s.player.y+17;
    const target=s.enemies.filter(e=>e.y<y-70)
      .sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
    const aim=target ? target.x+target.w/2 : 320;
    // Score nearby dodge positions against the visible volleys.
    let best=-Infinity, dest=x;
    for(let dx=-110;dx<=110;dx+=10) {
      const d=x+dx;
      if(d<20 || d>620) continue;
      let value=-Math.abs(d-aim)-.2*Math.abs(dx);
      for(const b of s.beams) if(b.life<57 && Math.abs(b.x-d)<40) value-=500;
      for(const b of s.shots) if(b.vy>0 && Math.abs(b.y-y)<95 && b.y<y+14) {
        const intercept=b.x+b.vx*Math.min(24,(y-b.y)/b.vy);
        value-=Math.max(0,45-Math.abs(intercept-d))*7;
      }
      for(const e of s.enemies) if(e.y+e.h>y-85 && e.y<y+20) {
        value-=Math.max(0,60-Math.abs(e.x+e.w/2-d))*6;
      }
      if(value>best) { best=value; dest=d; }
    }
    const shoot=s.energy===100 && !s.held && (s.phase==='boss'||best< -40||s.enemies.length>4);
    lane.step({left:dest<x,right:dest>x,down:true,shoot});
  }
  assert.equal(s.level,3);
  assert.equal(s.wings,2);
  assert.ok(s.solved);
});
