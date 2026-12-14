import * as T from 'three';
import {chain,orient,solve} from './combat/limb-ik.js';

const v=()=>new T.Vector3(),q=()=>new T.Quaternion();
const up=v().set(0,1,0),identity=q(),guideOffset=v();
// Rear hand beside the waist, a wider front grip and the blade slightly raised.
export const spearReady=[-.325,.035,.235,.765,.242,.597,.73];

export function setSpearGuide(guide,hips,pose){
  const [x,y,z,dx,dy,dz,spacing]=pose;
  hips.getWorldPosition(guide.position).add(guideOffset.set(x,y,z));
  guide.quaternion.setFromUnitVectors(up,guideOffset.set(dx,dy,dz).normalize());
  // The guide's +Y endpoint marks the front grip.
  guide.scale.y=spacing;
}

export function spearGuideTracks(guide,times,positions,rotations,spacing){
  return [
    new T.VectorKeyframeTrack(guide.name+'.position',times,positions),
    new T.QuaternionKeyframeTrack(guide.name+'.quaternion',times,rotations),
    new T.NumberKeyframeTrack(guide.name+'.scale[y]',times,spacing)
  ];
}

export function makeSpearGripSolver(bones,grips){
  const basis=new T.Matrix4(),third=v(),axis=v(),normal=v(),origin=v(),parent=q(),facing=v();
  const delta=v(),current=v(),forearm=v(),roll=q();
  const line=v(),bend=v(),elbowPlane=v(),outward=v();
  const arms=['Right','Left'].map((name,index)=>{
    const grip=grips[name];
    const limb=chain(bones.get(name+'Arm'),bones.get(name+'ForeArm'),bones.get(name+'Hand'));
    const across=grip.axis.clone().negate();
    third.crossVectors(across,grip.palm).normalize();
    const local=q().setFromRotationMatrix(basis.makeBasis(across,grip.palm,third)).invert();
    const scale=limb.top.getWorldScale(v()).y;
    const handDirection=grip.position.clone().normalize();
    const handForward=handDirection.clone().projectOnPlane(across).normalize();
    return {limb,local,scale,grip,handForward,offset:v(),target:v(),shoulder:v(),rotation:q(),
      startRotation:q(),pole:v(),rear:index===0,
      wrist:v(),wristRotation:q(),rollLimit:index?.70:.55,
      shaftProjection:handDirection.dot(across),
      radius:(limb.a+limb.b)*scale*.977,
      palmUp:index?v().set(-.22,.92,-.29):v().set(.53,-.65,-.55),
      elbow:index?v().set(.58,-.94,-.18):v().set(-.81,-.80,-.24)};
  });

  function elbowPole(arm,target){
    const {shoulder,limb,scale,pole,rear,shaftProjection}=arm;
    line.subVectors(target,shoulder);
    const a=limb.a*scale,b=limb.b*scale;
    const distance=T.MathUtils.clamp(line.length(),Math.abs(a-b)+.0001,a+b-.0001);
    line.normalize();
    const axial=(a*a-b*b+distance*distance)/(2*distance);
    const radius=Math.sqrt(Math.max(0,a*a-axial*axial));
    const shaftAlong=axis.dot(line);
    elbowPlane.copy(axis).addScaledVector(line,-shaftAlong);
    const width=elbowPlane.length();
    bend.copy(pole).projectOnPlane(line).normalize();
    if(width*radius>.001){
      // Pick the elbow on its reach circle that lets the wrist follow the shaft
      // while keeping each elbow on its own side of the body.
      const component=T.MathUtils.clamp(((distance-axial)*shaftAlong-b*shaftProjection)/(width*radius),-.97,.97);
      elbowPlane.divideScalar(width);
      outward.crossVectors(line,elbowPlane);
      bend.copy(elbowPlane).multiplyScalar(component)
        .addScaledVector(outward,(rear?1:-1)*Math.sqrt(1-component*component));
    }
    forearm.copy(line).multiplyScalar(distance-axial).addScaledVector(bend,-radius).projectOnPlane(axis).normalize();
    return bend;
  }

  function limitReach(){
    // Translate the whole grip when an elbow reaches its limit. Hand spacing
    // and the weapon axis stay fixed, including during crossfades.
    for(let i=0;i<4;i++){
      for(const {offset,shoulder,radius} of arms){
        delta.copy(origin).add(offset).sub(shoulder);
        const length=delta.length();
        if(length>radius)origin.addScaledVector(delta,(radius-length)/length);
      }
    }
  }

  return (guide,root,weight=1)=>{
    if(weight<=0)return;
    guide.getWorldPosition(origin);
    axis.copy(up).applyQuaternion(guide.getWorldQuaternion(parent));
    if(root)root.getWorldQuaternion(parent);
    else parent.copy(identity);
    facing.set(0,0,1).applyQuaternion(parent);
    for(const arm of arms){
      const {limb,rotation,startRotation,local,palmUp,elbow,grip,scale,offset,rear,shoulder,pole,wrist,wristRotation}=arm;
      normal.copy(palmUp).applyQuaternion(parent).addScaledVector(axis,-normal.dot(axis)).normalize();
      if(rear)normal.applyAxisAngle(axis,-.12);
      third.crossVectors(axis,normal).normalize();
      rotation.setFromRotationMatrix(basis.makeBasis(axis,normal,third)).multiply(local);
      startRotation.copy(rotation);
      offset.copy(grip.position).multiplyScalar(scale).applyQuaternion(rotation).negate()
        .addScaledVector(axis,rear?0:guide.scale.y);
      limb.top.getWorldPosition(shoulder);
      pole.copy(elbow).applyQuaternion(parent);
      if(weight<1){
        limb.end.getWorldPosition(wrist);
        limb.end.getWorldQuaternion(wristRotation);
      }
    }
    // The torso can lean ahead of the blended clip. Keep the rear palm
    // beside the shoulder during that transition, rather than behind it.
    const behind=delta.subVectors(arms[0].shoulder,origin).dot(facing)-.07;
    if(behind>0)origin.addScaledVector(facing,behind);
    const attack=T.MathUtils.smoothstep(spearReady[6]-guide.scale.y,.035,.17);
    for(let pass=0;pass<3;pass++){
      limitReach();
      for(const arm of arms){
        const {offset,rotation,startRotation,scale,target,grip,handForward,rollLimit,rear}=arm;
        target.copy(origin).add(offset);
        elbowPole(arm,target);
        current.copy(handForward).applyQuaternion(startRotation);
        // The target can pass behind the hand direction in a sweep. Keep a
        // continuous correction there instead of wrapping across +/- PI.
        const twist=Math.atan2(axis.dot(third.crossVectors(current,forearm)),Math.max(.27,current.dot(forearm)));
        const limit=rollLimit+attack*(rear?.72:.21);
        // Rolling the palm changes the wrist target by the grip offset.
        rotation.copy(startRotation).premultiply(roll.setFromAxisAngle(axis,
          T.MathUtils.clamp(twist,-limit,limit)*(rear?1:.88)));
        offset.copy(grip.position).multiplyScalar(scale).applyQuaternion(rotation).negate()
          .addScaledVector(axis,rear?0:guide.scale.y);
      }
    }
    limitReach();
    for(const arm of arms){
      const {limb,offset,rotation,scale,target,wrist,wristRotation}=arm;
      target.copy(origin).add(offset);
      if(weight<1){
        target.lerp(wrist,1-weight);
        rotation.slerp(wristRotation,1-weight);
      }
      solve(limb,target,elbowPole(arm,target),scale);
      orient(limb.end,rotation);
    }
  };
}
