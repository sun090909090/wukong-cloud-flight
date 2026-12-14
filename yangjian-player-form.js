import * as T from 'three';
import {bodyTurn} from './yangjian-moves.js?v=footwork2';
import {makeYangjianSteps} from './yangjian-locomotion.js?v=footwork2';
import {makeRiptideThrow} from './yangjian-throw.js';
import {judgmentCrosses} from './yangjian-judgment.js';
import {capsuleContact} from './combat/contact.js';

export const yangjianFormSkills={light:'whirl',ultimate:'riptide',starfall:'storm',sage:'judgment'};
export const yangjianFormHits=3;
const ease=T.MathUtils.smoothstep;
const cooldowns={storm:11,judgment:7,riptide:2.5};
const damage={whirl:2,riptide:2,storm:2,judgment:6};

export function makeYangjianForm(rig,effects,moves,stormImpact){
  const {actor:anchor,model:body,weapon,tip,motion}=rig;
  const steps=makeYangjianSteps(body);
  const cast={anchor,body,tip,weapon,head:body.getObjectByName('mixamorigHead'),
    hand:body.getObjectByName('mixamorigLeftHand'),impact:new T.Vector3()};
  const prop=makeRiptideThrow({anchor,weapon,tip,get aimX(){return cast.aimX},get aimZ(){return cast.aimZ}});
  const fromBlade=new T.Vector3(),fromGrip=new T.Vector3(),blade=new T.Vector3(),grip=new T.Vector3();
  const scanTip=new T.Vector3(),scanGrip=new T.Vector3(),lower=new T.Vector3(),upper=new T.Vector3(),point=new T.Vector3();
  const retired=new Set(),readyAt={};
  let hits=0,age=0,skill=null,hasPrevious=false;

  function place(hero,yaw){
    anchor.position.copy(hero.position);
    anchor.rotation.y=yaw;
  }
  function finishMove(){
    skill=null;
    prop.reset();
    steps.reset();
    body.rotation.set(0,0,0);
    effects.conceal();
    effects.cut();
  }
  function leave(){
    finishMove();
    effects.reset();
    anchor.visible=false;
  }
  function enter(hero,yaw){
    age=hits=0;hasPrevious=false;
    for(const id of Object.keys(readyAt))delete readyAt[id];
    place(hero,yaw);
    motion.reset();
    anchor.visible=true;
  }
  function start(id,hero,target,yaw){
    if(skill||age<(readyAt[id]??0))return false;
    if(id==='storm'&&effects.field.active)return false;
    const dx=target.x-hero.position.x,dz=target.z-hero.position.z;
    const heading=Math.hypot(dx,dz)>.01?Math.atan2(dx,dz):yaw;
    place(hero,heading);
    cast.aimX=Math.sin(heading);cast.aimZ=Math.cos(heading);
    cast.lunge=0;cast.impact.copy(target);
    skill=id;retired.clear();effects.cut();
    motion.play(id,true);
    readyAt[id]=age+moves[id].duration+(cooldowns[id]??0);
    if(id==='storm')effects.field.cast();
    return true;
  }
  function step(dt,hero,walk,target,camera,displace,hit,bound,evasion){
    if(!anchor.visible)return;
    age+=dt;
    effects.step(dt);
    if(!skill){
      const distance=hasPrevious?Math.hypot(anchor.position.x-hero.position.x,anchor.position.z-hero.position.z):0;
      const sidestep=evasion==='SlipLeft'?'slipL':evasion==='SlipRight'?'slipR':null;
      const gait=evasion==='Retreat'?'retreat':evasion==='Roll'?'run':walk.running?'run':'walk';
      motion.play(sidestep??(distance<.13*dt?'idle':gait));
      place(hero,bound?anchor.rotation.y:walk.yaw+Math.PI);
      motion.step(dt,bound?0:distance);
    }else if(!bound){
      const id=skill,attack=moves[id],before=cast.lunge;
      const t=cast.lunge=Math.min(attack.duration,before+dt);
      const contactWindow=(attack.beats??[attack.active]).find(([start,end])=>t>=start&&before<end);
      const melee=contactWindow&&(id==='whirl'||id==='riptide');
      if(melee){
        tip.getWorldPosition(fromBlade);
        prop.grip.getWorldPosition(fromGrip);
      }
      let advance=attack.distance*(ease(t,...attack.drive)-ease(before,...attack.drive));
      if(attack.steps){
        advance=0;
        for(const [start,end,distance] of attack.steps)advance+=distance*(ease(t,start,end)-ease(before,start,end));
      }
      if(attack.retreat){
        const [start,end,distance]=attack.retreat;
        advance-=distance*(ease(t,start,end)-ease(before,start,end));
      }
      const gap=Math.hypot(target.x-hero.position.x,target.z-hero.position.z);
      const forward=advance>0?Math.min(advance,Math.max(0,gap-1.18)):advance;
      displace(hero,walk,cast.aimX*forward,cast.aimZ*forward);
      place(hero,Math.atan2(cast.aimX,cast.aimZ));
      body.rotation.y=bodyTurn(attack,t);
      steps.restore();motion.step(dt);steps.step(id,t);
      if(id==='riptide')prop.step(attack,t);
      effects.cast(id,cast,camera,attack);
      const elevation=target.y+(target.lift??0);
      if(melee){
        tip.getWorldPosition(blade);
        prop.grip.getWorldPosition(grip);
        const [start,end]=contactWindow;
        const from=T.MathUtils.clamp((start-before)/dt,0,1),to=T.MathUtils.clamp((end-before)/dt,0,1);
        if(before<start)effects.cut();
        effects.trace(blade,grip,fromBlade,fromGrip,from,to,attack.width);
        if(!retired.has(start)){
          lower.set(target.x,elevation+.44,target.z);
          upper.set(target.x,elevation+2.48,target.z);
          const samples=Math.max(1,Math.ceil(blade.distanceTo(fromBlade)*(to-from)/.14));
          for(let i=0;i<=samples;i++){
            const mix=T.MathUtils.lerp(from,to,i/samples);
            scanTip.lerpVectors(fromBlade,blade,mix);
            scanGrip.lerpVectors(fromGrip,grip,mix).lerp(scanTip,.23);
            if(capsuleContact(scanGrip,scanTip,lower,upper,point)>.68**2)continue;
            retired.add(start);
            effects.flash(point,9);
            hit(point,damage[id],8,id);
            break;
          }
        }
      }else if(id==='judgment'&&contactWindow&&!retired.has(id)){
        // The cast fixes its direction when it starts. Check the beam from
        // the start of this slice before the animation crosses the next tip.
        if(judgmentCrosses(cast,attack,before,target)){
          retired.add(id);
          point.set(target.x,elevation+.95,target.z);
          hit(point,damage[id],24,id);
        }
      }
      if(t>=attack.duration)finishMove();
    }else{
      anchor.position.copy(hero.position);
    }
    hasPrevious=true;
    if(effects.field.active){
      effects.field.step(dt,target,target.y,(at,radius,index)=>{
        stormImpact(at,index,target);
        if((target.lift??0)<.96&&Math.hypot(target.x-at.x,target.z-at.z)<radius)hit(at,damage.storm,8,'storm');
      });
    }
  }
  return {enter,leave,finishMove,start,step,anchor,effects,
    takeHit(){hits=Math.min(yangjianFormHits,hits+1);return hits},
    get head(){return cast.head},
    get active(){return anchor.visible},
    get hits(){return hits},
    get skill(){return skill},
    cooldown(id){return Math.max(0,Math.ceil((readyAt[id]??0)-age))},
    draw(camera){effects.field.draw(camera)}};
}
