import {guardArena} from './gate-arena.js';
import * as T from 'three';

// Wukong faces -Z in the arrival shot. Track distance actually walked so a
// blocked step does not advance the gait or make the feet shuffle at a boundary.
export function makeArrivalWalk(){
  const rest={x:0,z:0,yaw:0,phase:0,weight:0,running:false,accel:0,focusYaw:0};
  const state={...rest};
  return Object.assign(state,{
    reset(){Object.assign(state,rest)},
    move(horizontal,forward,dt,speed=3.4,stride=1.95,arena=guardArena){
      const magnitude=Math.hypot(horizontal,forward),scale=speed*dt/Math.max(1,magnitude);
      const x=arena.x(state.x+horizontal*scale);
      const z=arena.z(state.z-forward*scale);
      const dx=x-state.x,dz=z-state.z,step=Math.hypot(dx,dz);
      if(step>1e-6){
        const angle=Math.atan2(-dx,-dz)-state.yaw;
        state.yaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-15*dt));
        state.phase=(state.phase+step/stride)%1;
      }
      state.weight=T.MathUtils.damp(state.weight,Math.min(1,step/Math.max(.00001,speed*dt)),14,dt);
      state.x=x;state.z=z;
    }
  });
}

// Solve the two leg joints towards each ankle. Stance feet travel backwards
// relative to the hips at walking speed; the returning foot clears the cloud top.
export function makeWalkPose(bones,hero,aim){
  const hip=new T.Vector3(),knee=new T.Vector3(),foot=new T.Vector3(),to=new T.Vector3(),bend=new T.Vector3();
  const axis=new T.Vector3(),target=new T.Vector3(),q=new T.Quaternion(),sole=new T.Quaternion(),parent=new T.Quaternion();
  return ({phase,weight})=>{
    if(weight<.001)return;
    hero.getWorldQuaternion(q);
    for(const [i,side] of ['Left','Right'].entries()){
      const p=(phase+i*.5)%1,u=Math.max(0,2*p-1);
      const offset=1.95*(p<.5?p-.25:.25+.5*u-u*u*(3-2*u));
      const lift=.28*Math.sin(Math.PI*u)**2;
      const thigh=side+'UpLeg',shin=side+'Leg',ankle=side+'Foot';
      bones[thigh].getWorldPosition(hip);bones[shin].getWorldPosition(knee);
      bones[ankle].getWorldPosition(foot);bones[ankle].getWorldQuaternion(sole);
      const a=hip.distanceTo(knee),b=knee.distanceTo(foot);
      target.set(0,lift,offset).multiplyScalar(weight).applyQuaternion(q).add(foot);
      axis.subVectors(target,hip);const reach=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.001);axis.normalize();
      bend.set(0,0,-1).applyQuaternion(q);bend.addScaledVector(axis,-bend.dot(axis)).normalize();
      const along=(a*a-b*b+reach*reach)/(2*reach);
      to.copy(hip).addScaledVector(axis,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)));
      aim(thigh,shin,knee.subVectors(to,hip));aim(shin,ankle,foot.subVectors(target,to));
      bones[ankle].quaternion.copy(bones[ankle].parent.getWorldQuaternion(parent).invert().multiply(sole));
    }
    const swing=Math.sin((phase-.25)*Math.PI*2)*weight;
    bones.LeftArm.rotateX(-.21*swing);bones.Spine2.rotateY(.047*swing);
  };
}
