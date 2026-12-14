import * as T from 'three';
import {previewMoves} from './sweep-preview.js';

// Sword_Regular_Combo from Quaternius Universal Animation Library 2 Standard
// https://quaternius.com/packs/universalanimationlibrary2.html (CC0 1.0).
const comboDuration=3;
const carry=previewMoves.Idle;
export const libraryMoves={
  ...previewMoves,
  Idle:{...carry,grips:carry.grips.map(([t])=>[t,-.34,.14,1]),keys:carry.keys.map(([time,row])=>{
    const pose=row.slice();
    pose[0]=54;pose[1]=34;pose[2]=-.14;pose[3]=1.03;pose[4]=.37;
    return [time,pose];
  })},
  Attack1:{
    ...previewMoves.Attack1,label:'动作库 · 连续三击',duration:comboDuration,
    phases:[.20,1.74,2.56],hits:[[.14,.47],[.53,.95],[1.08,1.74]],
    trail:null,chain:null,cancel:[2.35,comboDuration]
  }
};

const jointMap={
  Hips:'pelvis',Spine:'spine_01',Spine1:'spine_02',Spine2:'spine_03',Neck:'neck_01',Head:'Head',
  LeftShoulder:'clavicle_l',LeftArm:'upperarm_l',LeftForeArm:'lowerarm_l',LeftHand:'hand_l',
  RightShoulder:'clavicle_r',RightArm:'upperarm_r',RightForeArm:'lowerarm_r',RightHand:'hand_r',
  LeftUpLeg:'thigh_l',LeftLeg:'calf_l',LeftFoot:'foot_l',LeftToeBase:'ball_l',
  RightUpLeg:'thigh_r',RightLeg:'calf_r',RightFoot:'foot_r',RightToeBase:'ball_r'
};

