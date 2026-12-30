import { DEFAULT_KEYS, hit, clamp } from './engine.js';
import { advanceSprint, sprintTiming, validSprint } from './sprint.js';
import { drawHighway, highwayPoint } from './highway.js';

export default {
  random:()=>Math.random(), resolution:2,
  keys:{...DEFAULT_KEYS},
  hint:'左右键或点按两侧换道 · 避开车流',
  init({width:W,height:H},config={}) {
    const course=validSprint(config.sprint) ? config.sprint : null;
    const lanes=course ? 3 : clamp(Math.round(config.player?.lanes||3),2,8);
    const laneW=W/lanes,lane=Math.floor(lanes/2);
    const speed=config.obstacle?.speed||3.2;
    const obstacleSpeed=course ? clamp(speed,1,10) : speed;
    return {
      W,H,lanes,laneW,lane,steer:lane,lean:0,
      player:{x:(lane+.5)*laneW-18,y:H-60,w:36,h:50,speed:config.player?.speed || 5.2},
      obstacles:[],cells:[],frame:0,scrollY:0,score:0,over:false,
      obstacleSpawn:config.obstacle?.spawnEvery||24,obstacleSpeed,
      surviveScore:config.scoring?.survive??1,reduced:!!config.presentation?.reducedMotion,
      course,timing:course && sprintTiming(course.beat,obstacleSpeed),
      charge:0,combo:0,collected:0,passed:0,saves:0,flash:0,pulse:0,
    };
  },
  project(s,x,y) {
    const [u,v]=highwayPoint(s,x/s.laneW-.5,y);
    return [u-20,v-24];
  },
  onPointer(s,x) { s.tap=x<s.W/2 ? -1 : 1; },
  update(s,input) {
    if (s.over || (s.course && !s.frame && !s.tap && !input.left && !input.right && !input.shoot)) return;
    const left=input.left && !s._leftLock;
    const right=input.right && !s._rightLock;
    const last=s.lane;
    if (s.tap) s.lane=clamp(s.lane+s.tap,0,s.lanes-1);
    else {
      if (left) s.lane=Math.max(0,s.lane-1);
      if (right) s.lane=Math.min(s.lanes-1,s.lane+1);
    }
    s.tap=0;s._leftLock=!!input.left;s._rightLock=!!input.right;
    s.lean=s.reduced?0:s.lane!==last ? s.lane-last : s.lean*.78;
    s.steer=s.reduced?s.lane:s.steer+(s.lane-s.steer)*.55;
    s.player.x=(s.lane+.5)*s.laneW-s.player.w/2;
    s.frame++;
    s.scrollY=(s.scrollY+s.obstacleSpeed)%40;
    if (s.pulse) s.pulse--;
    if (s.flash) s.flash--;
    if (s.frame%60===0) s.score+=s.surviveScore;
    if (s.course) return advanceSprint(s);
    // Endless races retain the original random sequence and timing.
    if (s.frame%s.obstacleSpawn===0) {
      const lane=Math.floor(this.random()*s.lanes);
      s.obstacles.push({lane,x:(lane+.5)*s.laneW-15,y:-30,w:30,h:30,vy:s.obstacleSpeed});
    }
    for(const o of s.obstacles) o.y+=o.vy;
    s.obstacles=s.obstacles.filter(o=>o.y<s.H+30);
    if (s.obstacles.some(o=>hit(s.player,o))) s.over=true;
  },
  render:drawHighway,
};
