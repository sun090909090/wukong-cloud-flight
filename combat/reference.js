import * as T from 'three';

// Timing from the archived 视频+1 comparison.
const sourceTime=[0,.875,1.125,1.25,1.30,1.375,1.50,1.55,1.583,1.667,2.625,2.833,2.967,3.083,3.167,3.25,3.333,3.46,3.625,4.875];
const gameTime=[0,.06,.145,.20,.233,.28,.335,.397,.435,.51,.65,.70,.727,.751,.775,.80,.825,.86,.92,1.04];
const torso=['Spine','Spine1','Spine2','Neck','Head'];

// Bake once on load. The normal action mixer then owns the entire playable clip.
export function addCapturedSweep(clip,reference,bones) {
  const donor=reference.scene, source=reference.animations[0];
  const sampler=new T.AnimationMixer(donor);
  sampler.clipAction(source).play();
  const parts=torso.map(name=>{
    const bone=bones[name],track=clip.tracks.find(t=>t.name===bone.name+'.quaternion');
    return {name,track,authored:track.createInterpolant(),donor:donor.getObjectByName(bone.name),values:[]};
  });
  const hips=clip.tracks.find(t=>t.name===bones.Hips.name+'.quaternion').createInterpolant();
  const times=[],q=new T.Quaternion(),target=new T.Quaternion();
  const samples=Array.from(source.tracks[0].times).filter(t=>t<sourceTime.at(-1));
  samples.push(sourceTime.at(-1));
  for(const t of samples){
    const segment=sourceTime.findIndex(end=>end>=t);
    const at=segment===0?0:T.MathUtils.mapLinear(t,sourceTime[segment-1],sourceTime[segment],gameTime[segment-1],gameTime[segment]);
    const weight=T.MathUtils.smoothstep(at,.22,.48)*(1-T.MathUtils.smoothstep(at,.76,1.04));
    times.push(at);sampler.setTime(t);
    for(const part of parts){
      if(part.name==='Spine'){
        target.fromArray(hips.evaluate(at)).invert().multiply(part.donor.getWorldQuaternion(q));
      }else target.copy(part.donor.quaternion);
      // Keep the swing's authored timing. The donor only adds small torso accents.
      q.fromArray(part.authored.evaluate(at)).rotateTowards(target,.09*weight).toArray(part.values,part.values.length);
    }
  }
  for(const t of [...new Set(parts.flatMap(p=>Array.from(p.track.times)))].filter(t=>t>1.04).sort((a,b)=>a-b)){
    times.push(t);
    for(const p of parts)p.values.push(...p.authored.evaluate(t));
  }
  sampler.stopAllAction();sampler.uncacheRoot(donor);
  const replaced=new Set(parts.map(p=>p.track));
  clip.tracks=clip.tracks.filter(t=>!replaced.has(t));
  for(const p of parts)clip.tracks.push(new T.QuaternionKeyframeTrack(p.track.name,times,p.values));
}
