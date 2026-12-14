import * as T from 'three';
import {previewMoves} from './sweep-preview.js';

// Sword_Regular_Combo from Quaternius Universal Animation Library 2 Standard
// https://quaternius.com/packs/universalanimationlibrary2.html (CC0 1.0).
const comboDuration=2.75;
export const libraryMoves={
  ...previewMoves,
  Idle:{...previewMoves.Idle,
    keys:previewMoves.Idle.keys.map(([t,p])=>[t,[-67,19,-.025,1.04+(p[3]-.854),.34,...p.slice(5)]]),
    grips:[[0,.34,.13,1],[previewMoves.Idle.duration,.34,.13,1]]},
  Attack1:{
    ...previewMoves.Attack1,label:'动作库 · 连续三击',duration:comboDuration,
    phases:[.20,1.74,2.56],hits:[[.14,.47],[.53,.95],[1.08,1.74]],
    trail:null,chain:null,cancel:[2.35,comboDuration]
  }
};

// Right hand carries the long end diagonally behind the body. Use the same
// neutral pose in the arena and at the gate so the draw has one starting point.
const drawDuration=.19;
// Model-space position and direction measured on the landed rider's grip.
const rearCarryPose=[111,49.3,-.346,.747,-.133,0,0,0,0];
export const rearCarryGrip=[0,-.066,0];
const carryIdle={
  ...libraryMoves.Idle,
  keys:[[0,rearCarryPose],[libraryMoves.Idle.duration,rearCarryPose]],
  grips:libraryMoves.Idle.grips.map(([t])=>[t,...rearCarryGrip])
};
const combatCombo={
  ...libraryMoves.Attack1,label:'悟空棍术三连击',duration:comboDuration+drawDuration,
  hits:libraryMoves.Attack1.hits.map(([a,b])=>[a+drawDuration,b+drawDuration]),
  phases:libraryMoves.Attack1.phases.map(t=>t+drawDuration),
  cancel:libraryMoves.Attack1.cancel.map(t=>t+drawDuration)
};
export const rearCarryMoves={...libraryMoves,Idle:carryIdle,Attack1:combatCombo,
  Walk:{...libraryMoves.Walk,rearCarry:true,keys:[[0,carryIdle.keys[0][1]],[libraryMoves.Walk.duration,carryIdle.keys[0][1]]],
    grips:[[0,...rearCarryGrip],[libraryMoves.Walk.duration,...rearCarryGrip]]}};
export const rearCarryCombo={
  libraryCombo:'./combat/quaternius-combo.glb',afternoonCombo:retargetLibraryCombo,rearCarry:true
};

const jointMap={
  Hips:'pelvis',Spine:'spine_01',Spine1:'spine_02',Spine2:'spine_03',Neck:'neck_01',Head:'Head',
  LeftShoulder:'clavicle_l',LeftArm:'upperarm_l',LeftForeArm:'lowerarm_l',LeftHand:'hand_l',
  RightShoulder:'clavicle_r',RightArm:'upperarm_r',RightForeArm:'lowerarm_r',RightHand:'hand_r',
  LeftUpLeg:'thigh_l',LeftLeg:'calf_l',LeftFoot:'foot_l',LeftToeBase:'ball_l',
  RightUpLeg:'thigh_r',RightLeg:'calf_r',RightFoot:'foot_r',RightToeBase:'ball_r'
};

