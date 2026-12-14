import * as T from 'three';
import {capsuleContact} from './contact.js';
import {sequenceMoves} from './staff-sequence.js';

const duration=5.12;
export const mocapMoves={...sequenceMoves,
  Attack1:{...sequenceMoves.Attack1,label:'棍术动捕 · 连续三击',duration,
    hits:[[.72,1.32],[2.02,2.73],[3.72,4.42]],cancel:[4.55,duration],phases:[.72,4.42,4.75]}
};

const names='Hips LeftUpLeg RightUpLeg Spine LeftLeg RightLeg Spine1 LeftFoot RightFoot Spine2 LeftToeBase RightToeBase Neck LeftShoulder RightShoulder Head LeftArm RightArm LeftForeArm RightForeArm LeftHand RightHand'.split(' ');
const bodyCapsules=[[0,9,.18],[9,15,.15],[1,4,.10],[2,5,.10],[4,7,.075],[5,8,.075]];
const up=new T.Vector3(0,1,0),forward=new T.Vector3(0,0,1);
const v=()=>new T.Vector3(),q=()=>new T.Quaternion(),world=b=>b.getWorldPosition(v());
const ease=T.MathUtils.smoothstep;

export function bakeStaffMocap(data,rig,standing=false){
  const clipDuration=standing?(data.rotations.length-1)/data.fps:duration;
  const {bones,model,cue,shaft,grip,idle}=rig;
  const joints=names.map(name=>bones[name]);
  const rest=joints.map(b=>({local:b.quaternion.clone(),world:b.getWorldQuaternion(q())}));
  const hip=bones.Hips,restHip=hip.position.clone();
  const idleTracks=new Map(idle.tracks.map(track=>[track.name,track.createInterpolant().evaluate(0).slice()]));
  const idleAt=(object,property)=>idleTracks.get(object.name+'.'+property);
  const idleCenter=v().fromArray(idleAt(cue,'position'));
  const idleDirection=q().fromArray(idleAt(shaft,'quaternion'));
  const idleHip=v().fromArray(idleAt(hip,'position'));
  const idleGrip=v().fromArray(idleAt(grip,'position'));
  const neutralFloor=Math.min(world(bones.LeftFoot).y,world(bones.RightFoot).y);
  const times=[],rotations=joints.map(()=>[]),positions=[],grips=[],centers=[],shafts=[];
  const samples=[],cape=[],check=v();
  let silkTurn=0;
  let lastAxis,lastHeading;
  const frames=Math.ceil(clipDuration*60);
  for(let i=0;i<=frames;i++){
    const time=Math.min(i/60,clipDuration);
    const slowing=T.MathUtils.clamp((time-4.30)/.20,0,1);
    const sourceTime=standing?time:Math.min(time,4.50)-.10*slowing*slowing;
    const source=Math.min(sourceTime*data.fps,data.rotations.length-1);
    const sample=Math.floor(source),fraction=source-sample,next=Math.min(data.rotations.length-1,sample+1);
    const weight=standing?ease(time,0,.24)*(1-ease(time,3.83,clipDuration)):ease(time,0,.36)*(1-ease(time,4.52,duration));
    const travel=v().fromArray(data.translation[sample]).lerp(v().fromArray(data.translation[next]),fraction);
    // Keep the weight transfer and limit the arena travel to one step.
    const step=.22*ease(time,.21,1.12)*(1-ease(time,1.30,2.01));
    if(standing)travel.y=0;
    else travel.set(travel.x*.24,0,travel.z*.32+step);
    hip.position.copy(restHip).add(travel);
    joints.forEach((bone,index)=>{
      const global=q().fromArray(data.rotations[sample][index]).slerp(q().fromArray(data.rotations[next][index]),fraction);
      bone.quaternion.copy(bone.parent.getWorldQuaternion(q()).invert()).multiply(global).multiply(rest[index].world);
    });
    const ankleFloor=Math.min(world(bones.LeftFoot).y,world(bones.RightFoot).y);
    hip.position.y+=neutralFloor-ankleFloor;
    const pts=joints.map(world);
    hip.position.lerp(idleHip,1-weight);
    joints.forEach((bone,index)=>bone.quaternion.slerp(q().fromArray(idleAt(bone,'quaternion')),1-weight).normalize().toArray(rotations[index],rotations[index].length));
    hip.position.toArray(positions,positions.length);
    const r=pts[21],l=pts[20];
    const shoulders=pts[16].clone().sub(pts[17]);shoulders.y=0;shoulders.normalize();
    const chestFront=shoulders.clone().cross(up);
    const mid=pts[16].clone().lerp(pts[17],.5);
    const axis=r.clone().sub(l);
    const gap=T.MathUtils.clamp(axis.length(),.26,.39);
    if(axis.lengthSq()>.008)axis.normalize();else axis.copy(lastAxis??shoulders);
    if(lastAxis)axis.lerp(lastAxis,standing?.32:.65).normalize();
    lastAxis=axis.clone();
    const center=r.clone().lerp(l,.5),offset=center.clone().sub(mid);
    const depth=offset.dot(chestFront);
    center.addScaledVector(chestFront,Math.max(0,.26+Math.abs(axis.dot(chestFront))*.16-depth));
    const x=offset.dot(shoulders);
    center.addScaledVector(shoulders,T.MathUtils.clamp(x,-.20,.20)-x);
    // Retain the original sweep plane and move the grip out of the armour.
    for(let pass=0;pass<7;pass++){
      const start=center.clone().addScaledVector(axis,-.63),end=center.clone().addScaledVector(axis,1.25);
      const penetration=Math.max(...bodyCapsules.map(([j,k,radius])=>radius+.042-Math.sqrt(capsuleContact(start,end,pts[j],pts[k],check))));
      if(penetration<=0)break;
      center.addScaledVector(chestFront,Math.min(.04,penetration+.001));
    }
    center.y+=Math.max(0,.16-Math.min(center.y-.63*axis.y,center.y+1.25*axis.y));
    // A staff frame with roll defined by horizontal heading keeps the
    // wrist solver away from the 180-degree shortest-rotation ambiguity.
    let heading=Math.atan2(axis.x,axis.z);
    if(lastHeading!==undefined)heading=lastHeading+Math.atan2(Math.sin(heading-lastHeading),Math.cos(heading-lastHeading));
    lastHeading=heading;
    const pitch=-Math.asin(T.MathUtils.clamp(axis.y,-1,1));
    samples.push({time,center,heading,pitch,gap,weight});
  }
  // Restore the bind pose for other actions.
  joints.forEach((bone,i)=>bone.quaternion.copy(rest[i].local));
  hip.position.copy(restHip);
  for(let i=0;i<samples.length;i++){
    const {time,weight}=samples[i],radius=standing?2:12;
    const center=v();
    let count=0,gap=0,heading=0,pitch=0;
    for(let j=-radius;j<=radius;j++){
      const s=samples[T.MathUtils.clamp(i+j,0,samples.length-1)];
      const w=radius+1-Math.abs(j);
      center.addScaledVector(s.center,w);
      heading+=s.heading*w;
      pitch+=s.pitch*w;
      gap+=s.gap*w;count+=w;
    }
    const direction=q().setFromEuler(new T.Euler(pitch/count,heading/count,0,'YXZ'));
    center.divideScalar(count).lerp(idleCenter,1-weight);
    const fitted=idleDirection.clone().slerp(direction,weight);
    const current=forward.clone().applyQuaternion(fitted);
    const safeHeight=Math.max(0,center.y-.25);
    const vertical=T.MathUtils.clamp(current.y,-Math.min(.99,safeHeight/1.25),Math.min(.99,safeHeight/.63));
    const horizontal=v().set(current.x,0,current.z);
    if(horizontal.lengthSq()<.00001)horizontal.copy(forward);
    const allowed=horizontal.normalize().multiplyScalar(Math.sqrt(1-vertical*vertical));
    allowed.y=vertical;
    q().setFromUnitVectors(current,allowed).multiply(fitted).toArray(shafts,shafts.length);
    idleGrip.clone().lerp(v().set(gap/count,.13,1),weight).toArray(grips,grips.length);
    center.toArray(centers,centers.length);
    const angularSpeed=i?(samples[i].heading-samples[i-1].heading)*60:0;
    silkTurn=T.MathUtils.damp(silkTurn,T.MathUtils.clamp(-angularSpeed*.14,-1.25,1.25),7,1/60);
    cape.push(silkTurn*weight,Math.abs(silkTurn)*weight*.29,0);
    times.push(time);
  }
  return new T.AnimationClip('Attack1',clipDuration,[
    ...joints.map((b,i)=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,rotations[i])),
    new T.VectorKeyframeTrack(hip.name+'.position',times,positions),
    new T.VectorKeyframeTrack(cue.name+'.position',times,centers),
    new T.QuaternionKeyframeTrack(shaft.name+'.quaternion',times,shafts),
    new T.VectorKeyframeTrack(grip.name+'.position',times,grips),
    new T.VectorKeyframeTrack('FreeWristSwing.position',[0,clipDuration],[0,0,0,0,0,0]),
    new T.VectorKeyframeTrack('CapeMotion.position',times,cape)
  ]);
}

export const mocapRig={moves:mocapMoves,daytimeCape:true,staffMocap:{url:'./combat/staff-495.json',bake:bakeStaffMocap}};
