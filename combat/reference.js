import * as T from 'three';

// Timing from the archived 视频+1 comparison.
const sourceTime=[0,.875,1.125,1.25,1.30,1.375,1.50,1.55,1.583,1.667,2.625,2.833,2.967,3.083,3.167,3.25,3.333,3.46,3.625,4.875];
const gameTime=[0,.06,.145,.20,.233,.28,.335,.397,.435,.51,.65,.70,.727,.751,.775,.80,.825,.86,.92,1.04];
const torso=['Spine','Spine1','Spine2','LeftShoulder','RightShoulder','Neck','Head'];

// Bake once on load. The normal action mixer then owns the entire playable clip.
export function addCapturedSweep(clip,reference,bones,arms) {
  const donor=reference.scene, source=reference.animations[0];
  const sampler=new T.AnimationMixer(donor);
  sampler.clipAction(source).play();
  const parts=torso.map(name=>{
    const bone=bones[name],track=clip.tracks.find(t=>t.name===bone.name+'.quaternion');
    return {name,track,authored:track.createInterpolant(),donor:donor.getObjectByName(bone.name),values:[]};
  });
  const hips=clip.tracks.find(t=>t.name===bones.Hips.name+'.quaternion').createInterpolant();
  const elbows=arms.map(arm=>({
    arm,upper:donor.getObjectByName(arm.top.name),elbow:donor.getObjectByName(arm.mid.name),
    wrist:donor.getObjectByName(arm.end.name),values:[]
  }));
  const times=[],q=new T.Quaternion(),target=new T.Quaternion();
  const shoulder=new T.Vector3(),along=new T.Vector3(),bend=new T.Vector3(),hint=new T.Vector3();
  for(let i=0;i<source.tracks[0].times.length;i++){
    const t=source.tracks[0].times[i];
    if(t>sourceTime.at(-1))break;
    const segment=sourceTime.findIndex(end=>end>=t);
    const at=segment===0?0:T.MathUtils.mapLinear(t,sourceTime[segment-1],sourceTime[segment],gameTime[segment-1],gameTime[segment]);
    const weight=T.MathUtils.smoothstep(at,.16,.31)*(1-T.MathUtils.smoothstep(at,.78,1.04));
    times.push(at);sampler.setTime(t);
    for(const part of parts){
      if(part.name==='Spine'){
        // Keep authored hips and planted legs; bring the captured chest into their frame.
        target.fromArray(hips.evaluate(at)).invert().multiply(part.donor.getWorldQuaternion(q));
      }else target.copy(part.donor.quaternion);
      q.fromArray(part.authored.evaluate(at)).slerp(target,weight*(part.name.startsWith('Spine')?.32:.64)).toArray(part.values,part.values.length);
    }
    for(const e of elbows){
      e.upper.getWorldPosition(shoulder);
      along.subVectors(e.wrist.getWorldPosition(along),shoulder).normalize();
      bend.subVectors(e.elbow.getWorldPosition(bend),shoulder);
      bend.addScaledVector(along,-bend.dot(along));
      hint.copy(e.arm.poleCue.position);
      // Near full extension the measured elbow plane becomes ill-conditioned.
      const confidence=T.MathUtils.smoothstep(bend.length(),.015,.075);
      hint.lerp(bend.normalize(),.45*weight*confidence).normalize().toArray(e.values,e.values.length);
    }
  }
  sampler.stopAllAction();sampler.uncacheRoot(donor);
  const replaced=new Set(parts.map(p=>p.track));
  clip.tracks=clip.tracks.filter(t=>!replaced.has(t));
  for(const p of parts)clip.tracks.push(new T.QuaternionKeyframeTrack(p.track.name,times,p.values));
  for(const e of elbows)clip.tracks.push(new T.VectorKeyframeTrack(e.arm.poleCue.name+'.position',times,e.values));
}