// Sample the donor on its own clock. The body, including root travel, is never
// retimed. Only the shoe-floor offset and the two staff grips are fitted.
export function retargetLibraryCombo(reference,bones,{model,cue,shaft,grip,arms,idle,fitStaffFloor,readyTime=0}){
  const V=()=>new T.Vector3(),Q=()=>new T.Quaternion(),front=V().set(0,0,1);
  const donor=reference.scene,src=n=>donor.getObjectByName(n),wp=b=>b.getWorldPosition(V());
  const dir=wp(src('ball_l')).sub(wp(src('foot_l')));dir.y=0;
  const align=Q().setFromUnitVectors(dir.normalize(),front),undo=align.clone().invert();
  const parts=Object.entries(jointMap).map(([key,n])=>{
    const b=bones[key],d=src(n);
    return {b,d,rest:b.quaternion.clone(),target:b.getWorldQuaternion(Q()),inv:d.getWorldQuaternion(Q()).invert(),values:[]};
  });
  const hips=bones.Hips,restHip=hips.position.clone(),srcRest=wp(src('pelvis'));
  const ratio=wp(hips).y/srcRest.y;
  const mesh=model.getObjectByProperty('isSkinnedMesh',true);
  // Extremal boot points in ankle space. Scan directions, so the support
  // height also follows the toe/heel during rotation.
  const soles=['RightFoot','LeftFoot'].map(key=>{
    const bone=bones[key],g=mesh.geometry.attributes,points=[];
    for(let i=0;i<g.position.count;i++){
      let w=0;
      for(let k=0;k<4;k++){
        const name=mesh.skeleton.bones[g.skinIndex.getComponent(i,k)].name;
        if(name.includes(key)||name.includes(key.replace('Foot','Toe')))w+=g.skinWeight.getComponent(i,k);
      }
      if(w>.5)points.push(bone.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i,V()))));
    }
    const hull=new Set();
    for(let a=0;a<24;a++)for(let b=0;b<=12;b++){
      const u=Math.PI*2*a/24,v=Math.PI*b/12;
      const n=V().set(Math.cos(u)*Math.sin(v),Math.cos(v),Math.sin(u)*Math.sin(v));
      let h=-Infinity,best;for(const p of points){const d=p.dot(n);if(d>h){h=d;best=p;}}
      if(best)hull.add(best);
    }
    return {bone,points:[...hull]};
  });
  const idleMap=new Map(idle.tracks.map(tr=>[tr.name,tr.createInterpolant().evaluate(0).slice()]));
  const idleAt=(b,field)=>idleMap.get(b.name+'.'+field);
  const idleH=V().fromArray(idleAt(hips,'position')),idleC=V().fromArray(idleAt(cue,'position'));
  const idleA=Q().fromArray(idleAt(shaft,'quaternion')),idleG=V().fromArray(idleAt(grip,'position'));
  const poles=arms.map(a=>a.poleCue.position.clone());
  const clip=reference.animations.find(c=>c.name==='Sword_Regular_Combo');
  const mixer=new T.AnimationMixer(donor),action=mixer.clipAction(clip).setLoop(T.LoopOnce,1);
  action.clampWhenFinished=true;action.play();
  const times=[],hp=[],cp=[],aq=[],gv=[],pv=[[],[]],push=(a,v)=>v.toArray(a,a.length);
  const q=Q(),par=Q(),tmp=V(),s=T.MathUtils.smoothstep;
  const groundRef=Math.min(...['foot_r','foot_l','ball_r','ball_l'].map(n=>wp(src(n)).y));
  for(let i=0;i<=Math.round(clip.duration*60);i++){
    const t=i/60,w=s(t,0,.105)*(1-s(t,2.60,3));
    times.push(t+readyTime);action.time=t;mixer.update(0);
    hips.position.copy(restHip).add(wp(src('pelvis')).sub(srcRest).applyQuaternion(align).multiplyScalar(ratio)).lerp(idleH,1-w);
    for(const p of parts){
      p.d.getWorldQuaternion(q).premultiply(align).multiply(p.inv).multiply(undo).multiply(p.target);
      p.b.parent.getWorldQuaternion(par);
      p.b.quaternion.copy(par.invert().multiply(q)).slerp(q.fromArray(idleAt(p.b,'quaternion')),1-w);
    }
    let low=Infinity;
    for(const {bone,points} of soles){bone.updateWorldMatrix(true,false);for(const p of points)low=Math.min(low,tmp.copy(p).applyMatrix4(bone.matrixWorld).y);}
    const air=Math.max(0,Math.min(...['foot_r','foot_l','ball_r','ball_l'].map(n=>wp(src(n)).y))-groundRef)*ratio;
    hips.position.y+=(air-low)*w+.008*s(t,0,.03)*(1-s(t,2.96,3));

    push(hp,hips.position);
    const R=wp(bones.RightArm),L=wp(bones.LeftArm),mid=R.clone().lerp(L,.5);
    const across=L.clone().sub(R);across.y=0;across.normalize();
    const facing=across.clone().cross(V().set(0,1,0));
    for(const p of parts)push(p.values,p.b.quaternion);
    // Signed spacing places the right grip on the short-end side and the
    // left grip farther along the plain shaft. Change the grip centre with
    // the turn so the hands travel together without crossing or swapping.
    const hold=s(t,.014,.145)*(1-s(t,2.44,2.93));
    const lift=s(t,.52,.88),crest=s(t,1.02,1.28),drop=s(t,1.28,1.65);
    const rotate=s(t,.13,.41);
    const pitch=.46-.50*rotate+.54*lift+.20*crest-.85*drop;
    const forward=.18+.14*rotate-.35*lift+.19*drop+.32*lift*(1-crest);
    const axis=across.clone().addScaledVector(facing,forward).normalize()
      .multiplyScalar(Math.cos(pitch));axis.y=Math.sin(pitch);
    const c=mid.clone().addScaledVector(facing,.42+.015*rotate)
      .addScaledVector(across,-.038+.075*rotate-.10*lift+.052*drop);
    c.y=Math.max(mid.y-.20+.08*lift+.12*crest-.23*drop,
      Math.max(wp(bones.RightLeg).y,wp(bones.LeftLeg).y)+.24);
    cue.position.copy(idleC).lerp(model.worldToLocal(c),w);
    shaft.quaternion.copy(idleA).slerp(q.setFromUnitVectors(front,axis),w);
    grip.position.copy(idleG).lerp(tmp.set(-(.39-.042*lift+.057*drop),.115,1),hold);
    arms.forEach((arm,j)=>{
      tmp.copy(across).multiplyScalar(arm.side*(j?.62:.25)).addScaledVector(facing,j?-.36:-.82);tmp.y=-.72;
      arm.poleCue.position.copy(poles[j]).lerp(tmp.normalize(),w).normalize();push(pv[j],arm.poleCue.position);
    });
    fitStaffFloor();push(cp,cue.position);push(aq,shaft.quaternion);push(gv,grip.position);
  }
  mixer.stopAllAction();parts.forEach(p=>p.b.quaternion.copy(p.rest));hips.position.copy(restHip);
  arms.forEach((a,j)=>a.poleCue.position.copy(poles[j]));
  if(readyTime){times.unshift(0);for(const p of parts)p.values.unshift(...idleAt(p.b,'quaternion'));
    for(const [a,v] of [[hp,idleH],[cp,idleC],[aq,idleA],[gv,idleG],...pv.map((a,j)=>[a,poles[j]])])a.unshift(...v.toArray());}
  const dur=clip.duration+readyTime;
  return new T.AnimationClip('Attack1',dur,[
    ...parts.map(p=>new T.QuaternionKeyframeTrack(p.b.name+'.quaternion',times,p.values)),
    new T.VectorKeyframeTrack(hips.name+'.position',times,hp),new T.VectorKeyframeTrack(cue.name+'.position',times,cp),
    new T.QuaternionKeyframeTrack(shaft.name+'.quaternion',times,aq),new T.VectorKeyframeTrack(grip.name+'.position',times,gv),
    ...arms.map((a,j)=>new T.VectorKeyframeTrack(a.poleCue.name+'.position',times,pv[j])),
    new T.VectorKeyframeTrack('CapeMotion.position',[0,dur],[0,0,0,0,0,0])
  ]);
}