export function retargetLibraryCombo(reference,bones,{model,cue,shaft,grip,arms,legs,placeLeg,idle,readyTime=0,rearCarry=false}){
  const donor=reference.scene;
  const source=name=>donor.getObjectByName(name);
  const position=(name)=>source(name).getWorldPosition(new T.Vector3());
  const forward=position('ball_l').sub(position('foot_l'));
  forward.y=0;forward.normalize();
  const front=new T.Vector3(0,0,1);
  const align=new T.Quaternion().setFromUnitVectors(forward,front);
  const unalign=align.clone().invert();
  const bind=Object.keys(jointMap).map(name=>{
    const target=bones[name],origin=source(jointMap[name]);
    return {target,origin,local:target.quaternion.clone(),world:target.getWorldQuaternion(new T.Quaternion()),
      inverseRest:origin.getWorldQuaternion(new T.Quaternion()).invert(),values:[]};
  });
  const hips=bones.Hips,hipRest=hips.position.clone(),sourceRest=position('pelvis');
  const idleTracks=new Map(idle.tracks.map(track=>[track.name,track.createInterpolant()]));
  const idleRotation=bone=>idleTracks.get(bone.name+'.quaternion').evaluate(0);
  for(const part of bind)part.target.quaternion.fromArray(idleRotation(part.target));
  hips.position.fromArray(idleTracks.get(hips.name+'.position').evaluate(0));
  const settleFeet=legs.map(leg=>({
    end:leg.end.getWorldPosition(new T.Vector3()),
    endRotation:leg.end.getWorldQuaternion(new T.Quaternion()),
    start:new T.Vector3(),startRotation:new T.Quaternion()
  }));
  for(const part of bind)part.target.quaternion.copy(part.local);
  hips.position.copy(hipRest);
  const idleCenter=new T.Vector3().fromArray(idleTracks.get(cue.name+'.position').evaluate(0));
  const idleShaft=new T.Quaternion().fromArray(idleTracks.get(shaft.name+'.quaternion').evaluate(0));
  const idleGrip=idleTracks.get(grip.name+'.position').evaluate(0).slice();
  const idleHip=new T.Vector3().fromArray(idleTracks.get(hips.name+'.position').evaluate(0));
  const hand=source('hand_r');
  const handAxis=position('hand_r').sub(position('lowerarm_r')).normalize()
    .applyQuaternion(hand.getWorldQuaternion(new T.Quaternion()).invert());
  const mixer=new T.AnimationMixer(donor);
  const action=mixer.clipAction(reference.animations[0]).setLoop(T.LoopOnce,1);
  action.clampWhenFinished=true;action.play();
  const times=[],hipKeys=[],centers=[],axes=[],rightPole=[],leftPole=[],cape=[];
  const localQ=new T.Quaternion(),worldQ=new T.Quaternion(),rootQ=new T.Quaternion();
  const center=new T.Vector3(),axis=new T.Vector3(),elbowHint=new T.Vector3();
  const footTarget=new T.Vector3(),footRotation=new T.Quaternion(),kneePole=new T.Vector3();
  const aimYaw=new T.Quaternion(),landingCenter=new T.Vector3(),landingShaft=new T.Quaternion();
  const ease=T.MathUtils.smoothstep;
  const landFrame=51;
  let support=null;
  const gripKeys=[];
  const armDirection=new T.Vector3(),upperArm=new T.Vector3();
  const targetHip=hips.getWorldPosition(new T.Vector3());
  const scale=targetHip.y/Math.max(.1,sourceRest.y);
  let start;
  const shoulderR=new T.Vector3(),shoulderL=new T.Vector3(),across=new T.Vector3(),chestFront=new T.Vector3();
  const middle=new T.Vector3(),relative=new T.Vector3(),up=new T.Vector3(0,1,0);
  const draw=rearCarry?drawDuration:0, duration=comboDuration+draw+readyTime, fps=60;
  const frames=Math.round((comboDuration+draw)*fps);
  const drawShoulder=new T.Vector3(-.73,1.02,.14);
  const drawShaft=new T.Quaternion().setFromEuler(new T.Euler(-.17,1.62,0,'YXZ'));
  let lastShoulderAngle,clothSwing=0;
  for(let i=0;i<=frames;i++){
    const elapsed=i===frames?comboDuration+draw:i/fps;
    const t=Math.max(0,elapsed-draw);
    times.push(elapsed+readyTime);
    const settling=t>=landFrame/30-.0001;
    const rise=ease(t,1.7,2.67);
    action.time=t;mixer.update(0);
    const sourceHip=position('pelvis');
    start??=sourceHip.clone();
    const offset=sourceHip.clone().sub(start).applyQuaternion(align).multiplyScalar(scale);
    hips.position.copy(hipRest).add(offset);
    if(settling)hips.position.lerp(idleHip,rise);
    const bodyStart=rearCarry?ease(elapsed,.035,draw+.13):readyTime?ease(t,0,.175):1;
    if(bodyStart<1){
      hips.position.lerp(idleHip,1-bodyStart);
      hips.position.y-=.045*(1-bodyStart);
    }
    for(const part of bind){
      part.origin.getWorldQuaternion(worldQ);
      worldQ.premultiply(align).multiply(part.inverseRest).multiply(unalign).multiply(part.world);
      part.target.parent.getWorldQuaternion(localQ);
      part.target.quaternion.copy(localQ.invert().multiply(worldQ));
      const idleWeight=Math.max(rise,1-bodyStart);
      if(idleWeight>0)part.target.quaternion.slerp(localQ.fromArray(idleRotation(part.target)),idleWeight);
    }
    // Estimate a long-staff grip from the weapon hand and guide the other hand to the same shaft.
    axis.copy(handAxis).applyQuaternion(hand.getWorldQuaternion(rootQ)).applyQuaternion(align);
    armDirection.copy(position('hand_r')).sub(position('lowerarm_r')).applyQuaternion(align).normalize();
    axis.lerp(armDirection,.30).normalize();
    bones.RightHand.getWorldPosition(center);
    model.worldToLocal(center).addScaledVector(axis,-.13);
    // Constrain the entire grip span relative to the animated chest. A grip
    // derived only from the donor's right wrist can leave the other palm
    // inside the cuirass when the donor turns or pulls the sword back.
    model.worldToLocal(bones.RightArm.getWorldPosition(shoulderR));
    model.worldToLocal(bones.LeftArm.getWorldPosition(shoulderL));
    across.subVectors(shoulderL,shoulderR);across.y=0;across.normalize();
    chestFront.crossVectors(across,up).normalize();
    middle.lerpVectors(shoulderR,shoulderL,.5);
    relative.subVectors(center,middle);
    const lateral=relative.dot(across),depth=relative.dot(chestFront);
    center.addScaledVector(across,T.MathUtils.clamp(lateral,-.13,.13)-lateral);
    const clearance=.25+.17*Math.abs(axis.dot(chestFront));
    center.addScaledVector(chestFront,Math.max(0,clearance-depth));
    center.y=Math.max(center.y,middle.y-.35);
    worldQ.setFromUnitVectors(front,axis);
    const opening=rearCarry?ease(elapsed,.02,draw+.135):ease(t,0,.135);
    if(rearCarry&&opening<1){
      // Lead around the right hip before bringing the shaft across the chest.
      const route=1-opening;
      center.multiplyScalar(opening*opening).addScaledVector(drawShoulder,2*opening*route)
        .addScaledVector(idleCenter,route*route);
      if(opening<.52)worldQ.copy(idleShaft).slerp(drawShaft,ease(opening,0,.52));
      if(opening>=.52)worldQ.slerp(drawShaft,1-ease(opening,.52,1));
    }else if(opening<1){
      center.lerp(idleCenter,1-opening);
      worldQ.slerp(idleShaft,1-opening);
    }
    if(settling&&support===null){
      landingCenter.copy(center);landingShaft.copy(worldQ);
      legs.forEach((leg,index)=>{
        leg.end.getWorldPosition(settleFeet[index].start);
        leg.end.getWorldQuaternion(settleFeet[index].startRotation);
      });
      support=settleFeet[0].start.z>settleFeet[1].start.z?0:1;
    }
    if(settling){
      const lower=ease(t,1.70,2.47);
      if(rearCarry){
        const back=ease(t,1.89,2.61),frontWeight=1-back;
        center.copy(landingCenter).multiplyScalar(frontWeight*frontWeight)
          .addScaledVector(drawShoulder,2*frontWeight*back).addScaledVector(idleCenter,back*back);
        if(back<.55)worldQ.copy(landingShaft).slerp(drawShaft,ease(back,0,.55));
        else worldQ.copy(drawShaft).slerp(idleShaft,ease(back,.55,1));
      }else{
        center.copy(landingCenter).lerp(idleCenter,lower);
        center.addScaledVector(chestFront,.075*Math.sin(Math.PI*lower));
        worldQ.copy(landingShaft).slerp(idleShaft,lower);
      }
      const planted=settleFeet[support].start;
      hips.position.z=T.MathUtils.lerp(hips.position.z,planted.z*.24,Math.sin(Math.PI*rise)*.55);
      legs.forEach((leg,index)=>{
        const foot=settleFeet[index];
        const progress=index===support?ease(t,2.11,2.59):ease(t,1.70,2.13);
        footTarget.lerpVectors(foot.start,foot.end,progress);
        if(index!==support)footTarget.y+=.034*Math.sin(Math.PI*progress);
        else footTarget.y+=.050*Math.sin(Math.PI*progress);
        footRotation.copy(foot.startRotation).slerp(foot.endRotation,progress);
        hips.getWorldQuaternion(aimYaw);
        kneePole.set(.13*leg.side,0,1).applyQuaternion(aimYaw);
        const plantWeight=1-ease(t,2.55,2.67);
        footTarget.lerp(leg.end.getWorldPosition(upperArm),1-plantWeight);
        footRotation.slerp(leg.end.getWorldQuaternion(rootQ),1-plantWeight);
        placeLeg(leg,footTarget,kneePole,footRotation);
      });
    }
    for(const part of bind)part.target.quaternion.toArray(part.values,part.values.length);
    hips.position.toArray(hipKeys,hipKeys.length);
    center.toArray(centers,centers.length);
    worldQ.toArray(axes,axes.length);
    const release=ease(t,2.02,2.46);
    const twoHands=rearCarry?ease(elapsed,.17,draw+.118)*(1-ease(t,1.89,2.16)):1;
    gripKeys.push(T.MathUtils.lerp(idleGrip[0],.34,twoHands),
      T.MathUtils.lerp(.15,idleGrip[1],Math.max(1-opening,release)),twoHands);
    const angle=Math.atan2(chestFront.x,chestFront.z);
    const turn=lastShoulderAngle===undefined?0:angle-lastShoulderAngle;
    const speed=Math.atan2(Math.sin(turn),Math.cos(turn))*fps;
    lastShoulderAngle=angle;
    clothSwing=T.MathUtils.damp(clothSwing,T.MathUtils.clamp(-speed*.13,-1.15,1.15),9,1/fps);
    cape.push(clothSwing*bodyStart*(1-rise),Math.abs(clothSwing)*.23*(1-rise),0);
    for(const [index,side] of ['r','l'].entries()){
      upperArm.copy(position('upperarm_'+side));
      armDirection.copy(position('hand_'+side)).sub(upperArm).normalize();
      elbowHint.copy(position('lowerarm_'+side)).sub(upperArm);
      elbowHint.addScaledVector(armDirection,-elbowHint.dot(armDirection));
      const fallback=arms[index].poleCue.position;
      if(elbowHint.lengthSq()<.001)elbowHint.copy(fallback);
      else elbowHint.normalize().applyQuaternion(align).lerp(fallback,.4).normalize();
      elbowHint.lerp(fallback,rise).normalize();
      const values=index===0?rightPole:leftPole;
      elbowHint.toArray(values,values.length);
    }
  }
  mixer.stopAllAction();
  for(const part of bind)part.target.quaternion.copy(part.local);
  hips.position.copy(hipRest);
  if(readyTime){
    times.unshift(0);
    for(const part of bind)part.values.unshift(...idleRotation(part.target));
    hipKeys.unshift(idleHip.x,idleHip.y,idleHip.z);
    centers.unshift(idleCenter.x,idleCenter.y,idleCenter.z);
    axes.unshift(idleShaft.x,idleShaft.y,idleShaft.z,idleShaft.w);
    gripKeys.unshift(...idleGrip);
    rightPole.unshift(...arms[0].poleCue.position.toArray());
    leftPole.unshift(...arms[1].poleCue.position.toArray());
    cape.unshift(0,0,0);
  }
  return new T.AnimationClip('Attack1',duration,[
    ...bind.map(p=>new T.QuaternionKeyframeTrack(p.target.name+'.quaternion',times,p.values)),
    new T.VectorKeyframeTrack(hips.name+'.position',times,hipKeys),
    new T.VectorKeyframeTrack(cue.name+'.position',times,centers),
    new T.QuaternionKeyframeTrack(shaft.name+'.quaternion',times,axes),
    new T.VectorKeyframeTrack(grip.name+'.position',times,gripKeys),
    new T.VectorKeyframeTrack(arms[0].poleCue.name+'.position',times,rightPole),
    new T.VectorKeyframeTrack(arms[1].poleCue.name+'.position',times,leftPole),
    new T.VectorKeyframeTrack('CapeMotion.position',times,cape)
  ]);
}
