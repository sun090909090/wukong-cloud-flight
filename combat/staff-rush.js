import * as T from 'three';

const leadIn=.12, sourceEnd=leadIn+42/30, recovery=.30;
const duration=sourceEnd+recovery;

export const staffRushMove={
  label:'武打1',duration,phases:[.29,1.08,1.52],
  hits:[[.29,.47],[.52,.76],[.82,1.08]],damage:12,cancel:[sourceEnd,duration]
};

export const staffRush={
  url:new URL('./wukong-wuda1.json',import.meta.url),
  bake:bakeStaffRush
};

function bakeStaffRush({fps,joints,frames},{bones,model,arms,cue,shaft,grip,swingCue,idle,fitStaffFloor}){
  const v=()=>new T.Vector3(),q=()=>new T.Quaternion();
  const ease=T.MathUtils.smoothstep;
  const hips=bones.Hips,hipRest=hips.position.clone();
  const parts=joints.map(name=>{
    const bone=bones[name];
    return {bone,rest:bone.quaternion.clone(),world:bone.getWorldQuaternion(q()),values:[]};
  });
  const idleTracks=new Map(idle.tracks.map(track=>[track.name,track.createInterpolant().evaluate(0).slice()]));
  const at=(node,property)=>idleTracks.get(node.name+'.'+property);
  for(const part of parts)part.idle=q().fromArray(at(part.bone,'quaternion'));
  const idleHip=v().fromArray(at(hips,'position'));
  const idleCenter=v().fromArray(at(cue,'position'));
  const idleShaft=q().fromArray(at(shaft,'quaternion'));
  const idleGrip=v().fromArray(at(grip,'position'));
  const right=arms[0],left=arms[1];
  const idlePoles=arms.map(arm=>v().fromArray(at(arm.poleCue,'position')??arm.poleCue.position.toArray()));
  const idleSwing=v().fromArray(at(swingCue,'position')??[0,0,0]);
  const center=v(),axis=v(),wrist=v(),shoulder=v(),elbow=v(),reach=v(),hint=v(),offset=v();
  const world=q(),parent=q(),angles=new T.Euler(0,0,0,'YXZ');
  const times=[],hipKeys=[],centerKeys=[],shaftKeys=[],gripKeys=[],swingKeys=[],poleKeys=[[],[]];
  const jointPosition=(bone,target)=>model.worldToLocal(bone.getWorldPosition(target));

  const sourceTimes=frames.map((_,i)=>leadIn+i/fps);
  const frameTimes=[0,leadIn*.5,...sourceTimes,sourceEnd+recovery/3,sourceEnd+recovery*2/3,duration];
  for(const time of frameTimes){
    const source=T.MathUtils.clamp(Math.round((time-leadIn)*fps),0,frames.length-1);
    const [rotations,root,grasp,staffAxis]=frames[source];
    const weight=ease(time,0,leadIn)*(1-ease(time,sourceEnd,duration));

    hips.position.copy(hipRest);
    hips.position.x+=root[0];
    hips.position.y+=root[1];
    hips.position.lerp(idleHip,1-weight);
    for(const [i,part] of parts.entries()){
      world.fromArray(rotations[i]).multiply(part.world);
      part.bone.parent.getWorldQuaternion(parent);
      part.bone.quaternion.copy(parent.invert().multiply(world));
    }

    // The source prop is skinned to the right wrist. Preserve its measured axis
    // and place the existing in-game grip on the shaft's measured midpoint.
    axis.fromArray(staffAxis).normalize();
    center.copy(jointPosition(right.end,wrist)).add(offset.fromArray(grasp)).lerp(idleCenter,1-weight);
    angles.set(-Math.asin(T.MathUtils.clamp(axis.y,-1,1)),Math.atan2(axis.x,axis.z),0);
    shaft.quaternion.setFromEuler(angles).slerp(idleShaft,1-weight);
    grip.position.set(0,.44,0).lerp(idleGrip,1-weight);
    cue.position.copy(center);

    // Use the sampled elbow plane and free hand when fitting the arena's grips.
    jointPosition(left.end,wrist).sub(jointPosition(left.top,shoulder));
    swingCue.position.copy(wrist).sub(offset.set(.057,-(left.a+left.b-.028),.025)).lerp(idleSwing,1-weight);
    for(const [i,arm] of arms.entries()){
      jointPosition(arm.top,shoulder);
      reach.copy(jointPosition(arm.end,wrist)).sub(shoulder).normalize();
      hint.copy(jointPosition(arm.mid,elbow)).sub(shoulder);
      hint.addScaledVector(reach,-hint.dot(reach));
      if(hint.lengthSq()<1e-6)hint.copy(idlePoles[i]);
      arm.poleCue.position.copy(hint.normalize().lerp(idlePoles[i],1-weight).normalize());
      arm.poleCue.position.toArray(poleKeys[i],poleKeys[i].length);
    }

    for(const part of parts){
      part.bone.quaternion.slerp(part.idle,1-weight).toArray(part.values,part.values.length);
    }
    if(weight>0)fitStaffFloor();
    times.push(time);
    hips.position.toArray(hipKeys,hipKeys.length);
    cue.position.toArray(centerKeys,centerKeys.length);
    shaft.quaternion.toArray(shaftKeys,shaftKeys.length);
    grip.position.toArray(gripKeys,gripKeys.length);
    swingCue.position.toArray(swingKeys,swingKeys.length);
  }

  for(const part of parts)part.bone.quaternion.copy(part.rest);
  hips.position.copy(hipRest);
  cue.position.copy(idleCenter);
  shaft.quaternion.copy(idleShaft);
  grip.position.copy(idleGrip);
  swingCue.position.copy(idleSwing);
  arms.forEach((arm,i)=>arm.poleCue.position.copy(idlePoles[i]));
  const vector=(node,values)=>new T.VectorKeyframeTrack(node.name+'.position',times,values);
  const quaternion=(node,values)=>new T.QuaternionKeyframeTrack(node.name+'.quaternion',times,values);
  const clip=new T.AnimationClip('StaffRush',duration,[
    ...parts.map(part=>quaternion(part.bone,part.values)),
    vector(hips,hipKeys),vector(cue,centerKeys),quaternion(shaft,shaftKeys),vector(grip,gripKeys),
    vector(swingCue,swingKeys),...arms.map((arm,i)=>vector(arm.poleCue,poleKeys[i]))
  ]);
  const travel=new T.LinearInterpolant(sourceTimes,frames.map(([,root])=>root[2]),1);
  return {clip,travel};
}
