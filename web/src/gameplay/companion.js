// Shared by the motion editor, game runtime, rehearsal worker and offline player.
// One simulation step is one frame. Key times are percentages, independent of tempo.
export const companionGenres = ['adventure','shooter','platformer','racing','breakout','snake','weave'];
export const companionPalettes = {
  ember:['#fff0a6','#ff8c32','#db411c'],
  frost:['#c6fcff','#51c6ff','#3260d7'],
  mint:['#e0ffb1','#53eabc','#12948a'],
  bloom:['#ffe2ee','#ff88ba','#c43368'],
};
export const companionStates = {idle:'待机',action:'行动',score:'得分',hurt:'受击'};
export const companionChannels = {
  lift:['升降',-36,36], tilt:['倾角',-50,50], wings:['展翼',0,100], glow:['光晕',0,100],
};
export const companionEases = {smooth:'缓入缓出',linear:'线性',out:'缓出'};

export function makeCompanion(palette='ember', energy='normal') {
  const pace = energy==='gentle' ? 1.25 : energy==='snappy' ? .7 : 1;
  const clip = (duration,ease,rows) => ({
    duration:Math.round(duration*pace),ease,
    keys:rows.map(([at,lift,tilt,wings,glow])=>({
      at,lift:Math.round(lift/pace),tilt:Math.round(tilt/pace),wings,glow,
    })),
  });
  const rest = [0,0,0,35,32], end = [100,...rest.slice(1)];
  return {palette,clips:{
    idle:clip(96,'smooth',[rest,[26,7,-4,83,55],[52,0,0,35,32],[77,7,4,83,55],end]),
    action:clip(30,'out',[rest,[18,-6,-21,10,62],[48,9,32,100,96],[75,5,-9,66,50],end]),
    score:clip(48,'smooth',[rest,[12,-8,-5,8,52],[40,24,16,100,100],[68,6,-14,56,90],[85,10,6,85,60],end]),
    hurt:clip(36,'out',[rest,[15,-14,-30,0,100],[35,-5,24,23,24],[61,-9,-10,16,12],end]),
  }};
}

export function validCompanionClip(clip) {
  const keys=clip?.keys;
  return Number.isInteger(clip?.duration) && clip.duration>=12 && clip.duration<=150 &&
    typeof clip.ease==='string' && Object.hasOwn(companionEases,clip.ease) && Array.isArray(keys) && keys.length>=2 && keys.length<=8 &&
    keys[0]?.at===0 && keys.at(-1)?.at===100 && Array.from(keys).every((key,i)=>
      Number.isInteger(key?.at) && (!i || key.at>keys[i-1].at) &&
      Object.entries(companionChannels).every(([prop,[,min,max]])=>
        Number.isInteger(key[prop]) && key[prop]>=min && key[prop]<=max));
}

export function isCompanion(spec) {
  return typeof spec?.palette==='string' && Object.hasOwn(companionPalettes,spec.palette) &&
    Object.keys(companionStates).every(k=>validCompanionClip(spec.clips?.[k]));
}

function mixCompanion(a,b,t) {
  const pose={};
  for (const k in companionChannels) pose[k]=a[k]+(b[k]-a[k])*t;
  return pose;
}

export function samplePose(clip,at) {
  const {keys,ease}=clip;
  let i=1;
  while (i<keys.length-1 && at>keys[i].at) i++;
  const a=keys[i-1], b=keys[i];
  const t=Math.max(0,Math.min(1,(at-a.at)/(b.at-a.at)));
  return mixCompanion(a,b,ease==='smooth' ? t*t*(3-2*t) : ease==='out' ? 1-(1-t)**3 : t);
}

