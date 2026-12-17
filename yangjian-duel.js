// Decisions are made at footfalls and recovery boundaries. Sampling the hero's
// *visible* motion on a delay keeps the boss from reacting to input events.
import {duelArena} from './gate-arena.js';

export const sealDuration=1.45;
export const duel={life:144,guard:115,breakTime:2.4,breakBonus:1.5};
const spells=new Set(['nova','storm','tiger','tempest','bow','seal','hound','swords','vault','axe','twinstorm','judgment']);
const spellCooldowns={nova:21,seal:19,judgment:22,twinstorm:24,storm:14};
const movingSpells=new Set(['tiger','vault','tempest','axe','twinstorm']);
const threats=new Set(['Attack1','HeavyAttack','SweepingStrike','RushCombo','Counter']);
const styles={
  moonrise:'ground',skyfall:'flip',whirl:'ground',cleave:'ground',riptide:'flow',surge:'flip',breaker:'leap',slam:'leap',vault:'leap',
  axe:'leap',tempest:'leap',storm:'leap',slip:'side',glide:'side',shadow:'side',
  cross:'low',rebound:'airStep',dash:'rush',tiger:'rush',palm:'hand',riposte:'hand'
};
export const styleOf=id=>styles[id]??id;
export const pairedSteps=new Set(['cross','glide','shadow','rebound','slip']);
export const approachRange={slip:3.3,feint:3.96,glide:3.2,shadow:3.65,cross:5.8,rebound:7.2};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const missingHealth=g=>1-clamp(g.hp/g.max,0,1);
export const isSpell=id=>spells.has(id);
export const aimStrength=g=>missingHealth(g);

// Use recent movement only. A directional dodge or a sudden stop after
// the target is locked can still carry the player clear of the attack.
export function predictTarget(out,g,position,lead,maxOffset){
  out.copy(position);
  const o=g.seen,strength=aimStrength(g);
  if(!o||!strength||o.evading||o.move==='Stagger'||o.move==='Knockdown')return out;
  const speed=Math.hypot(o.vx,o.vz);
  if(speed<.40)return out;
  const distance=Math.min(maxOffset,speed*lead)*strength;
  out.x+=o.vx/speed*distance;
  out.z+=o.vz/speed*distance;
  duelArena.confine(out);
  return out;
}

export function turnToward(g,yaw,dt,speed=5){
  const delta=yaw-g.anchor.rotation.y;
  const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
  g.anchor.rotation.y+=clamp(angle*(1-Math.exp(-16*dt)),-speed*dt,speed*dt);
  return Math.abs(angle);
}

export function battleState(attempt=0){
  return {guard:duel.guard,broken:0,unhurt:0,breakPending:false,enraged:false,
    clock:0,observations:[],seen:null,answered:-1,defendIn:0,recent:[],
    recentSpells:[],spellCasts:{},spellStreak:0,meleeSince:0,choice:null,footwork:null,follow:null,dodge:0,side:1,
    stall:0,branch:0,delayBeat:0,exposed:false,repel:0,
    attempt,rounds:0,styles:[],blocks:0,lastBlock:0,
    pressure:0,lastContact:-10,evades:0,composed:false,
    lastOpener:null,lastOpenerAt:-Infinity,openerStreak:0};
}

export function observe(g,dt,hero,move,time,evading){
  g.clock+=dt;g.unhurt+=dt;g.defendIn=Math.max(0,g.defendIn-dt);
  const recoveryDelay=g.enraged?2.5:3.5;
  if(g.unhurt>recoveryDelay&&!g.broken&&!g.breakPending){
    g.guard=Math.min(duel.guard,g.guard+(g.enraged?12:8)*dt);
  }
  const q=g.observations;
  if(!q.length||g.clock-q.at(-1).at>=.025){
    q.push({at:g.clock,x:hero.x,z:hero.z,move,time,evading,started:g.clock-time});
  }
  const reactionDelay=Math.max(.07,.20-.12*missingHealth(g)-(g.enraged?.025:0));
  while(q.length&&q[0].at<=g.clock-reactionDelay){
    const sample=q.shift(),prior=g.seen;
    if(sample.evading&&!prior?.evading)g.evades++;
    sample.vx=prior?(sample.x-prior.x)/(sample.at-prior.at):0;
    sample.vz=prior?(sample.z-prior.z)/(sample.at-prior.at):0;
    g.seen=sample;
    if(threats.has(sample.move)&&sample.started>g.lastOpenerAt+.04){
      g.openerStreak=sample.move===g.lastOpener&&sample.started-g.lastOpenerAt<8?g.openerStreak+1:1;
      g.lastOpener=sample.move;
      g.lastOpenerAt=sample.started;
    }
  }
}

