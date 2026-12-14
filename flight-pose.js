import * as T from 'three';
import {chain,orient,solve,aim} from './combat/limb-ik.js';

// Coordinates relative to the right shoulder, in the hero's travel frame.
// Each key stores the wrist target and the direction to the long end.
function track(keys){
  const out=new Float32Array(6);
  return t=>{
    let k=1;
    while(k<keys.length-1&&keys[k][0]<t)k++;
    const a=keys[k-1],b=keys[k];
    const u=T.MathUtils.smoothstep(t,a[0],b[0]);
    for(let i=0;i<6;i++)out[i]=a[i+1]+u*(b[i+1]-a[i+1]);
    return out;
  };
}
const vec=()=>new T.Vector3();
const {smootherstep:ease}=T.MathUtils;
export function makeSkyPose(bones,hero,rider,weapon,grip,pivot){
  const {Spine1,Spine2,Head,RightHand}=bones;
  const joints=['Spine1','Spine2','Head'];
  const limbs=[['Left',-1],['Right',1]].map(([side,sign])=>{
    const bone=id=>bones[side+id];
    joints.push(...['UpLeg','Leg','Foot','Arm','ForeArm','Hand'].map(key=>side+key));
    const leg=chain(bone('UpLeg'),bone('Leg'),bone('Foot'));
    const arm=chain(bone('Arm'),bone('ForeArm'),bone('Hand'));
    const ankle=hero.worldToLocal(leg.end.getWorldPosition(vec()));
    return {sign,arm,leg,ankle,toe:bone('ToeBase'),
      sole:leg.end.getWorldQuaternion(new T.Quaternion())};
  });
  const rest=joints.map(name=>[bones[name],bones[name].quaternion.clone()]);
  const gripInHand=RightHand.worldToLocal(grip.clone());
  const takeoff=track([
    [0, .08,-.58,-.20, -.92,.82,.24],
    [.34,.28,-.38,-.31, -.54,.83,.55],
    [.55,.47,-.23,-.08, .62,.06,.83],
    [.83,.34,-.41,.24, .30,-.93,.39],
    [1.33,.31,-.42,.32, .26,-.91,.49],
    [1.85,.41,-.21,.41, .54,-.59,.16],
    [2.42,.40,-.16,.38, .80,-.49,.14],
    [3.30,.37,-.22,.32, .73,-.66,.16]
  ]);
  const slam=track([
    [0,.37,-.22,.32, .73,-.66,.16],
    [.31,.32,-.51,-.14, .53,-.51,-.73],
    [.41,.41,-.19,-.39, .18,-.58,-.81],
    [.5,.14,.17,-.51, -.93,.35,-.19],
    [.59,-.09,.45,-.31, -.95,.22,-.19],
    [.73,-.21,.49,-.27, -.62,.17,-.79],
    [.84,-.20,.18,-.48, -.57,-.11,-.82],
    [1,-.14,-.30,-.51, -.21,-.52,-.83]
  ]);
  const recovery=track([
    [0,-.14,-.30,-.51, -.21,-.52,-.83],
    [.38,.11,-.42,-.40, .06,-.11,-.99],
    [.68,.21,-.56,-.13, -.84,.47,-.16],
    [1,.18,-.57,-.17, -.72,.91,.31]
  ]);
  const q=new T.Quaternion(),local=new T.Quaternion(),angle=new T.Quaternion(),handRot=new T.Quaternion();
  const origin=vec(),target=vec(),pole=vec(),tmp=vec(),direction=vec(),axis=vec(),secondGrip=vec();
  const palmBasis=new T.Matrix4(),palmNormal=vec();
  // Left hand has no finger links: in the curled mesh the shaft goes
  // across local X, between the thumb and fingers at Y=.105, Z=.039.
  const wrap=new T.Quaternion().setFromAxisAngle(vec().set(1,0,0),-Math.atan2(.039,.105));
  const right=limbs[1].arm,left=limbs[0].arm;
  return (launch,dive,touchdown,scale,vx,vy)=>{
    for(const [bone,rotation] of rest)bone.quaternion.copy(rotation);
    const airborne=ease(launch,.395,.72)*(1-ease(dive,.82,1));
    const fold=ease(launch,0,.33)*(1-ease(launch,.33,.54));
    // Extend both ankles first. Lift the leading knee only after push-off.
    const drive=ease(launch,.33,.60)*(1-ease(launch,1.31,2.35));
    const tuck=ease(launch,.55,1.04)*(1-ease(launch,1.35,2.59));
    const cruise=ease(launch,1.35,3.30)*(1-ease(dive,0,.39));
    const lift=ease(dive,0,.39)*(1-ease(dive,.66,.95));
    const overhead=ease(dive,.4,.64)*(1-ease(dive,.74,.91));
    const strike=ease(dive,.73,1)*(1-ease(touchdown,.10,.95));
    const bend=.24*fold+.42*strike;
    const swell=Math.sin(launch*2.83);
    const bank=cruise*(.085*Math.sin(launch*2.46)+.015*vx);
    const pitch=-.29*fold+.235*drive-cruise*(.89+.055*swell-.015*vy)-.09*lift+.13*overhead-.69*strike;
    const yaw=.17*fold-.22*tuck+.27*cruise-.12*lift+.17*strike;
    rider.rotation.set(pitch,yaw,-bank-.065*tuck,'YXZ');
    // Rotate about the hips. When weight is planted the ankles stay fixed;
    // hips sink and move back rather than pushing the feet into the surface.
    rider.position.copy(pivot).sub(tmp.copy(pivot).applyQuaternion(rider.quaternion)).multiplyScalar(scale);
    rider.position.y+=.39*(scale-1)-bend*scale;
    rider.position.z+=.28*bend*scale;
    Spine1.rotateY(-.57*yaw);
    Spine1.rotateX(-.085*drive+.08*cruise);
    Spine2.rotateY(-.30*yaw-.17*cruise);
    Head.rotateX(-pitch*.72+.17*lift-.29*drive-.36*fold);
    Head.rotateY(.15*yaw);
    hero.getWorldQuaternion(q);
    const units=bones.Hips.getWorldScale(tmp).x;
    const armWeight=ease(launch,0,.40)*(1-ease(touchdown,.43,1));
    if(armWeight<.00001)return;
    for(const {sign,leg,ankle,sole,toe} of limbs){
      // A scissored silhouette: the high knee leads the dive while the
      // opposite foot extends and then reaches down to catch the landing.
      const high=sign>0?lift:tuck;
      const trail=sign>0?tuck:lift;
      const cycle=sign*cruise*(.82+.36*Math.sin(launch*2.14));
      leg.top.getWorldPosition(origin);
      target.set(sign*(.12+.15*high+.04*tuck),
        -.82+.57*cruise+.55*high+.13*cycle-.215*drive,
        .21+.51*cruise-.53*high+.07*trail+.21*cycle+.19*tuck*high);
      target.applyQuaternion(q).multiplyScalar(scale).add(origin);
      target.lerp(hero.localToWorld(tmp.copy(ankle).multiplyScalar(scale).addScaledVector(pole.set(0,.39,0),scale-1)),1-airborne);
      pole.set(sign*(.31+.46*high),-.69*cruise,-1).applyQuaternion(q);
      solve(leg,target,pole,units);
      orient(leg.end,local.copy(q).multiply(sole));
      if(airborne>0){
        toe.getWorldPosition(target);
        leg.end.getWorldPosition(origin);
        tmp.set(.13*sign,-1,.33+.76*cruise).applyQuaternion(q)
          .setLength(origin.distanceTo(target)).add(origin);
        aim(leg.end,toe,target.lerp(tmp,airborne));
      }
    }
    const [x,y,z,sx,sy,sz]=touchdown>0?recovery(touchdown):dive>0?slam(dive):takeoff(launch);
    right.top.getWorldPosition(origin);
    target.set(x,y+.07*cruise*swell,z).applyQuaternion(q).multiplyScalar(scale).add(origin);
    target.lerp(right.end.getWorldPosition(tmp),1-armWeight);
    pole.set(.87,-.5+.5*tuck+.44*drive,.53).applyQuaternion(q);
    weapon.getWorldQuaternion(angle);
    axis.set(1,0,0).applyQuaternion(angle);
    direction.set(sx,sy+.11*swell*cruise,sz).normalize().applyQuaternion(q);
    RightHand.getWorldQuaternion(handRot);
    local.setFromUnitVectors(axis,direction).multiply(handRot);
    handRot.slerp(local,armWeight);
    solve(right,target,pole,units);
    orient(RightHand,handRot);
    const gripWeight=ease(dive,.43,.56)*(1-ease(touchdown,.06,.49));
    left.top.getWorldPosition(origin);
    // Lead the vertical acceleration with the free hand, above the head.
    target.set(-.46+.24*drive+.24*cruise,-.32-.12*fold+.08*swell*cruise+.86*drive+.22*cruise,
      .30-.86*cruise-.63*fold-.55*lift-.61*drive).applyQuaternion(q).multiplyScalar(scale).add(origin);
    // Close the second hand onto the true, constrained shaft position.
    if(gripWeight>0){
      RightHand.localToWorld(secondGrip.copy(gripInHand)).addScaledVector(direction,.355-.14*strike);
      tmp.set(.12*strike,.13-.22*strike,-.09).applyQuaternion(q);
      tmp.addScaledVector(direction,-tmp.dot(direction)).normalize();
      palmNormal.crossVectors(direction,tmp);
      handRot.setFromRotationMatrix(palmBasis.makeBasis(direction,tmp,palmNormal)).multiply(wrap);
      secondGrip.addScaledVector(tmp,-.112*units).addScaledVector(direction,-.012*units);
      target.lerp(secondGrip,gripWeight);
    }
    target.lerp(left.end.getWorldPosition(tmp),1-armWeight);
    pole.set(-.93,-.42,.59).applyQuaternion(q);
    solve(left,target,pole,units);
    if(gripWeight>0){
      orient(left.end,left.end.getWorldQuaternion(local).slerp(handRot,gripWeight));
    }
  };
}