// A little lantern fox. Each wing rotates around its shoulder and each ear
// folds independently of the face. No image/frame downloads or random draws.
export function drawCompanion(c,x,y,scale,spec,pose,mode) {
  const [light,base,deep]=companionPalettes[spec.palette];
  const ink='#191728', pearl='#fff6da', power=pose.glow/100;
  c.save();
  c.translate(x,y-scale*pose.lift);
  c.scale(scale,scale);
  const aura=c.createRadialGradient(0,0,6,0,0,70);
  aura.addColorStop(0,base+'ab'); aura.addColorStop(1,base+'00');
  c.save(); c.globalAlpha*=power;
  c.fillStyle=aura; c.fillRect(-72,-72,144,144);
  c.restore();
  c.rotate(pose.tilt*Math.PI/180);
  c.lineJoin='round'; c.lineCap='round';
  const shape=(color,points,edge=0)=>{
    c.beginPath();
    for (let i=0;i<points.length;i+=2) {
      if (i===0) c.moveTo(points[i],points[i+1]); else c.lineTo(points[i],points[i+1]);
    }
    c.closePath(); c.fillStyle=color; c.fill();
    if (edge) { c.strokeStyle=ink; c.lineWidth=edge; c.stroke(); }
  };
  const pair=fn=>{
    for (const side of [-1,1]) { c.save(); c.scale(side,1); fn(); c.restore(); }
  };
  const star=(x,y,r,col)=>{
    shape(col,[x,y-r,x+r*.25,y-r*.25,x+r*.82,y,x+r*.25,y+r*.25,x,y+r,x-r*.25,y+r*.25,x-r*.82,y,x-r*.25,y-r*.25]);
  };
  pair(()=>{
    c.save(); c.translate(19,9); c.rotate(.54-pose.wings*.014);
    shape(deep,[0,0,29,-8,17,14,4,18],2.5);
    shape(base,[2,-1,40,-13,27,7,4,13],2.5);
    shape(light,[5,-1,38,-11,27,-3,12,2]);
    shape(pearl,[3,0,21,-3,11,6,6,6]);
    c.restore();
    c.rotate((50-pose.wings)*.0018);
    shape(base,[4,-14,25,-34,28,-5,15,1],3);
    shape(ink,[12,-14,23,-26,23,-9]);
    shape(light,[20,-13,22,-19,23,-9]);
  });
  shape(deep,[-17,14,-12,27,0,34,13,27,17,14],3);
  shape(base,[-16,13,-10,23,0,27,10,23,16,13]);
  star(0,28,4+power*3,light);
  const shell=c.createLinearGradient(0,-21,0,19);
  shell.addColorStop(0,light); shell.addColorStop(.36,base); shell.addColorStop(1,deep);
  shape(shell,[-29,5,-24,-11,-10,-19,10,-19,24,-11,29,5,20,18,0,23,-20,18],3);
  pair(()=>{
    shape(pearl,[30,0,23,4,33,6,21,17,0,21,0,10,18,0]);
    shape(light,[28,6,17,15,24,12,19,17,0,21,9,16]);
  });
  shape(ink,[-22,2,-17,-6,-8,-8,0,-4,8,-8,17,-6,22,2,18,11,0,16,-18,11]);
  star(0,-11,4+power*2,pearl);
  pair(()=>{
    c.strokeStyle=mode==='hurt' ? '#ff876b' : light;
    c.lineWidth=3.6;
    c.beginPath();
    if (mode==='score') { c.moveTo(7,5); c.lineTo(11,0); c.lineTo(15,5); }
    else if (mode==='hurt') { c.moveTo(13,0); c.lineTo(8,4); c.lineTo(14,6); }
    else { c.moveTo(11,1); c.lineTo(mode==='action'?14:11,6); }
    c.stroke();
  });
  shape(pearl,[-3,9,3,9,0,12]);
  if (power>.45) {
    star(-43,-17-power*12,7*(power-.4),light);
    star(39,-23-power*12,10*(power-.4),pearl);
    star(48,-19-power*7,5*(power-.4),base);
  }
  c.restore();
}