// Choose a flank that is actually traversable, including at arena corners.
export function openSide(g,dx,dz,span){
  const p=g.anchor.position;
  for(const s of [g.side,-g.side]){
    if(duelArena.contains(p.x+dz*s*span,p.z-dx*s*span))return s;
  }
  return 0;
}

export function dodgeRate(g){
  return 1+.36*missingHealth(g);
}

export function dodgeDistance(g,kind,x,z){
  const slip=kind==='slip';
  const distance=(slip?1.92:1.48)+(slip?1.18:.92)*missingHealth(g);
  const p=g.anchor.position;
  const limitX=x===0?Infinity:((x>0?duelArena.halfWidth:-duelArena.halfWidth)-p.x)/x;
  const limitZ=z===0?Infinity:((z>0?duelArena.maxZ:duelArena.minZ)-p.z)/z;
  return clamp(Math.min(limitX,limitZ),0,distance);
}

export function dodgeSide(g,dx,dz){
  const preferred=dodgeDistance(g,'slip',dz*g.side,-dx*g.side);
  const other=dodgeDistance(g,'slip',-dz*g.side,dx*g.side);
  if(Math.max(preferred,other)<1.92-.00001)return 0;
  return other>preferred+.05?-g.side:g.side;
}

export function answer(g,d,dx,dz,casting=false){
  const o=g.seen,wound=missingHealth(g);
  if(!o||g.defendIn||d>3.65+.65*wound||o.started<=g.answered+.04)return;
  const pressed=g.recent[0]==='riptide'&&o.move==='Attack1'&&g.pressure>=2&&g.clock-g.lastContact<.85;
  const repeated=g.openerStreak>=3&&o.move===g.lastOpener;
  if(!pressed&&o.time>.42+.16*wound)return;
  const falling=o.move==='StarFall'&&wound>=.32;
  if(casting&&o.move==='Attack1'&&g.pressure<2)return;
  if(!threats.has(o.move)&&!falling)return;
  if(dx*Math.sin(g.anchor.rotation.y)+dz*Math.cos(g.anchor.rotation.y)<.64-.22*wound)return;
  const sweep=o.move==='SweepingStrike';
  const sidestep=falling||o.move==='HeavyAttack'||(o.move==='Attack1'&&(repeated||g.recent[0]==='parry'||wound>=.25))||
    (o.move==='RushCombo'&&wound>=.44)||(o.move==='Counter'&&wound>=.62)||(sweep&&wound>=.62);
  const repeatedSide=g.styles[0]==='side'&&g.styles[1]==='side';
  const side=sidestep&&(falling||!repeatedSide)?dodgeSide(g,dx,dz):0;
  // A plunge closes the gap as it falls, so escape the landing line first.
  const preferBack=sweep&&(d>1.95||wound>=.62)||(falling&&!side);
  const back=preferBack&&dodgeDistance(g,'back',-dx,-dz)>=1.12;
  if(falling&&!side&&!back)return;
  g.answered=o.started;
  g.defendIn=(g.enraged?3.05:4.4)-2.2*wound-(repeated?.36:0);
  if(back)return 'back';
  if(side){
    g.side=side;
    if(!falling&&g.pressure>=2&&g.clock-g.lastContact<1.65)return 'shadow';
    if(!falling&&o.move==='Attack1'&&!g.enraged)return 'glide';
    return 'slip';
  }
  return 'parry';
}

// Evaluate once at a safe point, outside contact windows. An empty guard
// cannot generate a counter. The third real catch unlocks the original kick.
export function guardExit(g,d){
  if(g.blocks>=3)return g.lunge>=1.84&&g.lunge<1.95&&d>3.35?'compose':null;
  // Press a nearby opening, but keep the guard up against an active string.
  const close=d<=2.65&&!g.seen?.evading;
  const wait=g.blocks===1?(close&&g.seen?.move!=='Attack1'?.37:.50):(close?.53:.64);
  const timeout=g.blocks===0?.90:Math.min(1.84,g.lastBlock+wait);
  if(g.lunge<timeout)return null;
  if(!g.blocks||d>3.35||g.seen?.evading)return 'compose';
  if(g.blocks===1)return d<=2.65?'riposte':'glide';
  return g.enraged||g.pressure>=2?'shadow':'glide';
}

