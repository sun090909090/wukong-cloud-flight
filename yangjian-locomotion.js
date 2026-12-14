import {eclipse} from './yangjian-eclipse.js';
import * as T from 'three';
import {chain,orient,solve} from './combat/limb-ik.js';
import {gateWalkStride,runningPosture,gateRunStride} from './gate-walk.js';

export const yangjianStride=gateWalkStride*1.10;

export const duelStrides={walk:yangjianStride,run:gateRunStride,strafeR:1.48,strafeL:1.48,retreat:1.72};

export function makeYangjianWalkSource(asset){
  return {model:asset.scene.clone(true),run:runningPosture(asset.animations.find(c=>c.name==='Male_Head_Down_Charge')),clip:asset.animations.find(clip=>clip.name==='Walking')};
}

export function makeYangjianFloor(model){
  const foot=new T.Vector3(),soles=[];
  model.updateMatrixWorld(true);
  model.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    let low=Infinity;
    const heights=new Float32Array(mesh.geometry.attributes.position.count);
    for(let i=0;i<heights.length;i++){
      mesh.getVertexPosition(i,foot).applyMatrix4(mesh.matrixWorld);
      heights[i]=foot.y;
      low=Math.min(low,foot.y);
    }
    soles.push({mesh,indices:heights.reduce((ids,y,i)=>{
      if(y<low+.055)ids.push(i);
      return ids;
    },[])});
  });
  const height=()=>{
    let low=Infinity;
    for(const {mesh,indices} of soles){
      for(const i of indices){
        mesh.getVertexPosition(i,foot).applyMatrix4(mesh.matrixWorld);
        low=Math.min(low,foot.y);
      }
    }
    return low;
  };
  const restHeight=height();
  return hips=>{
    model.updateMatrixWorld(true);
    const delta=restHeight-height();
    if(Math.abs(delta)<.00001||!Number.isFinite(delta))return;
    const localCorrection=foot.set(0,delta,0).applyMatrix3(
      parentInverse.setFromMatrix4(parentMatrix.copy(hips.parent.matrixWorld).invert()));
    hips.position.add(localCorrection);
  };
}

const parentMatrix=new T.Matrix4(),parentInverse=new T.Matrix3();

