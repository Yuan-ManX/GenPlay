import test from 'node:test';
import assert from 'node:assert/strict';
import { arrangeRooms, paintCell, solveRoom, suggestTile } from '../../../shared/phaseRooms.js';
import { getEngine } from './registry.js';
import { roomPilot, runRooms } from './roomRun.js';
import { makeCompanion } from './companion.js';

const line=row=>[row,...Array(4).fill('#########')];

test('phase gates depend on actual switch entry and resting on the pad does not retrigger it',()=>{
  const engine=getEngine('adventure');
  const state=engine.init({width:640,height:400},{phaseRooms:[line('@oB*oA..>')]});
  for(let i=0;i<14;i++) engine.update(state,{right:true});
  assert.equal(state.phase,'B');
  for(let i=0;i<60;i++) engine.update(state,{});
  assert.equal(state.flips,1);
  engine.update(state,{hint:true});
  assert.equal(state.showPath,true);
  assert.equal(state.trail[0].phase,'B');
  const copy=JSON.parse(JSON.stringify(state));
  for(let i=0;i<100;i++) engine.update(copy,{right:true});
  assert.equal(copy.flips,2);
  assert.equal(copy.phase,'A');
  assert.ok(copy.won);
  assert.equal(state.flips,1);
});

test('route planning tracks loot when backtracking and finds a one-cell correction for a closed gate',()=>{
  const blocked=line('@.B..*..>');
  assert.ok(solveRoom(blocked).error);
  const fix=suggestTile(blocked);
  assert.equal(fix.cell,1);
  assert.equal(fix.to,'o');
  assert.ok(runRooms({phaseRooms:[fix.rows]}).won);
  const returnTrip=line('@>..oB.*.');
  const solved=solveRoom(returnTrip);
  assert.equal(solved.path.at(-1).cell,1);
  assert.equal(solved.switches,2);
  assert.equal(solveRoom(returnTrip,{cell:7,phase:'B',crystals:[]}).steps,6);
  assert.equal(paintCell(blocked,3,'@')[0],'..B@.*..>');
});

test('a clear grid route is different from a successful run against hunters',()=>{
  const guarded=line('@..!..*.>');
  assert.equal(solveRoom(guarded).steps,8);
  const guide=runRooms({phaseRooms:[guarded],player:{hp:1}});
  assert.equal(guide.won,false);
  assert.equal(guide.cleared,0);
  assert.equal(guide.hp,0);
  assert.ok(guide.frames>0);
});

test('seeded multi-room paths clear with pointer controls at every speed, with or without a companion',()=>{
  for(const seed of [0,1,42,4399,0xffffffff]) {
    const phaseRooms=arrangeRooms(null,{seed,count:4});
    assert.deepEqual(phaseRooms,arrangeRooms(null,{seed,count:4}));
    assert.notDeepEqual(phaseRooms,arrangeRooms(null,{seed:seed+1,count:4}));
    for(const speed of [1,4.6,10]) {
      const config={phaseRooms,player:{speed}};
      const guide=runRooms(config);
      assert.ok(guide.won);
      assert.ok(guide.flips>=9);
      assert.equal(guide.frames,guide.splits.reduce((n,r)=>n+r.frames,0));
      assert.deepEqual(runRooms({...config,companion:makeCompanion()}),guide);
    }
  }
  const config={phaseRooms:arrangeRooms(null,{seed:4399})};
  const trial=roomPilot(config);
  for(let i=0;i<176;i++) trial.step();
  const restored=roomPilot(config);
  for(let i=0;i<176;i++) restored.step();
  assert.deepEqual(trial.state,restored.state);
});

test('island camera round trips every cell and the screen HUD stays in place',async()=>{
  const {islandCamera}=await import('./diorama.js');
  const {phasePoint}=await import('./phaseGrid.js');
  const engine=getEngine('adventure');
  for(const yaw of [-32,0,21,32]) for(const pitch of [32,60]) {
    const config={phaseRooms:arrangeRooms(null,{seed:81}),diorama:{sky:'dusk',yaw,pitch}};
    const state=engine.init({width:640,height:400},config);
    const cam=islandCamera(state.diorama);
    for(let i=0;i<45;i++) {
      const {x,y}=phasePoint(i);
      const [a,b]=cam.point(x,y);
      assert.ok(a>0 && b>56 && a<640 && b<350);
      engine.onScreenPointer(state,a,b,false,false);
      assert.ok(Math.hypot(state.target.x-x,state.target.y-y)<1e-6);
    }
    engine.onScreenPointer(state,447,27,false,false);
    assert.equal(state.showPath,true);
    engine.onScreenPointer(state,550,27,false,false);
    assert.equal(state.trigger,true);
  }
});

test('replay shots use game events and have no influence on simulation or reduced motion',async()=>{
  const {roomShot}=await import('./roomShots.js');
  const {islandView}=await import('./diorama.js');
  const config={phaseRooms:arrangeRooms(null,{seed:4399,count:4})};
  const guide=runRooms(config);
  const view=islandView({sky:'tide',move:'follow'});
  const at=guide.beats.find(b=>b.event==='switch');
  assert.equal(guide.beats.filter(b=>b.event==='start').length,4);
  assert.equal(guide.beats.at(-1).event,'win');
  const shot=roomShot(view,guide,at.frame);
  assert.equal(shot.focusX,at.x);
  assert.equal(shot.focusY,at.y);
  assert.equal(roomShot(view,guide,at.frame,true),null);
  assert.deepEqual(runRooms({...config,diorama:view}),guide);
  assert.equal(islandView({sky:'unknown'}),null);
});

test('event camera keeps the actor inside the viewport and eases through pickups',async()=>{
  const {roomShot}=await import('./roomShots.js');
  const {islandView,islandCamera}=await import('./diorama.js');
  const config={phaseRooms:arrangeRooms(null,{seed:4399,count:4})};
  const guide=runRooms(config);
  const pilot=roomPilot(config);
  const view=islandView({sky:'frost',move:'follow'});
  let previous,level;
  do {
    const {player,frame,level:room}=pilot.state;
    const shot=roomShot(view,guide,frame,false,player);
    const camera=islandCamera(shot);
    const [x,y]=camera.point(player.x+12,player.y+12,47);
    assert.ok(x>20 && x<620 && y>45 && y<370);
    if (level===room) assert.ok(Math.abs(previous-shot.zoom)<.01);
    previous=shot.zoom; level=room;
  } while(pilot.step());
});
