// One real engine parameter per study. Scores and win conditions are fixed.
export const openingProfiles={
  shooter:{param:'fireRate',group:'player',key:'fireRate',min:2,max:60,integer:true,label:'射击间隔（帧）',event:'首次击破'},
  adventure:{param:'speed',group:'player',key:'speed',min:1,max:10,label:'移速',event:'首颗水晶'},
  platformer:{param:'speed',group:'player',key:'speed',min:1,max:12,label:'移速',event:'首颗宝石'},
  racing:{param:'obstacleSpeed',group:'obstacle',key:'speed',min:1,max:10,label:'障碍速度',event:'首次避障'},
  breakout:{param:'ballSpeed',group:'ball',key:'speed',min:1,max:9,label:'球速',event:'首块砖'},
  snake:{param:'snakeSpeed',group:'snake',key:'speed',min:2,max:20,label:'每秒步数',event:'首次进食'},
};

export const extraTuning=Object.fromEntries(Object.values(openingProfiles)
  .filter(p=>p.param!=='speed')
  .map(p=>[p.param,{type:p.integer?'integer':'number',minimum:p.min,maximum:p.max}]));

export function openingConfig(config,profile,value) {
  const {group,key}=profile;
  return {...config,[group]:{...config[group],[key]:value}};
}