// Let the last visible movement, rather than the next key press, decide
// whether a step leads to a strike. A retreat can leave an opening instead.
export function afterStep(g,kind,d,x,z){
  const o=g.seen,escaping=o&&(o.evading||o.vx*x+o.vz*z>1.1);
  if(escaping&&(kind==='glide'||(d>4.25&&kind!=='rebound')))return null;
  if(d>3.45)return g.recent[1]==='dash'?'whirl':'dash';
  if(kind==='feint')return escaping||g.styles[1]==='leap'?'cleave':'slam';
  if(kind==='cross')return d<2.25?'palm':'cleave';
  if(kind==='rebound')return g.enraged?'surge':'whirl';
  return kind==='shadow'||d>2.65?'cleave':'palm';
}

export function disengaging(g,d){
  const t=g.lunge,o=g.seen;
  if(d<=4.25||!o||!(o.evading||o.vx*g.aimX+o.vz*g.aimZ>1.1))return false;
  return (g.strikingWith==='surge'&&t>=1.55&&t<1.70)||
    (g.strikingWith==='whirl'&&t>=1.43&&t<1.59);
}

export function recoverDistance(g){
  if(g.strikingWith!=='riptide'||g.lunge<1.08||g.lunge>=1.33||!g.seen)return null;
  const target=g.seen,origin=g.anchor.position;
  const across=target.x-origin.x,forward=target.z-origin.z;
  const gap=Math.hypot(across,forward);
  if(gap<5.2||across*target.vx+forward*target.vz<gap*1.2)return null;
  const side=dodgeSide(g,across/gap,forward/gap);
  if(!side)return null;
  return {side,dx:across/gap,dz:forward/gap};
}

export function chooseSpell(g,d,dx,dz,moves,transformed=false){
  const health=g.hp/g.max;
  const limit=health<=.15?3:health<=.70?2:1;
  if(g.spellStreak>=limit||(!g.rounds&&!g.enraged))return;

  const accuracy=aimStrength(g);
  const cooldownScale=1-.65*accuracy;
  const ready=id=>(!transformed||movingSpells.has(id))&&!g.recentSpells.includes(id)&&g.clock-(g.spellCasts[id]?.at??-Infinity)
    >=(spellCooldowns[id]??0)*cooldownScale;
  const early=health>.78&&g.rounds<4&&!transformed;
  if(early){
    if(g.meleeSince>=2&&d<=moves.seal.range&&ready('seal'))return 'seal';
    if(g.rounds>=3&&ready('judgment'))return 'judgment';
    if(d<=5.7&&ready('twinstorm'))return 'twinstorm';
    if(!g.meleeSince)return;
  }

  const o=g.seen,retreat=o&&o.vx*dx+o.vz*dz>1.1;
  const lateral=o&&Math.abs(o.vx*dz-o.vz*dx)>1.35;
  const candidates=[
    ['bow',d>5?8:2],['vault',d<=5?6:3],['swords',lateral?9:4],['hound',retreat?8:2],
  ];
  if(!early)candidates.push(
    ['nova',d>=3?10:6],['storm',6],['tiger',retreat||d>4?8:5],['tempest',lateral?9:4],['axe',d<3?8:3],
    ['seal',d<=moves.seal.range?7:2],['judgment',d>4?9:6],['twinstorm',d<=4?8:4]);

  // Cycle through the available repertoire. Use distance and movement to
  // break ties, and avoid chasing for a short-range spell when one can fire now.
  let best,bestScore=-Infinity;
  for(const [id,fit] of candidates){
    if(!ready(id))continue;
    const uses=g.spellCasts[id]?.released??0;
    const approach=Math.max(0,d-moves[id].range-.7);
    const repeatedStyle=styleOf(id)===g.styles[0]?3:0;
    const punishesRun=retreat&&(id==='bow'||id==='hound'||id==='tiger');
    const punishesStrafe=lateral&&(id==='swords'||id==='storm'||id==='tempest');
    const score=fit-27*uses-12*approach-repeatedStyle+(punishesRun||punishesStrafe?4*accuracy:0);
    if(score>bestScore){best=id;bestScore=score}
  }
  return best;
}