export function bakeYangjianLocomotion(model,bones,names,idle,walking,pose,ground){
  const donor=walking.model,sourceBones=new Map();
  donor.traverse(node=>{if(node.isBone)sourceBones.set(node.name.replace(/^mixamorig:?/,''),node)});
  const axes=(rig,a,b)=>rig.get(a).getWorldPosition(new T.Vector3()).sub(rig.get(b).getWorldPosition(new T.Vector3()));
  const vertical=new T.Vector3(0,1,0);
  const sourceForward=axes(sourceBones,'LeftUpLeg','RightUpLeg').setY(0).cross(vertical).normalize();
  const targetForward=axes(bones,'LeftUpLeg','RightUpLeg').setY(0).cross(vertical).normalize();
  const align=new T.Quaternion().setFromUnitVectors(sourceForward,targetForward),unalign=align.clone().invert();
  const rotation=new T.Quaternion(),parent=new T.Quaternion(),world=new T.Quaternion();
  const hips=bones.get('Hips'),sourceHips=sourceBones.get('Hips');
  const bind=names.map(name=>{
    const bone=bones.get(name),source=sourceBones.get(name);
    return {bone,source,rest:bone.quaternion.clone(),world:bone.getWorldQuaternion(new T.Quaternion()),
      inverse:source.getWorldQuaternion(new T.Quaternion()).invert()};
  });
  const rest=hips.position.clone(),root=new T.Vector3(),start=new T.Vector3();
  const rightFoot=bones.get('RightFoot');
  const lowerBody=bind.filter(({bone})=>bone===hips||/Leg|Foot|ToeBase/.test(bone.name));
  const restPose=new Map(bind.map(entry=>[entry.bone,entry]));
  const angles=new T.Euler(0,0,0,'YXZ');
  function tilt(name,pitch,yaw,roll){
    const bone=bones.get(name);
    rotation.setFromEuler(angles.set(pitch,yaw,roll)).multiply(restPose.get(bone).world);
    orient(bone,rotation);
  }
  // Build the rib cage relative to the character's own neutral pose.
  // The donor's head-down charge has a fixed shrug and a leftward twist.
  function upperBody(bend,twist,bank,drive,load){
    tilt('Spine',bend*.86,twist*.36,bank*.52);
    tilt('Spine1',bend,twist*.71,bank*.84);
    tilt('Spine2',bend*.61,twist,bank);
    for(const side of ['Left','Right']){
      const shoulder=bones.get(side+'Shoulder');
      shoulder.quaternion.copy(restPose.get(shoulder).rest);
    }
    tilt('Neck',.08+.24*bend,twist*.35,bank*.47);
    tilt('Head',.082+.024*load,-.04*drive,bank*.24);
  }
  const idleTracks=new Map(idle.tracks.map(track=>[track.name,track.createInterpolant()]));
  const sourceMixer=new T.AnimationMixer(donor);
  let action=sourceMixer.clipAction(walking.clip).play();
  action.paused=true;sourceMixer.update(0);start.copy(sourceHips.position);

  function bake(name,duration,apply){
    const frames=Math.ceil(duration*48),times=[],position=[],rotations=bind.map(()=>[]);
    for(let f=0;f<=frames;f++){
      const phase=f===frames?0:f/frames;
      apply(phase,phase*duration);
      ground(hips);
      // Ground correction pins even the trailing toe. Let the hips coast
      // through flight on one arc per step, with the soles as a lower bound.
      if(name==='run'){
        const flight=.5+.5*Math.cos(phase*4*Math.PI+.51);
        hips.position.y=Math.max(hips.position.y,rest.y-.131+.102*flight);
      }
      times.push(f/frames*duration);
      hips.position.toArray(position,position.length);
      for(const [i,{bone}] of bind.entries())bone.quaternion.toArray(rotations[i],rotations[i].length);
    }
    return new T.AnimationClip(name,duration,[
      ...bind.map(({bone},i)=>new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,rotations[i])),
      new T.VectorKeyframeTrack(hips.name+'.position',times,position)
    ]);
  }

  const standing=bake('idle',idle.duration,(phase,time)=>{
    hips.position.fromArray(idleTracks.get(hips.name+'.position').evaluate(time));
    for(const {bone,rest} of bind){
      const track=idleTracks.get(bone.name+'.quaternion');
      // Keep the native breathing cycle on a narrower, more upright stance.
      if(track)bone.quaternion.fromArray(track.evaluate(time)).slerp(rest,.60);
      else bone.quaternion.copy(rest);
    }
    const breath=Math.sin(2*Math.PI*phase);
    bones.get('Spine').rotateX(-.034*breath);
    bones.get('Spine1').rotateY(.046*breath);
    bones.get('Neck').rotateY(-.036*breath);
    // Relax the carrying shoulder and square the trailing boot, preserving
    // the stagger and the original contact height through the breath.
    bones.get('Spine2').rotateZ(.04);
    bones.get('Neck').rotateZ(-.03);
    rightFoot.getWorldQuaternion(world);
    orient(rightFoot,world.premultiply(rotation.setFromAxisAngle(vertical,.42)));
    pose.carry(phase,0,breath);
  });
  function travel(phase,time,run=false){
    action.time=time;sourceMixer.update(0);
    root.subVectors(sourceHips.position,start);
    hips.position.copy(rest);
    hips.position.x+=root.x*.80;
    hips.position.y+=root.y*.88;
    for(const {bone,source,world:restWorld,inverse} of lowerBody){
      // Take the source movement as a world-space delta so neither character's
      // different bind angles nor arm proportions leak into the gait.
      source.getWorldQuaternion(world);
      rotation.copy(align).multiply(world).multiply(inverse).multiply(unalign).multiply(restWorld);
      bone.parent.getWorldQuaternion(parent).invert();
      bone.quaternion.copy(parent.multiply(rotation)).normalize();
    }
    // Right knee leads near two thirds of both source cycles. Shift the
    // shoulder before the wrist instead of clamping the ankle separation.
    const t=phase*2*Math.PI-4.22;
    const drive=Math.cos(t),lag=Math.sin(t),load=Math.cos(2*t-.94);
    if(run){
      upperBody(.618+.054*load,-.087-.326*Math.cos(t+.32),.071*Math.sin(t+.75),drive,load);
      pose.stride(drive,lag,load);
    }else{
      upperBody(.32+.025*load,-.085-.195*Math.cos(t+.23),.049*Math.sin(t+.75),drive,load);
      pose.carry(phase,drive,0,0,freeSwing.set(-.054*drive,.052+.047*drive,.049+.039*drive));
    }
  }
  const freeSwing=new T.Vector3();
  const walk=bake('walk',walking.clip.duration,travel);
  action.stop();
  action=sourceMixer.clipAction(walking.run).play();
  action.paused=true;sourceMixer.update(0);start.copy(sourceHips.position);
  const run=bake('run',walking.run.duration,(phase,time)=>travel(phase,time,true));
  // Mirror the existing closed fingers, softened into a loose fist.
  for(const track of idle.tracks){
    if(!/RightHand(?:Middle|Thumb)[123]\.quaternion$/.test(track.name))continue;
    const key=track.name.replace('RightHand','LeftHand');
    const finger=bones.get(key.split('.')[0].replace(/^mixamorig:?/,''));
    const curled=new T.Quaternion().fromArray(track.values);
    curled.y*=-1;curled.z*=-1;
    const relaxed=finger.quaternion.clone().slerp(curled,.8);
    run.tracks.push(new T.QuaternionKeyframeTrack(key,[0],relaxed.toArray()));
  }
  sourceMixer.stopAllAction();

  // Slide the support ankle against root travel, then recover it on a
  // shallow arc. Both feet keep pointing into the duel on lateral steps.
  const base=new Map(standing.tracks.map(t=>[t.name,t.values]));
  const legs=['Left','Right'].map(side=>chain(...['UpLeg','Leg','Foot'].map(k=>bones.get(side+k))));
  const point=new T.Vector3(),sole=new T.Quaternion(),pole=new T.Vector3();
  const ease=T.MathUtils.smoothstep;
  function stance(){
    hips.position.fromArray(base.get(hips.name+'.position'));
    for(const {bone} of bind)bone.quaternion.fromArray(base.get(bone.name+'.quaternion'));
  }
  function crouch(amount){
    for(const leg of legs){
      leg.top.rotateX(-amount);leg.mid.rotateX(2*amount);leg.end.rotateX(-amount);
    }
  }
  function crossStep(name,side){
    return bake(name,.86,phase=>{
      stance();
      const sway=Math.sin(phase*Math.PI*2);
      const rock=Math.sin(phase*2*Math.PI-.40);
      const load=Math.cos(phase*4*Math.PI);
      crouch(.36+.065*load);
      hips.rotateY(.19*side+.15*rock);
      upperBody(.345+.031*load,-.10+.09*side-.13*sway,-.058*side+.048*rock,sway,load);
      model.updateMatrixWorld(true);
      for(let i=0;i<2;i++){
        const leg=legs[i],t=(phase+.5*i)%1;
        const u=Math.max(0,t*2-1),lift=Math.sin(u*Math.PI);
        const reach=(.25-t+ease(u,0,1))*duelStrides[name]/1.55;
        leg.end.getWorldPosition(point);leg.end.getWorldQuaternion(sole);
        if(side)point.x=(i?-1:1)*.237+reach*side*.71;
        else point.z-=reach;
        point.y+=.096*lift;
        pole.set(i?-.23:.23,0,1);
        solve(leg,point,pole,1);orient(leg.end,sole);
      }
      pose.carry(phase,.73*sway,0,0,freeSwing.set(.03-.054*side*rock,.09+.038*rock,.108+.036*sway));
    });
  }
  const strafeR=crossStep('strafeR',1),strafeL=crossStep('strafeL',-1),retreat=crossStep('retreat',0);
  const freeArm=new T.Vector3();
  function gesture(name,duration,apply){
    return bake(name,duration,(phase,t)=>{
      stance();freeArm.set(0,0,0);
      const swing=apply(t);
      pose.carry(phase,.36*Math.sin(phase*Math.PI*2),0,swing,freeArm);
    });
  }
  function evade(sign){
    return gesture(sign>0?'slipR':'slipL',.52,t=>{
      const weight=ease(t,0,.14)*(1-ease(t,.28,.52));
      const twist=ease(t,.035,.18)*(1-ease(t,.29,.52));
      crouch(.45*weight);
      hips.rotateY(sign*.5*weight);
      bones.get('Spine').rotateZ(-sign*.28*twist);
      bones.get('Spine1').rotateX(.28*twist);
      bones.get('Neck').rotateY(-sign*.36*twist);
      legs[sign>0?0:1].top.rotateZ(sign*.30*weight);
    });
  }
  const brake=gesture('brake',.48,t=>{
    const load=ease(t,0,.14)*(1-ease(t,.29,.48));
    crouch(.46*load);
    legs[0].top.rotateX(-.27*load);
    hips.rotateY(-.32*load);
    bones.get('Spine').rotateX(-.15*load);
    bones.get('Spine2').rotateY(.26*load);
  });
  // The sweep throws the shoulders back before the rear leg takes the
  // weight. Re-center through the knees, keeping the spear in the right hand.
  const sweepHit=gesture('sweepHit',.58,t=>{
    const impact=ease(t,0,.13)*(1-ease(t,.15,.33));
    const catchStep=ease(t,.093,.26)*(1-ease(t,.35,.58));
    crouch(.36*catchStep+.13*impact);
    hips.rotateY(-.31*impact);
    bones.get('Spine').rotateX(-.43*impact+.21*catchStep);
    bones.get('Spine1').rotateY(-.31*impact+.12*catchStep);
    bones.get('Spine2').rotateZ(.29*impact-.17*catchStep);
    bones.get('Neck').rotateX(-.21*impact+.17*catchStep);
    legs[0].top.rotateX(-.28*catchStep);
    legs[1].top.rotateX(.34*impact-.14*catchStep);
    bones.get('LeftArm').rotateZ(.56*impact+.32*catchStep);
  });
  const broken=gesture('broken',2.4,t=>{
    const fall=ease(t,.03,.44)*(1-ease(t,1.87,2.4));
    const stagger=Math.sin(t*12)*Math.exp(-t*3);
    crouch(.64*fall);
    hips.rotateY(-.21*fall+.26*stagger);
    bones.get('Spine').rotateX(.45*fall-.29*stagger);
    bones.get('Spine2').rotateZ(.18*fall);
    bones.get('Neck').rotateX(.18*fall);
    legs[1].top.rotateX(.2*fall);
  });
  const eclipseCast=gesture('eclipse',eclipse.duration,t=>{
    const hover=ease(t,.18,1.02)*(1-ease(t,eclipse.ringHit,4.97));
    const gather=ease(t,.1,1.24)*(1-ease(t,eclipse.coreHit-.22,eclipse.coreHit));
    const release=ease(t,2.28,2.52)*(1-ease(t,2.86,3.54));
    const thunder=ease(t,3.01,4.02)*(1-ease(t,4.08,4.31));
    const land=ease(t,4.75,4.98)*(1-ease(t,5.01,eclipse.duration));
    crouch(.47*land+.27*ease(t,0,.16)*(1-ease(t,.16,.42)));
    legs[0].top.rotateX(-.68*hover);
    legs[0].mid.rotateX(.88*hover);
    legs[1].end.rotateX(.27*hover);
    hips.rotateY(.36*gather-.33*release);
    bones.get('Spine').rotateX(-.19*gather+.30*release+.41*land);
    bones.get('Neck').rotateX(.32*hover);
    freeArm.set(.14*gather+.30*thunder,.86*gather+.43*release+.73*thunder,
      .23*gather+.52*release+.19*thunder);
  });
  const awaken=gesture('awaken',1.8,t=>{
    const launch=ease(t,0,.15)*(1-ease(t,.15,.31));
    const rise=ease(t,.15,.38)*(1-ease(t,.47,.65));
    const land=ease(t,.51,.71)*(1-ease(t,.73,1.08));
    crouch(.38*launch+.29*rise+.51*land);
    legs[1].top.rotateX(-.46*rise);
    bones.get('Spine').rotateX(.28*(land+launch)-.18*rise);
    bones.get('Neck').rotateX(-.25*ease(t,.57,.95)*(1-ease(t,1.42,1.78)));
  });
  const slipR=evade(1),slipL=evade(-1);

  // A shoulder-led sidestep, a compressed burst, a low pass and an aerial
  // reversal. Plant timing below uses the same clock as the root path.
  const gestures={};
  for(const sign of [-1,1]){
    const suffix=sign>0?'R':'L',lead=legs[sign>0?0:1],trail=legs[sign>0?1:0];
    function pair(kind,duration,apply){
      const name=kind+suffix;
      gestures[name]=gesture(name,duration,t=>{
        const pulse=(a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
        return apply(pulse);
      });
    }
    pair('glide',.76,pulse=>{
      const lean=pulse(0,.21,.31,.65),look=pulse(.08,.31,.51,.76);
      crouch(.17*lean);
      hips.rotateY(.62*sign*lean);
      bones.get('Spine').rotateZ(-sign*.31*lean);
      bones.get('Spine2').rotateY(.28*sign*look);
      bones.get('Neck').rotateY(-sign*.68*look);
      lead.top.rotateZ(.31*sign*lean);
      trail.top.rotateX(.24*look);
      freeArm.set(.12,.17,.19).multiplyScalar(look);
    });
    pair('shadow',.62,pulse=>{
      const spring=pulse(0,.13,.18,.38),land=pulse(.24,.39,.44,.62);
      crouch(.53*spring+.36*land);
      hips.rotateY(sign*(.52*spring-.42*land));
      bones.get('Spine').rotateX(.37*spring+.15*land);
      bones.get('Spine1').rotateZ(sign*(.33*land-.43*spring));
      bones.get('Neck').rotateX(-.29*spring);
      lead.top.rotateZ(sign*.47*spring);
      trail.top.rotateX(.42*land);
      freeArm.set(.15,.21,.13).multiplyScalar(spring+land);
    });
    pair('cross',.94,pulse=>{
      const dip=pulse(0,.25,.51,.86),turn=pulse(.29,.59,.67,.94);
      crouch(.67*dip);
      hips.rotateY(sign*(.54*dip-.83*turn));
      bones.get('Spine').rotateX(.58*dip);
      bones.get('Spine2').rotateZ(-sign*.24*dip);
      bones.get('Neck').rotateX(-.48*dip);
      bones.get('Neck').rotateY(sign*.43*turn);
      trail.top.rotateX(.57*dip);trail.mid.rotateX(-.48*dip);
      lead.top.rotateZ(sign*.39*dip);
      freeArm.set(.19,.14,-.22).multiplyScalar(dip);
      return sign>0?dip:0;
    });
    pair('rebound',1.12,pulse=>{
      const load=pulse(0,.13,.15,.33),rise=pulse(.14,.39,.43,.71);
      const change=pulse(.36,.62,.70,.88),land=pulse(.74,.86,.90,1.12);
      crouch(.44*load+.51*land);
      hips.rotateY(sign*(.72*rise-.48*change));
      bones.get('Spine').rotateZ(sign*(.39*rise-.31*change));
      bones.get('Spine1').rotateX(.34*land+.19*change);
      bones.get('Neck').rotateY(-sign*.45*rise);
      lead.top.rotateX(-.94*rise+.33*change);lead.mid.rotateX(1.04*rise);
      trail.top.rotateX(.32*rise-.62*change);trail.mid.rotateX(.44*rise+.87*change);
      freeArm.set(.22,.38,.13).multiplyScalar(rise);
    });
  }
  const compose=gesture('compose',.86,t=>{
    const shift=ease(t,0,.33)*(1-ease(t,.52,.86));
    const sweep=ease(t,.09,.42)*(1-ease(t,.42,.81));
    hips.rotateY(-.48*shift);
    bones.get('Spine2').rotateY(-.19*shift);
    bones.get('Neck').rotateY(.54*shift);
    bones.get('Neck').rotateX(.18*shift-.28*sweep);
    legs[1].top.rotateZ(.18*shift);
    freeArm.set(.23*sweep,.27*shift,.24*(shift-sweep));
  });

  hips.position.copy(rest);
  for(const {bone,rest} of bind)bone.quaternion.copy(rest);
  model.updateMatrixWorld(true);
  return {idle:standing,walk,run,strafeR,strafeL,retreat,slipR,slipL,brake,broken,awaken,eclipse:eclipseCast,sweepHit,compose,...gestures};
}

