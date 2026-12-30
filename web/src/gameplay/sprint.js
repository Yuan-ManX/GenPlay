// A row describes one encounter from left to right. The same geometry
// drives collision, rendering, the recording worker and the course editor.
export const sprintSkies={sunset:'晚霞',midnight:'午夜',lagoon:'碧海'};
export const sprintLength=18;
export function validSprint(course) {
  return !!course && Object.hasOwn(sprintSkies,course.sky) &&
    Number.isInteger(course.beat) && course.beat>=32 && course.beat<=64 &&
    Array.isArray(course.rows) && course.rows.length===sprintLength &&
    Array.from(course.rows).every(row=>typeof row==='string' && /^[#*.]{3}$/.test(row)
      && row.length===3 && row.includes('#') && row.split('*').length===2);
}

export function sprintTiming(beat,speed) {
  const occupied=Math.ceil(80/speed);
  const interval=Math.max(occupied+12,Math.round(beat*Math.sqrt(3.2/speed)));
  const approach=Math.ceil(342/speed);
  const first=approach+12;
  return {first,occupied,interval,approach,finish:first+(sprintLength-1)*interval+occupied};
}

export function sprintConfig(config,course) {
  return {...config,sprint:course,player:{...config.player,lanes:3},
    winCondition:{type:'finish',gates:sprintLength}};
}

export function generateSprint(seed=42,sky='sunset',beat=45) {
  let n=seed>>>0;
  const random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  let lane=1;
  const rows=[];
  for (let i=0;i<sprintLength;i++) {
    if (i%4!==2 || random()<.45) lane=lane===1 ? (random()<.5 ? 0 : 2) : 1;
    const block=(lane+1+Math.floor(random()*2))%3;
    const narrow=i>=6 && (i%4===3 || (i>=12 && random()<.4));
    rows.push([0,1,2].map(k=>k===lane?'*':narrow || k===block?'#':'.').join(''));
  }
  return {sky,beat,rows};
}

export function advanceSprint(s) {
  const {first,occupied,interval,approach,finish}=s.timing;
  const index=(s.frame-first+approach)/interval;
  if (Number.isInteger(index) && index>=0 && index<sprintLength) {
    const row=s.course.rows[index];
    for (let lane=0;lane<3;lane++) {
      if (row[lane]==='.') continue;
      const object={lane,index,at:first+index*interval,x:(lane+.5)*s.laneW-15,y:-30,w:30,h:30};
      if (row[lane]==='*') s.cells.push(object);
      else s.obstacles.push(object);
    }
  }
  const project=o=>(o.y=310+(s.frame-o.at)*s.obstacleSpeed)<s.H+30;
  s.obstacles=s.obstacles.filter(project);
  s.cells=s.cells.filter(project);
  for (const o of s.obstacles) {
    if (s.frame<o.at || s.frame>=o.at+occupied || o.lane!==s.lane || o.index===s.protectedRow) continue;
    if (s.charge<3) {
      s.over=true;s.crash=o.index;s.combo=0;
      return;
    }
    s.protectedRow=o.index;
    s.charge=0;s.saves++;s.flash=24;s.combo=0;
  }
  for (const cell of s.cells) {
    if (s.frame!==cell.at) continue;
    s.passed++;
    if (s.lane===cell.lane) {
      cell.taken=true;s.combo++;s.collected++;
      s.charge=Math.min(3,s.charge+1);
      s.score+=10*Math.min(5,s.combo);s.pulse=18;
    } else s.combo=0;
  }
  if (s.frame>=finish) {
    s.score+=100; s.over=s.won=s.solved=true;
  }
}