function companionAnchor(s) {
  if (s.body) {
    const cell=Math.min(s.W/s.cols,s.H/s.rows);
    return [(s.W-s.cols*cell)/2+(s.body[0].x+.5)*cell,(s.H-s.rows*cell)/2+(s.body[0].y+.5)*cell];
  }
  if (s.lanes) return [(s.lane+.5)*s.laneW,s.player.y];
  if (s.paddle) return [s.paddle.x+s.paddle.w/2,s.paddle.y];
  const p=s.player;
  return [p.x+(p.w||0)/2-(s.camX||0),p.y];
}

function companionAction(genre,s) {
  switch (genre) {
    case 'shooter': return s.pulse||0;
    case 'racing': return s.lane;
    case 'snake': return s.dir.x+2*s.dir.y;
    case 'platformer': return -(s.player.jumps||0);
    case 'breakout': return s.ball.launched && s.ball.vy<0 ? 1 : 0;
    default: return s.dash||0;
  }
}

function advanceCompanion(genre,s,actor) {
  const [x,y]=companionAnchor(s);
  const action=companionAction(genre,s);
  const moved=genre==='snake' || genre==='racing' ? action!==actor.action
    : action>actor.action && (genre!=='platformer' || s.player.vy<0);
  const event=s.player?.hp<actor.hp || (s.over && !s.won) ? 'hurt'
    : s.score>actor.score ? 'score' : moved ? 'action' : null;
  actor.ticks++;
  actor.hp=s.player?.hp; actor.score=s.score; actor.action=action;
  const follow=actor.reduced ? 1 : .22;
  actor.x+=(x-actor.x)*follow; actor.y+=(y-actor.y)*follow;
  const {clips}=actor.spec;
  actor.frame++;
  const finished=actor.frame>=clips[actor.mode].duration;
  const priority={idle:0,action:1,score:2,hurt:3};
  const next=event && (finished || priority[event]>priority[actor.mode]) ? event : finished ? 'idle' : null;
  if (next) {
    actor.from=actor.pose;
    actor.frame=0; actor.mode=next;
    actor.counts[next]++;
    actor.first[next]??=actor.ticks;
  }
  const clip=clips[actor.mode];
  // A terminal frame can stay on screen until restart. Show the reaction
  // immediately instead of freezing at the first blend from the previous pose.
  if (s.over || s.won) {
    actor.pose=samplePose(clip,clip.keys[1].at);
    return;
  }
  const pose=samplePose(clip,actor.frame*100/clip.duration);
  actor.pose=actor.frame<3 ? mixCompanion(actor.from,pose,(actor.frame+1)/4) : pose;
}

export function withCompanion(genre,core) {
  return {...core,
    init(field,config,...rest) {
      if (!isCompanion(config?.companion)) return core.init.call(this,field,config,...rest);
      const {companion:spec,...gameplay}=config;
      const s=core.init.call(this,field,gameplay,...rest);
      const [x,y]=companionAnchor(s), pose=samplePose(spec.clips.idle,0);
      s.companion={spec,x,y,pose,from:pose,mode:'idle',frame:0,ticks:0,action:companionAction(genre,s),
        score:s.score,hp:s.player?.hp,reduced:!!config.presentation?.reducedMotion,
        counts:{idle:1,action:0,hurt:0,score:0},first:{idle:0}};
      return s;
    },
    update(s,...args) {
      const actor=s.companion;
      const active=actor && !s.over && !s.won;
      const result=core.update.call(this,s,...args);
      if (active) advanceCompanion(genre,s,actor);
      return result;
    },
    render(s,c,...args) {
      core.render.call(this,s,c,...args);
      const a=s.companion;
      if (!a) return;
      const pose=a.reduced ? samplePose(a.spec.clips.idle,0) : a.pose;
      const pos=core.project?.(s,a.x,a.y+12,43);
      if (pos) return drawCompanion(c,pos[0]-24,pos[1]-6,.25,a.spec,pose,a.mode);
      const x=a.x<48 ? a.x+30 : a.x-30;
      const y=a.y<84 ? a.y+38 : a.y-19;
      drawCompanion(c,x,Math.min(s.H-22,y),.29,a.spec,pose,a.mode);
    },
  };
}