// Ground contacts in attack time: plant, release, support side, free foot lift.
// A turn exchanges support before the second sweep. Leave flight to the clip.
const contacts={
  clinch:[[.17,.71,'Right',.085],[.71,1.26,'Left',.12],[1.26,1.75,'Right',.075],[1.77,2.28,'Left',.13]],
  glideR:[[0,.30,'Right',.14],[.34,.69,'Left',.12]],
  glideL:[[0,.30,'Left',.14],[.34,.69,'Right',.12]],
  shadowR:[[0,.14,'Right',.1],[.35,.60,'Left',.13]],
  shadowL:[[0,.14,'Left',.1],[.35,.60,'Right',.13]],
  crossR:[[0,.22,'Right',.11],[.57,.91,'Left',.16]],
  crossL:[[0,.22,'Left',.11],[.57,.91,'Right',.16]],
  reboundR:[[0,.16,'Right',.14],[.84,1.10,'Left',.07]],
  reboundL:[[0,.16,'Left',.14],[.84,1.10,'Right',.07]],
  compose:[[0,.65,'Left',.09]],
  riposte:[[.08,.65,'Right',.14]],
  slipR:[[0,.20,'Right',.16],[.25,.52,'Left',.13]],
  slipL:[[0,.20,'Left',.16],[.25,.52,'Right',.13]],
  brake:[[.02,.36,'Left',.10]],
  parry:[[.12,.66,'Right',.08],[.76,1.5,'Left',.08],[1.68,2.23,'Right',0]],
  sweepHit:[[.21,.55,'Right',0]],
  broken:[[.01,.34,'Left',.12],[.35,.7,'Right',.06]],
  awaken:[[.62,1.18,'Left',.08]],
  dash:[[.07,.33,'Left',.11],[.33,.61,'Right',.23],[.62,1.10,'Left',.19],[1.11,1.39,'Right',.09]],
  cleave:[[.09,.34,'Left',.13],[.34,.69,'Right',.19],[.70,1.10,'Left',.15],[1.11,1.45,'Right',.11]],
  palm:[[.09,.42,'Right',.18],[.43,.67,'Left',.21],[.67,1.09,'Right',.17],[1.09,1.45,'Left',.12]],
  whirl:[[.06,.30,'Left',.14],[.31,.60,'Right',.19],[.60,1.12,'Left',.17],
    [1.12,1.53,'Right',.18],[1.54,1.87,'Right',.25],[1.88,2.34,'Left',.16]],
  riptide:[[.01,.22,'Left',.26],[.22,.43,'Right',.31],[.43,.77,'Left',.40],
    [.77,1.40,'Right',0],[1.41,1.81,'Left',.11],[1.82,2.17,'Right',.18],
    [2.18,2.47,'Left',.28],[2.48,2.75,'Right',.30],[2.75,3.04,'Left',.31],
    [3.05,3.38,'Right',.19],[3.38,3.90,'Left',0],[3.90,4.16,'Right',.14],
    [4.16,4.37,'Left',.24],[4.37,4.59,'Right',.20],[5.67,5.94,'Right',.13],[5.94,6.21,'Left',.21]],
  twinstorm:[[.71,1.03,'Right',.16],[1.03,1.43,'Left',.27],[1.43,1.95,'Right',.31],
    [1.95,2.38,'Left',.11],[3.04,3.43,'Right',.21],[3.85,4.31,'Left',.12],
    [4.31,4.59,'Right',.14],[5.48,6.11,'Left',.06]],
  breaker:[[.13,.69,'Right',.19],[.69,.94,'Left',.13],[1.94,2.46,'Left',.14],[2.46,2.85,'Right',.12]],
  surge:[[.14,.64,'Left',.18],[.64,1.08,'Right',.32],[1.08,1.65,'Left',.19],
    [2.58,3.09,'Left',.14],[3.09,3.55,'Right',.24],[3.55,4.02,'Left',.20],[4.02,4.39,'Right',.11]]
};

