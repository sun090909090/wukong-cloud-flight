import * as T from 'three';
import {clinchMotion,clinchBody} from './combat/cmu-clinch.js?v=body';
import {makeClinchBody} from './gate-clinch-body.js';
import {duelArena} from './gate-arena.js';

const {smoothstep:ease,lerp,clamp}=T.MathUtils;
export const clinchDuration=2.38;
const meet=.24,release=1.91;
// Accelerate into each reversal and settle into the loaded pose. Both
// skeletons, the support feet and the root solver sample this same clock.
const beats=[0,meet,.69,1.25,1.72,release,clinchDuration];
export function clinchPoseTime(t){
  for(let i=1;i<beats.length;i++){
    const start=beats[i-1],end=beats[i];
    if(t<=end){
      const u=clamp((t-start)/(end-start),0,1);
      return lerp(start,end,lerp(u,u*u*(3-2*u),.49));
    }
  }
  return clinchDuration;
}
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

// Both clips are sampled on the same clock. Resolve the last degree of
// freedom (distance between actors) after hand IK, never by detaching a prop.
export function createClinch(hero,walk,g,fighter){
  const origin=hero.position.clone(),bossStart=g.anchor.position.clone();
  const axis=origin.clone().sub(bossStart).setY(0).normalize();
  const tangent=new T.Vector3(axis.z,0,-axis.x);
  const heading=Math.atan2(axis.x,axis.z),heroYaw=walk.yaw,bossYaw=g.anchor.rotation.y;
  const startGap=axis.dot(origin.clone().sub(bossStart));
  const side=axis.z*3.15-axis.x*6.7<0?-1:1;
  const grip=new T.Vector3(),blade=new T.Vector3(),normal=new T.Vector3();
  const staff=new T.Vector3(),offset=new T.Vector3(),next=new T.Vector3(),margin=new T.Vector3();
  // Fit the paired pull to the locked interval, keeping the two actors
  // on one sample clock. Attenuate yaw to preserve the authored hand grips.
  const capture=new T.Vector4();
  const times=clinchMotion.map((_,i)=>meet+(release-meet)*i/(clinchMotion.length-1));
  const samples=new T.LinearInterpolant(times,clinchMotion.flat(),4);
  const bodies=new T.LinearInterpolant(times,clinchBody.flat(),12);
  const player=makeClinchBody(fighter.rig.model,0);
  const opponent=makeClinchBody(g.body,1);
  let gap=startGap;
  return {
    restore(){
      fighter.restoreFeet();
      g.steps.restore();
      player.restore();
      opponent.restore();
    },
    pose(t,tip,heel){
      const weight=ease(t,.12,.41)*(1-ease(t,1.81,2.18));
      const frame=bodies.evaluate(t);
      // Let the hips give first, then unwind the chest on the reversal.
      const load=ease(t,.28,.66)-ease(t,.76,1.09);
      const recoil=ease(t,.34,.73)-ease(t,.78,1.16);
      player.apply(frame,weight,heading,load,recoil);
      opponent.apply(frame,weight,heading);
      fighter.rig.tip.getWorldPosition(tip);
      fighter.rig.heel.getWorldPosition(heel);
    },
    orient(t){
      const weight=ease(t,0,.19);
      capture.fromArray(samples.evaluate(t));
      hero.rotation.y=walk.yaw=angle(heroYaw,heading,weight)+.52*capture.z;
      g.anchor.rotation.y=angle(bossYaw,heading,weight)+.22*capture.w;
    },
    place(t,tip,heel,displace){
      const join=ease(t,0,meet),split=ease(t,release,clinchDuration);
      const p=g.anchor.position;
      if(t<=release){
        g.weapon.getWorldPosition(grip);g.tip.getWorldPosition(blade);
        staff.subVectors(tip,heel);blade.sub(grip);
        normal.crossVectors(staff,blade).normalize();
        if(normal.dot(axis)<0)normal.negate();
        // Project onto the common normal. The two centre lines must
        // remain one combined radius apart throughout both reversals.
        const divisor=normal.dot(axis);
        if(divisor>.35){
          const delta=(.064-offset.subVectors(heel,grip).dot(normal))/divisor;
          const measured=offset.subVectors(hero.position,p).dot(axis);
          gap=lerp(startGap,clamp(measured+delta,.88,2.45),join);
        }
      }
      const push=.22*ease(t,.24,.69)-.40*ease(t,.76,1.25)+.27*ease(t,1.3,1.72)
        -.09*ease(t,1.74,1.93)+capture.y;
      const span=lerp(gap,2.63,split);
      next.copy(origin).addScaledVector(axis,(span-startGap)*.44+push);
      // Carry the shared contact sideways over the planted leg. A common
      // translation leaves the solved separation along the normal intact.
      next.addScaledVector(tangent,capture.x);
      // Translate both actors equally at the arena edge to keep contact.
      margin.copy(next).addScaledVector(axis,-span);
      next.x+=duelArena.x(margin.x)-margin.x;
      next.z+=duelArena.z(margin.z)-margin.z;
      margin.copy(hero.position);
      offset.subVectors(next,hero.position);
      displace(hero,walk,offset.x,offset.z);
      offset.subVectors(hero.position,margin);
      tip.add(offset);heel.add(offset);
      p.x=hero.position.x-axis.x*span;p.z=hero.position.z-axis.z*span;
    },
    frame(position,t,aspect){
      const weight=ease(t,0,.54)*(1-ease(t,1.87,clinchDuration));
      const radius=4.36*Math.max(1,1.04/aspect);
      const yaw=heading+side*(.73+.26*ease(t,.4,1.88));
      next.lerpVectors(hero.position,g.anchor.position,.5);
      next.x+=Math.sin(yaw)*radius;next.z+=Math.cos(yaw)*radius;
      next.y=hero.position.y+2.46+.12*ease(t,.72,1.45);
      position.lerp(next,weight);
    }
  };
}
