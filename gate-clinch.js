import * as T from 'three';
import {duelArena} from './gate-arena.js';

const {smoothstep:ease,lerp,clamp}=T.MathUtils;
export const clinchDuration=2.38;
const meet=.24,release=1.91;
const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;

// Both clips are sampled on the same clock. Resolve the last degree of
// freedom (distance between actors) after hand IK, never by detaching a prop.
export function createClinch(hero,walk,g){
  const origin=hero.position.clone(),bossStart=g.anchor.position.clone();
  const axis=origin.clone().sub(bossStart).setY(0).normalize();
  const heading=Math.atan2(axis.x,axis.z),heroYaw=walk.yaw,bossYaw=g.anchor.rotation.y;
  const startGap=axis.dot(origin.clone().sub(bossStart));
  const side=axis.z*3.15-axis.x*6.7<0?-1:1;
  const grip=new T.Vector3(),blade=new T.Vector3(),normal=new T.Vector3();
  const staff=new T.Vector3(),offset=new T.Vector3(),next=new T.Vector3(),margin=new T.Vector3();
  let gap=startGap;
  return {
    orient(t){
      const weight=ease(t,0,.19);
      hero.rotation.y=walk.yaw=angle(heroYaw,heading,weight);
      g.anchor.rotation.y=angle(bossYaw,heading,weight);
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
      const strain=.009*Math.sin(43*t)*join*(1-split);
      const push=.31*ease(t,.24,.69)-.56*ease(t,.76,1.25)+.38*ease(t,1.3,1.72)
        -.17*ease(t,1.74,1.93)+strain;
      const span=lerp(gap,2.63,split);
      next.copy(origin).addScaledVector(axis,(span-startGap)*.44+push);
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