// Capture the ankle after actual combat travel, including blocked advances.
// Keep the baked sole pitch and let the heel turn as weight changes sides.
export function makeYangjianSteps(model){
  const legs={},saved=[];
  for(const side of ['Left','Right']){
    const joint=part=>model.getObjectByName('mixamorig'+side+part);
    const leg=legs[side]=chain(joint('UpLeg'),joint('Leg'),joint('Foot'));
    for(const bone of [leg.top,leg.mid,leg.end])saved.push([bone,new T.Quaternion()]);
  }
  const anchor=new T.Vector3(),ankle=new T.Vector3(),target=new T.Vector3();
  const pole=new T.Vector3(),direction=new T.Vector3(),sole=new T.Quaternion();
  const hip=new T.Vector3(),reach=new T.Vector3();
  let contact=null,modified=false;
  function restore(){
    if(modified)for(const [bone,q] of saved)bone.quaternion.copy(q);
    modified=false;
  }
  function step(id,time){
    const next=contacts[id]?.find(([start,end])=>time>=start&&time<end);
    if(!next){contact=null;return}
    const [start,end,support,lift]=next;
    const u=(time-start)/(end-start);
    const weight=T.MathUtils.smoothstep(time,start,start+.10)*(1-T.MathUtils.smoothstep(u,.57,1));
    const swing=Math.sin(Math.PI*u)**2;
    for(const [bone,q] of saved)q.copy(bone.quaternion);
    modified=true;
    if(next!==contact){
      contact=next;
      legs[support].end.getWorldPosition(anchor);
    }
    const scale=legs.Left.top.getWorldScale(direction).y;
    direction.set(0,0,1).transformDirection(model.matrixWorld);
    for(const side of ['Left','Right']){
      const leg=legs[side];
      leg.end.getWorldPosition(ankle);
      leg.end.getWorldQuaternion(sole);
      if(side===support){
        // When the push-off exceeds reach, release horizontally instead of
        // pulling the planted foot up or snapping the knee straight.
        leg.top.getWorldPosition(hip);
        reach.subVectors(ankle,hip);
        const spare=Math.max(0,((leg.a+leg.b)*scale*.99)**2-reach.lengthSq());
        target.subVectors(anchor,ankle).setY(0).clampLength(0,.48);
        const dot=reach.dot(target),d2=target.lengthSq();
        const limit=(Math.sqrt(dot*dot+d2*spare)-dot)/Math.max(d2,1e-8);
        target.multiplyScalar(Math.min(1,limit)).add(ankle);
      }else{
        if(!lift)continue;
        target.copy(ankle).addScaledVector(direction,lift*.9*swing);
        target.y+=lift*swing;
      }
      pole.set(side==='Left'?.28:-.28,0,1).transformDirection(model.matrixWorld);
      solve(leg,target,pole,scale);
      orient(leg.end,sole);
    }
    for(const [bone,q] of saved)bone.quaternion.slerp(q,1-weight);
  }
  return {step,restore,reset(){restore();contact=null}};
}
