import * as T from 'three';
import {chain,orient,solve} from './combat/limb-ik.js';
import {setSpearGuide,spearGuideTracks,spearReady} from './gate-spear-grip.js?v=grip-sculpt';

const v=()=>new T.Vector3(),q=()=>new T.Quaternion();
const side=v().set(1,0,0);
const wrap=value=>((value%1)+1)%1;
const {lerp,smoothstep}=T.MathUtils;

// Contact intervals measured on the original clips, in normalized time.
// Right heel strike is the start of both cycles so the gaits can crossfade.
const gaits={
  walk:{clip:'Walking',stride:1.67,poseStart:.784,stance:[[.784,.322],[.245,.812]],lean:.082},
  run:{clip:'Running',stride:2.60,poseStart:.791,stance:[[.791,.016],[.270,.515]],lean:.125}
};
export const guardStride={walk:gaits.walk.stride,run:gaits.run.stride};

export function bakeGuardLocomotion(donor,bones,mesh,soleVertices,guide,hold){
  const boneList=['Hips','Spine','Spine1','Spine2','Neck','Head',
    'RightShoulder','LeftShoulder','RightArm','LeftArm','RightForeArm','LeftForeArm',
    'RightHand','LeftHand','RightUpLeg','LeftUpLeg','RightLeg','LeftLeg',
    'RightFoot','LeftFoot','RightToeBase','LeftToeBase'].map(name=>bones.get(name));
  const movingTorso=boneList.slice(0,8);
  const hips=bones.get('Hips'),ground=hips.position.clone(),pelvis=hips.getWorldPosition(v());
  const rest=boneList.map(bone=>bone.quaternion.clone());
  const source=new Map();
  donor.scene.traverse(node=>{
    if(/^mixamorig/i.test(node.name))source.set(node.name.replace(/^mixamorig[:_]?/i,''),node);
  });
  const sourceHips=source.get('Hips');
  const donorRest=sourceHips.getWorldPosition(v());
  const twist=new Map(movingTorso.map(bone=>{
    const donorBone=source.get(bone.name.replace(/^mixamorig[:_]?/i,''));
    return [bone,{donorBone,inverse:donorBone.getWorldQuaternion(q()).invert(),rest:bone.getWorldQuaternion(q())}];
  }));
  const mixer=new T.AnimationMixer(donor.scene);
  const point=v(),target=v(),pole=v(),offset=v();
  const rotation=q(),turn=q(),bodyLean=q();
  const legs=['Right','Left'].map((name,index)=>{
    const hip=bones.get(name+'UpLeg'),knee=bones.get(name+'Leg'),foot=bones.get(name+'Foot');
    const toe=bones.get(name+'ToeBase'),donorFoot=source.get(name+'Foot'),donorToe=source.get(name+'ToeBase');
    const limb=chain(hip,knee,foot);
    const neutral=foot.getWorldPosition(v()),donorNeutral=donorFoot.getWorldPosition(v()),sign=index?1:-1;
    const points=[],footScale=foot.getWorldScale(v()).y;
    for(const vertex of soleVertices){
      mesh.getVertexPosition(vertex,point).applyMatrix4(mesh.matrixWorld);
      if((point.x-pelvis.x)*sign>0)points.push(foot.worldToLocal(point.clone()).multiplyScalar(footScale));
    }
    return {limb,neutral,toe,donorFoot,donorToe,donorNeutral,sign,points,
      inverse:donorFoot.getWorldQuaternion(q()).invert(),orientation:foot.getWorldQuaternion(q()),
      inverseToe:donorToe.quaternion.clone().invert(),toeRest:toe.quaternion.clone(),
      scale:hip.getWorldScale(v()).y,target:v(),rotation:q()};
  });
  function sample(action,phase){
    action.time=wrap(phase)*action.getClip().duration;
    mixer.update(0);donor.scene.updateMatrixWorld(true);
  }
  function readyTorso(){
    for(const [bone,{rest}] of twist)orient(bone,rotation.setFromAxisAngle(side,.059).multiply(rest));
  }
  function makeClip(id,gait){
    const sourceClip=gait&&donor.animations.find(clip=>clip.name===gait.clip);
    if(gait&&!sourceClip)throw new Error('缺少天兵步态 '+gait.clip);
    const action=sourceClip&&mixer.clipAction(sourceClip).reset().play();
    if(action)action.paused=true;
    const contact=legs.map((leg,index)=>{
      if(!gait)return null;
      const [start,end]=gait.stance[index],span=wrap(end-start);
      sample(action,start);
      const lead=leg.donorFoot.getWorldPosition(point).z;
      sample(action,end);
      const tail=leg.donorFoot.getWorldPosition(point).z;
      return {start,span,lead,tail,scale:gait.stride*span/(lead-tail)};
    });
    const duration=sourceClip?.duration??2.56,frames=Math.ceil(duration*60);
    const times=[],positions=[],rotations=boneList.map(()=>[]);
    const guidePositions=[],guideRotations=[],guideSpacing=[],carry=spearReady.slice();
    const hipOffset=v(),dstHip=v();
    for(let i=0;i<=frames;i++){
      const phase=(i%frames)/frames;
      const donorPhase=gait?wrap(gait.poseStart+phase):0;
      for(const [index,bone] of boneList.entries())bone.quaternion.copy(rest[index]);
      if(action){
        sample(action,donorPhase);
        sourceHips.getWorldPosition(hipOffset).sub(donorRest);
        hipOffset.set((hipOffset.x-.016)*1.13,(hipOffset.y-.013)*1.15,hipOffset.z*.43);
      }else hipOffset.set(0,.008*Math.sin(phase*2*Math.PI),0);
      hipOffset.y-=gait?.052:.065;
      hips.position.copy(hips.parent.worldToLocal(dstHip.copy(pelvis).add(hipOffset)));
      if(gait){
        bodyLean.setFromAxisAngle(side,gait.lean);
        for(const [bone,{donorBone,inverse,rest}] of twist){
          donorBone.getWorldQuaternion(rotation).multiply(inverse).multiply(rest);
          if(bone!==bones.get('Head'))rotation.premultiply(bodyLean);
          orient(bone,rotation);
        }
      }else readyTorso();

      let drop=0;
      for(const [index,leg] of legs.entries()){
        const {limb,neutral,sign,points,orientation,donorFoot,donorToe,donorNeutral,inverse,scale}=leg;
        leg.rotation.copy(orientation);
        leg.target.copy(neutral);
        let lift=0;
        if(gait){
          const window=contact[index],cycle=wrap(donorPhase-window.start),foot=donorFoot.getWorldPosition(point);
          const actual=foot.z;
          const planted=cycle<=window.span;
          const progress=planted?cycle/window.span:(cycle-window.span)/(1-window.span);
          // Preserve the swing curve. The contact segment covers an exact distance
          // each cycle, avoiding drift when the game changes the guard's speed.
          leg.target.z+=planted?(lerp(window.lead,window.tail,progress)-donorNeutral.z)*window.scale
            :(actual-donorNeutral.z)*window.scale;
          leg.target.x+=(foot.x-donorNeutral.x)*.71;
          const toeHeight=donorToe.getWorldPosition(target).y;
          const rise=Math.max(0,Math.min(foot.y-.164,toeHeight-.055));
          lift=planted?0:rise*(gait===gaits.run?.76:1.37)
            *smoothstep(progress,0,.10)*(1-smoothstep(progress,.89,1));
          leg.rotation.copy(donorFoot.getWorldQuaternion(rotation).multiply(inverse).multiply(orientation));
          leg.toe.quaternion.copy(leg.toeRest).multiply(turn.copy(leg.inverseToe).multiply(donorToe.quaternion));
        }else{
          leg.target.x+=sign*.044;
          leg.target.z+=sign*.125;
        }
        // The sole is evaluated after foot pitch, so heel strike and toe roll stay grounded.
        let sole=Infinity;
        for(const p of points)sole=Math.min(sole,offset.copy(p).applyQuaternion(leg.rotation).y);
        leg.target.y=lift-sole;
        const hip=limb.top.getWorldPosition(point);
        const reach=(limb.a+limb.b)*scale*.996;
        const horizontal=(hip.x-leg.target.x)**2+(hip.z-leg.target.z)**2;
        drop=Math.max(drop,hip.y-leg.target.y-Math.sqrt(Math.max(.01,reach**2-horizontal)));
      }
      if(drop>0){
        hipOffset.y-=drop;
        hips.position.copy(hips.parent.worldToLocal(dstHip.copy(pelvis).add(hipOffset)));
      }
      for(const {limb,sign,target,scale,rotation} of legs){
        solve(limb,target,pole.set(sign*.12,0,1),scale);
        orient(limb.end,rotation);
      }
      carry[2]=spearReady[2]+(gait===gaits.run?.048:0);
      carry[3]=spearReady[3]+hipOffset.x*.70;
      carry[4]=spearReady[4]+hipOffset.y*.37+(gait===gaits.run?.09:0);
      setSpearGuide(guide,hips,carry);
      hold(guide);
      guide.position.toArray(guidePositions,guidePositions.length);
      guide.quaternion.toArray(guideRotations,guideRotations.length);
      guideSpacing.push(guide.scale.y);
      times.push(duration*i/frames);
      positions.push(...hips.position.toArray());
      for(const [index,bone] of boneList.entries())rotations[index].push(...bone.quaternion.toArray());
    }
    action?.stop();
    return new T.AnimationClip(id,duration,[
      new T.VectorKeyframeTrack(hips.name+'.position',times,positions),
      ...boneList.map((bone,index)=>new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,rotations[index])),
      ...spearGuideTracks(guide,times,guidePositions,guideRotations,guideSpacing)
    ]);
  }
  const clips={idle:makeClip('idle'),walk:makeClip('walk',gaits.walk),run:makeClip('run',gaits.run)};
  hips.position.copy(ground);
  for(const [index,bone] of boneList.entries())bone.quaternion.copy(rest[index]);
  hips.updateWorldMatrix(true,true);
  return clips;
}
