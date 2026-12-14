import * as T from 'three';
import {moves} from './moves.js';

export const importedHeavy={
  ...moves.HeavyAttack,label:'踏步下砸',duration:52/30,
  phases:[.64,.91,1.30],hits:[[.64,.91]],cancel:[1.30,52/30],
  advance:{distance:.34,window:[.28,.83]},
  keys:[
    [0,[-67,-38,-.31,.90,.21,-8,.04,3]],
    [.32,[-64,20,-.21,1.10,.37,-15,.08,8]],
    [.54,[-38,63,-.12,1.35,.29,-20,.04,4]],
    [.68,[-10,17,-.11,1.23,.45,-6,.08,12]],
    [.81,[29,-26,-.06,.94,.45,22,.13,17]],
    [1.04,[37,-20,-.08,.88,.36,25,.13,18]],
    [1.36,[-24,-19,-.17,.92,.29,0,.08,8]],
    [52/30,[-67,-38,-.31,.90,.21,-8,.04,3]]
  ],
  grips:[[0,.26,.45,0],[.26,.31,.19,.60],[.49,.34,.14,1],
    [1.05,.34,.14,1],[1.38,.28,.32,.35],[52/30,.26,.45,0]]
};
export const heavyOptions={url:'./combat/wukong-heavy-motion.json',bake:bakeHeavy};

function bakeHeavy(data,bones,clip,idle){
  const root=bones.Hips;
  function depth(bone){
    let levels=0;
    for(let parent=bone.parent;parent?.isBone;parent=parent.parent)levels++;
    return levels;
  }
  const parts=Object.entries(bones).filter(([name])=>data.frames[0].q[name])
    .sort((a,b)=>depth(a[1])-depth(b[1]));
  const rest=new Map(parts.map(([,bone])=>[bone,bone.getWorldQuaternion(new T.Quaternion())]));
  const neutral=new Map(idle.tracks.map(track=>[track.name,Array.from(track.createInterpolant().evaluate(0))]));
  const bindPosition=root.position.clone();
  const times=[],positions=[],outputs=parts.map(()=>[]);
  const ease=T.MathUtils.smoothstep;
  for(let frame=0;frame<data.frames.length;frame++){
    const t=frame/data.fps,{q,root:motion}=data.frames[frame];
    const weight=ease(t,0,.18)*(1-ease(t,1.28,importedHeavy.duration));
    times.push(t);
    root.position.copy(bindPosition);
    root.position.x+=motion[0]*.55;
    root.position.y+=motion[1]-.065;
    root.position.lerp(new T.Vector3().fromArray(neutral.get(root.name+'.position')),1-weight);
    root.position.toArray(positions,positions.length);
    for(const [index,[name,bone]] of parts.entries()){
      const world=new T.Quaternion().fromArray(q[name]).multiply(rest.get(bone));
      bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world));
      bone.quaternion.slerp(new T.Quaternion().fromArray(neutral.get(bone.name+'.quaternion')),1-weight).normalize();
      bone.quaternion.toArray(outputs[index],outputs[index].length);
    }
  }
  const tracks=parts.map(([,bone],i)=>new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,outputs[i]));
  tracks.push(new T.VectorKeyframeTrack(root.name+'.position',times,positions));
  const replaced=new Set(tracks.map(track=>track.name));
  return new T.AnimationClip(clip.name,clip.duration,[...clip.tracks.filter(track=>!replaced.has(track.name)),...tracks]);
}