export function chooseExchange(g,d,dx,dz){
  const o=g.seen,retreat=o&&o.vx*dx+o.vz*dz>1.1;
  const lateral=o&&Math.abs(o.vx*dz-o.vz*dx)>1.35;
  const flank=openSide(g,dx,dz,1.92);
  if(!g.rounds&&d>=4.5){
    if(g.attempt%3===1&&flank)return 'cross';
    if(g.attempt%3===2)return 'dash';
    return 'riptide';
  }
  const candidates=[];
  function offer(id,score){
    if(id===g.recent[0])return;
    const age=g.recent.indexOf(id);
    const style=styleOf(id);
    const repeated=g.styles[0]===style;
    if(repeated&&g.styles[1]===style)return;
    const penalty=repeated?8:g.styles[1]===style?2:0;
    candidates.push({id,score:score-penalty-(age===1?6:age===2?3:0)});
  }
  offer('whirl',d<=3?7:4);
  offer('breaker',lateral?9:d<=3?6:4);
  offer('surge',g.enraged?8:3);
  offer('dash',retreat||d>=4?8:2);
  offer('feint',o?.evading||g.evades>=2?10:d<3.8?5:3);
  offer('palm',d<2?9:1);
  if(flank){
    if(d<3.6){
      offer('glide',lateral?8:g.enraged?4:6.5);
      offer('shadow',g.pressure>=2&&g.clock-g.lastContact<1.65?11:g.enraged?7:2);
    }
    if(d>=2.6)offer('cross',d<5.9?7:5);
    if(d>3.6)offer('rebound',g.enraged?(retreat?11:8):retreat?8:4);
  }
  if(d>=2.6&&!g.recent.includes('riptide'))offer('riptide',retreat||d>=3.6?9:6);
  if(d<=3.18)offer('moonrise',lateral?9.5:8);
  if(d>=2.75&&d<=5.25)offer('skyfall',retreat?10:8.8);
  // Break ties differently on a retry without sampling randomness per frame.
  const phase=7.31*g.rounds+2.4*g.attempt;
  for(let i=0;i<candidates.length;i++)candidates[i].score+=1.8*Math.sin(phase+4.51*i);
  return candidates.sort((a,b)=>b.score-a.score)[0]?.id??'whirl';
}
export function commitExchange(g,id){
  g.recent=[id,...g.recent.slice(0,2)];g.rounds++;
  g.styles=[styleOf(id),...g.styles.slice(0,1)];
  if(id==='feint')g.evades=0;
  if(isSpell(id)){
    const cast=g.spellCasts[id]??={attempts:0,released:0};
    cast.at=g.clock;
    cast.attempts++;
    g.recentSpells=[id,...g.recentSpells.slice(0,1)];
    g.spellStreak++;
    g.meleeSince=0;
  }else{
    g.spellStreak=0;
    g.meleeSince++;
  }
  g.choice=null;g.side*=-1;
}

export function recordSpellRelease(g,id){
  const cast=g.spellCasts[id];
  if(cast)cast.released++;
}

export function spellTempo(g,id,duration){
  const cast=g.spellCasts[id];
  // A long cast interrupted before release gets a quicker wind-up next time.
  if(duration>=3&&cast?.attempts>1&&cast.released===0)return 1.26;
  return 1;
}

// Decision beats sit between contact intervals. A committed swing cannot
// rotate toward a late dodge. Only a retreat lengthens the following step.
const reads={
  riptide:[[.96,1.48],[3.36,3.93]],
  twinstorm:[[.57,1.01],[1.68,1.87],[3.08,3.28],[4.12,4.54]],
  whirl:[[.72,.94],[1.42,1.72]],surge:[[.76,1.04],[1.54,1.72],[2.70,3.04]],
  breaker:[[.78,.99]],parry:[[1.49,1.85]]
};
export function readFollowup(g,dt,d){
  const beat=reads[g.strikingWith]?.[g.branch];
  if(!beat||g.lunge<beat[0])return dt;
  if(g.lunge>=beat[1]){g.branch++;g.delayBeat=0;return dt}
  const o=g.seen;
  if(!o)return dt;
  const accuracy=aimStrength(g);
  if(!g.delayBeat){
    g.delayBeat=1;
    if(o.evading&&g.liftHeight<.05)g.stall=.19;
    const runningAway=o.vx*g.aimX+o.vz*g.aimZ>1.2;
    g.extend=d>3.1&&runningAway?.72+.86*accuracy:0;
  }
  const p=g.anchor.position;
  const lead=o.evading?0:.18*accuracy;
  turnToward(g,Math.atan2(o.x+clamp(o.vx*lead,-1,1)-p.x,o.z+clamp(o.vz*lead,-1,1)-p.z),dt,3.65+3.2*accuracy);
  g.aimX=Math.sin(g.anchor.rotation.y);g.aimZ=Math.cos(g.anchor.rotation.y);
  if(g.stall>0){
    const extra=Math.min(dt*.82,g.stall);
    g.stall-=extra;
    return dt-extra;
  }
  return dt;
}

export function openingTime(id,attack){
  const end=attack.radius?attack.mark:attack.bolts?.at(-1).mark??attack.beats?.at(-1)[1]??attack.active[1];
  const punish=id==='judgment'?attack.recovery:isSpell(id)||id==='slam'?1.32:.85;
  return {end,cool:Math.max(.04,punish-(attack.duration-end))};
}
