import * as T from 'three';
import {fitSoldierHands} from './gate-hand-grip.js?v=yangjian-combat';
import {makeYangjianArms,yangjianMoves,airborneHeight,flightAt,sourcePhase,poseKick,poseTempest,poseChain,transferWeight,yangjianSize} from './yangjian-moves.js?v=clinch1';
import {bakeYangjianLocomotion,makeYangjianFloor,duelStrides} from './yangjian-locomotion.js?v=footwork2';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {bakeGuardLocomotion,guardStride} from './gate-guard-walk.js?v=grip-sculpt';
import {makeSpearGripSolver,setSpearGuide,spearGuideTracks,spearReady} from './gate-spear-grip.js?v=grip-sculpt';

const clipNames={
  idle:'Idle_Shield_Loop',walk:'Walk_Carry_Loop',
  slash:'Sword_Regular_A_Rec',reverse:'Sword_Regular_B_Rec',hit:'Hit_Knockback'
};
let library;
export function loadEnemyLibrary(loader=new GLTFLoader()){
  library??=loader.loadAsync('./combat/guard-animations.glb').catch(error=>{library=null;throw error});
  return library;
}

const jointMap={
  Hips:'pelvis',Spine:'spine_01',Spine1:'spine_02',Spine2:'spine_03',Neck:'neck_01',Head:'Head',
  LeftShoulder:'clavicle_l',LeftArm:'upperarm_l',LeftForeArm:'lowerarm_l',LeftHand:'hand_l',
  RightShoulder:'clavicle_r',RightArm:'upperarm_r',RightForeArm:'lowerarm_r',RightHand:'hand_r',
  LeftUpLeg:'thigh_l',LeftLeg:'calf_l',LeftFoot:'foot_l',LeftToeBase:'ball_l',
  RightUpLeg:'thigh_r',RightLeg:'calf_r',RightFoot:'foot_r',RightToeBase:'ball_r'
};

const guardHeight=2.61;
const up=new T.Vector3(0,1,0),q=()=>new T.Quaternion(),v=()=>new T.Vector3();
// Rear grip offset from the pelvis, blade direction, and hand spacing.
const spearPoses={
  slash:[[0,...spearReady],[.16,-.37,.13,.24,.30,.17,.95,.61],[.25,-.36,.17,.20,.29,.17,.96,.56],
    [.38,-.36,.23,.26,.215,.095,1,.56],[.46,-.36,.21,.24,.22,.085,1,.56],
    [.67,-.30,.14,.12,.44,.20,.89,.64],[.92,...spearReady]],
  reverse:[[0,...spearReady],[.10,-.34,.21,.225,.58,.19,.79,.66],[.25,-.35,.23,.285,.66,.15,.74,.57],
    [.34,-.34,.23,.29,.57,.12,.81,.56],[.46,-.345,.22,.24,.22,.09,1,.56],
    [.59,-.40,.14,.16,-.125,.044,.99,.56],[.86,-.30,.17,.085,.31,.23,.91,.65],[1,...spearReady]]
};

function bakeEnemyMotion(donor,model,mapping,guard,boss){
  const mixer=new T.AnimationMixer(donor.scene);
  const hips=mapping.find(([name])=>name==='pelvis')[1];
  const donorPelvis=donor.scene.getObjectByName('pelvis');
  const donorForward=donor.scene.getObjectByName('ball_l').getWorldPosition(v())
    .sub(donor.scene.getObjectByName('foot_l').getWorldPosition(v())).setY(0).normalize();
  const align=q().setFromUnitVectors(donorForward,v().set(0,0,1)),unalign=align.clone().invert();
  const bind=mapping.map(([name,bone])=>{
    const source=donor.scene.getObjectByName(name);
    return {name,bone,source,rest:bone.quaternion.clone(),world:bone.getWorldQuaternion(q()),
      inverse:source.getWorldQuaternion(q()).invert()};
  });
  const ground=hips.position.clone();
  const aim=q(),parent=q(),root=v(),foot=v();
  const hipsSpace=new T.Matrix4().copy(hips.parent.matrixWorld).invert();
  const hipsVector=new T.Matrix3().setFromMatrix4(hipsSpace);
  const shift=v(),gripPose=spearReady.slice();
  const readyClip=guard?.idle??boss?.idle;
  const ready=readyClip&&{
    hips:v().fromArray(readyClip.tracks.find(track=>track.name===hips.name+'.position').values),
    rotations:new Map(readyClip.tracks.filter(track=>track.name.endsWith('.quaternion'))
      .map(track=>[track.name,q().fromArray(track.values)]))
  };
  const clips={};
  const entries=boss?{hit:clipNames.hit,...Object.fromEntries(
    Object.entries(yangjianMoves).map(([id,move])=>[id,move.source]))}:clipNames;
  for(const [id,name] of Object.entries(entries)){
    if(guard&&(id==='idle'||id==='walk'))continue;
    const source=donor.animations.find(clip=>clip.name===name);
    if(!source)throw new Error('缺少守军动作 '+name);
    const action=mixer.clipAction(source).reset().play();action.paused=true;mixer.update(0);
    const start=donorPelvis.getWorldPosition(v());
    const attack=boss&&yangjianMoves[id];
    const duration=attack?.duration??source.duration;
    const frameCount=Math.ceil(duration*(guard||attack?60:30)),times=[],positions=[],rotations=bind.map(()=>[]);
    const guidePositions=[],guideRotations=[],guideSpacing=[];
    const keys=spearPoses[id];
    for(let frame=0;frame<=frameCount;frame++){
      const time=duration*frame/frameCount;
      const phase=attack?sourcePhase(attack,time):frame/frameCount;
      action.time=source.duration*phase;mixer.update(0);times.push(time);
      donorPelvis.getWorldPosition(root).sub(start).applyQuaternion(align);
      hips.position.copy(ground);
      if(guard){
        shift.set(root.x*.20,root.y*.85,0).applyMatrix3(hipsVector);
        hips.position.add(shift);
      }else{
        hips.position.y+=root.y*.94;
        hips.position.x+=root.x*.24;
      }
      for(const {bone,source,world,inverse} of bind){
        aim.identity().slerp(source.getWorldQuaternion(parent).premultiply(align)
          .multiply(inverse).multiply(unalign),guard?1:.91).multiply(world);
        bone.parent.getWorldQuaternion(parent).invert();
        bone.quaternion.copy(parent.multiply(aim)).normalize();
      }
      if(guard){
        if(keys){
          const blend=T.MathUtils.smoothstep(time,0,.23)
            *(1-T.MathUtils.smoothstep(time,source.duration-.16,source.duration));
          hips.position.lerp(ready.hips,1-blend);
          for(const {name,bone} of bind){
            // A two-handed thrust keeps the shoulder line steadier than the
            // source sword attack, especially while winding up.
            const upper=/^(pelvis|spine|neck|Head|clavicle)/.test(name);
            const turn=id==='slash'&&upper?T.MathUtils.lerp(.27,.62,T.MathUtils.smoothstep(time,.23,.40)):1;
            bone.quaternion.slerp(ready.rotations.get(bone.name+'.quaternion'),1-blend*turn);
          }
        }
        model.updateMatrixWorld(true);
        let lowest=Infinity;
        for(const index of guard.soles){
          guard.mesh.getVertexPosition(index,foot).applyMatrix4(guard.mesh.matrixWorld);
          lowest=Math.min(lowest,foot.y);
        }
        shift.set(0,id==='hit'?T.MathUtils.clamp(-lowest,-.36,.32):-lowest,0).applyMatrix3(hipsVector);
        hips.position.add(shift);
        if(keys){
          let index=0;
          while(index+1<keys.length&&time>=keys[index+1][0])index++;
          const start=keys[index],end=keys[index+1]??start;
          const weight=end===start?0:T.MathUtils.smoothstep(time,start[0],end[0]);
          for(let i=0;i<gripPose.length;i++)gripPose[i]=T.MathUtils.lerp(start[i+1],end[i+1],weight);
        }
        setSpearGuide(guard.guide,hips,keys?gripPose:spearReady);
        if(keys)guard.hold(guard.guide);
        guard.guide.position.toArray(guidePositions,guidePositions.length);
        guard.guide.quaternion.toArray(guideRotations,guideRotations.length);
        guideSpacing.push(guard.guide.scale.y);
      }
      if(attack){
        const ease=T.MathUtils.smoothstep;
        const weight=ease(time,.04,.40)*(1-ease(time,duration-.45,duration))*(attack.bodyWeight??1);
        hips.position.lerp(ready.hips,1-weight);
        for(const {bone} of bind){
          const base=ready.rotations.get(bone.name+'.quaternion');
          if(base)bone.quaternion.slerp(base,1-weight);
        }
        if(attack===yangjianMoves.tempest)poseTempest(boss.bones,time);
        if(attack===yangjianMoves.surge||attack===yangjianMoves.breaker||
          attack===yangjianMoves.riptide||attack===yangjianMoves.twinstorm)poseChain(boss.bones,attack,time);
        if(attack.kick)poseKick(boss.bones,time);
        if(attack===yangjianMoves.vault){
          const fall=ease(time,.97,1.28)*(1-ease(time,1.52,1.95));
          boss.bones.get('Spine').rotateX(.48*fall);
          for(const side of ['Left','Right']){
            boss.bones.get(side+'UpLeg').rotateX(-.57*fall);
            boss.bones.get(side+'Leg').rotateX(1.12*fall);
          }
        }
        const lift=airborneHeight(attack,time);
        const {air,hop,bank}=flightAt(attack,time);
        if(lift){
          const tuck=lift/(air??hop)[4];
          if(attack===yangjianMoves.vault){
            boss.bones.get('LeftUpLeg').rotateX(-.88*tuck);
            boss.bones.get('LeftLeg').rotateX(1.08*tuck);
            boss.bones.get('RightUpLeg').rotateX(.30*tuck);
          }
          boss.bones.get('LeftUpLeg').rotateX(-.58*tuck);
          boss.bones.get('LeftLeg').rotateX(.86*tuck);
          boss.bones.get('RightLeg').rotateX(.36*tuck);
        }
        model.updateMatrixWorld(true);
        transferWeight(boss.bones,attack,time,boss.scale,hipsVector);
        boss.pose(attack,time);
        boss.ground(hips);
        // Tucking the feet should not pull the pelvis down at the apex.
        // Fade back to the solved stance as the landing leg reaches out.
        if(lift&&hop){
          const tuck=lift/hop[4];
          if(attack.shift)hips.position.y=T.MathUtils.lerp(hips.position.y,ready.hips.y,.68*tuck*tuck);
          else hips.position.lerp(ready.hips,.68*tuck*tuck);
        }
        // Roll about the pelvis after the grip and floor solve so the
        // whole skeleton follows the same arc, including the hand mount.
        if(bank&&time>bank[0]&&time<bank[1]){
          const phase=ease(time,bank[0],bank[1]);
          const roll=bank[2]==='unfold'?-1.35*Math.sin(Math.PI*phase):-2*Math.PI*phase;
          const axis=bank[2]==='back'?new T.Vector3(1,.14,.16):
            bank[2]==='diagonal'?new T.Vector3(.53,.21,1):new T.Vector3(0,0,1);
          axis.normalize();
          axis.applyQuaternion(hips.parent.getWorldQuaternion(parent).invert());
          hips.quaternion.premultiply(aim.setFromAxisAngle(axis,roll));
        }
        // Bake flight into the skeleton so a hit blends it back to the floor.
        if(lift)hips.position.add(shift.set(0,lift/boss.scale,0).applyMatrix3(hipsVector));
      }
      if(boss&&id==='hit'){
        const ease=T.MathUtils.smoothstep;
        const weight=ease(time,0,.061)*(1-ease(time,.19,.51));
        // The source is a launch reaction. Retain a short shoulder jolt and
        // rear step for melee contact, leaving the separate launch state in charge of knock-ups.
        hips.position.copy(ready.hips);
        for(const {name,bone} of bind){
          const base=ready.rotations.get(bone.name+'.quaternion');
          const response=/^(thigh|calf|foot|ball|pelvis)/.test(name)?.14:.43;
          if(base)bone.quaternion.slerp(base,/(arm|hand)_/.test(name)?1:1-weight*response);
        }
        boss.ground(hips);
      }
      for(const [index,{bone}] of bind.entries())bone.quaternion.toArray(rotations[index],rotations[index].length);
      hips.position.toArray(positions,positions.length);
    }
    action.stop();
    clips[id]=new T.AnimationClip(id,duration,[
      ...bind.map(({bone},index)=>new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,rotations[index])),
      new T.VectorKeyframeTrack(hips.name+'.position',times,positions),
      ...(guard?spearGuideTracks(guard.guide,times,guidePositions,guideRotations,guideSpacing):[])
    ]);
  }
  hips.position.copy(ground);
  for(const {bone,rest} of bind)bone.quaternion.copy(rest);
  model.updateMatrixWorld(true);
  return clips;
}

function playback(model,clips,mixer=new T.AnimationMixer(model),gaitPhase,hold,strides=guardStride,arms){
  let current,id,regainingGrip=false,recovering=false;
  const pelvis=arms&&model.getObjectByName('mixamorigHips');
  const upright=pelvis&&q().fromArray(clips.idle.tracks.find(track=>track.name===pelvis.name+'.quaternion').values);
  let inverted=null;
  return {
    play(name,restart=false){
      const next=mixer.clipAction(clips[name]);
      // A second hit still gets its additive recoil. Do not reset the
      // interrupted arm to frame zero halfway through its recovery.
      if(current===next&&(!restart||recovering))return;
      inverted=null;
      if(arms){
        recovering=(name==='hit'||name==='sweepHit')&&Boolean(yangjianMoves[id]);
        if(recovering){
          const move=yangjianMoves[id];
          arms.interrupt(move,current.time);
          // Stop the outgoing somersault before crossfading to recoil.
          // Otherwise it can rotate past 180 degrees during the blend.
          const {bank}=flightAt(move,current.time);
          if(bank&&current.time>=bank[0]&&current.time<=bank[1]){
            current.paused=true;
            if(move.flights)inverted=pelvis.quaternion.clone();
          }
        }
      }
      const stride=gaitPhase!==undefined&&strides[name];
      const wasMoving=gaitPhase!==undefined&&strides[id];
      const loop=name==='idle'||Boolean(stride);
      next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1)
        .setLoop(loop?T.LoopRepeat:T.LoopOnce,loop?Infinity:1);
      if(stride){
        const phase=wasMoving?current.time/current.getClip().duration:gaitPhase;
        next.time=phase*next.getClip().duration;
      }
      next.clampWhenFinished=!loop;next.play();
      if(current&&current!==next){
        const gaitFade=arms ? .115 : .20;
        const fade=name==='sweepHit'?(recovering?.115:.068):recovering?.16:name==='hit'?.053:stride&&wasMoving?gaitFade:.14;
        if(arms&&wasMoving)current.setEffectiveWeight(current.getEffectiveWeight());
        current.crossFadeTo(next,fade,false);
      }
      regainingGrip=id==='hit'&&Boolean(current);
      current=next;id=name;
    },
    step(dt,distance){
      const stride=gaitPhase!==undefined&&strides[id];
      if(stride&&distance!==undefined&&dt>0){
        current.setEffectiveTimeScale(distance*current.getClip().duration/(stride*dt));
      }
      mixer.update(dt);
      if(inverted){
        const elapsed=current.time;
        if(elapsed<.19)pelvis.quaternion.slerpQuaternions(inverted,upright,elapsed/.19);
        else if(elapsed<.30)pelvis.quaternion.slerp(upright,1-T.MathUtils.smoothstep(elapsed,.19,.30));
        else inverted=null;
      }
      // Apply the last sample even when dt straddles the end. The mixer
      // skips rewriting constant tracks and could otherwise leave a residual.
      if(recovering)recovering=arms.recover(current.time);
      if(hold&&id!=='hit')hold(regainingGrip?current.getEffectiveWeight():1);
    },
    reset(){mixer.stopAllAction();current=null;this.play('idle');this.step(0)},
    duration(id){return clips[id].duration}
  };
}

function humanoidBones(model){
  const bones=new Map();
  model.traverse(node=>{if(node.isBone)bones.set(node.name.replace(/^mixamorig[:_]?/i,''),node)});
  return bones;
}

export function cloneSkinnedFighter(source){
  const body=source.clone(true),nodes=new Map();
  const pending=[[source,body]];
  while(pending.length){
    const [original,copy]=pending.pop();
    nodes.set(original,copy);
    for(const [i,child] of original.children.entries())pending.push([child,copy.children[i]]);
  }
  for(const [original,copy] of nodes){
    if(!original.isSkinnedMesh)continue;
    const skeleton=original.skeleton.clone();
    skeleton.bones=skeleton.bones.map(bone=>nodes.get(bone));
    copy.bind(skeleton,original.bindMatrix);
  }
  return body;
}

// 天降.glb has a single 4K colour atlas and no material maps. Work from
// its existing filtered texel so all eight instances share one shader and map.
function finishGuardArmour(material,reflection){
  material.envMap=reflection;
  material.envMapIntensity=.79;
  if(!material.map)return;
  material.map.anisotropy=4;
  material.onBeforeCompile=shader=>{
    // The bind mesh is Z-up. Exclude the face, beard, hair and hands from
    // metal response even where the dark pigments resemble the cuirass.
    shader.vertexShader='varying float armourZone;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float neck=smoothstep(.292,.344,position.z)*(1.-smoothstep(.406,.441,position.z))
                 *(1.-smoothstep(.036,.069,abs(position.y)));
      float gloves=smoothstep(.217,.255,abs(position.y))*(1.-smoothstep(.008,.07,position.z));
      armourZone=(1.-neck)*(1.-gloves);
    `);
    shader.fragmentShader='varying float armourZone;\n'+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      vec3 dye=diffuseColor.rgb;
      float value=dot(dye,vec3(.2126,.7152,.0722));
      // In linear colour the ochre trim has a much lower B/G ratio
      // than the pale sleeves. Keep the red belt and skin dielectric.
      float warm=smoothstep(.31,.50,dye.g/max(.007,dye.r));
      float brass=warm*armourZone*smoothstep(.046,.18,dye.r)
                  *(1.-smoothstep(.49,.66,dye.b/max(.006,dye.g)));
      float plate=warm*armourZone*smoothstep(.007,.024,value)
                  *(1.-smoothstep(.067,.152,value))*(1.-brass);
      float cloth=smoothstep(.63,.77,dye.g/max(.007,dye.r))*smoothstep(.11,.32,value);
      vec3 iron=mix(dye,value*vec3(.91,1.06,1.31),.82);
      diffuseColor.rgb=mix(dye,iron*.55,plate);
      diffuseColor.rgb=mix(diffuseColor.rgb,dye*vec3(1.21,1.08,.88),brass);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.085,.12,.16),cloth*armourZone);
      roughnessFactor=mix(.78,clamp(.42-value*2.,.21,.38),plate);
      roughnessFactor=mix(roughnessFactor,.22,brass);
      metalnessFactor=.74*plate+.86*brass;
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Derive shallow relief along the painted ridges. Bound the slope
      // at atlas seams and fade at distance to avoid sparkling silhouettes.
      float relief=brass*.11+plate*.035+min(value,.42)*.28;
      vec2 slope=clamp(vec2(dFdx(relief),dFdy(relief)),vec2(-.095),vec2(.095));
      float detail=max(plate,brass)*(1.-smoothstep(5.,13.,vViewPosition.z));
      normal=normalize(normal-vec3(slope*detail,0.));
    `);
  };
}

export function createSoldierFactory(scene,donor,reflection,locomotion,fist){
  const template=new T.Group(),fitted=new T.Group(),guide=new T.Object3D();
  guide.name='guardSpearGuide';
  fitted.add(scene);template.add(fitted,guide);
  const bones=humanoidBones(scene);
  const mapping=Object.entries(jointMap).map(([name,source])=>[source,bones.get(name)]);
  const mesh=scene.getObjectByProperty('isSkinnedMesh',true);
  if(!mesh||mapping.some(([,bone])=>!bone))throw new Error('天兵模型缺少蒙皮或 Mixamo 人形骨骼');
  const forward=bones.get('LeftUpLeg').getWorldPosition(v())
    .sub(bones.get('RightUpLeg').getWorldPosition(v())).cross(up);
  scene.rotation.y-=Math.atan2(forward.x,forward.z);
  const bounds=new T.Box3().setFromObject(template,true);
  const scale=guardHeight/(bounds.max.y-bounds.min.y);
  fitted.scale.setScalar(scale);
  fitted.position.y=-bounds.min.y*scale;
  template.updateMatrixWorld(true);

  finishGuardArmour(mesh.material,reflection);
  // Clip poses can extend beyond the small rest-pose bounds.
  mesh.frustumCulled=false;
  const soles=[],point=v();
  for(let i=0;i<mesh.geometry.attributes.position.count;i++){
    mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
    if(point.y<.042)soles.push(i);
  }
  const grips=fitSoldierHands(mesh,bones,fist);
  const {hand,axis:gripAxis,position:gripPosition}=grips.Right;
  const hold=makeSpearGripSolver(bones,grips);
  const locomotionClips=bakeGuardLocomotion(locomotion,bones,mesh,soles,guide,hold);
  const clips={...locomotionClips,...bakeEnemyMotion(donor,template,mapping,
    {mesh,soles,guide,hold,idle:locomotionClips.idle})};
  const spear=new T.Group();spear.name='天兵长枪';
  spear.position.copy(gripPosition);
  spear.quaternion.setFromUnitVectors(up,gripAxis.clone().negate());
  spear.scale.setScalar(1/hand.getWorldScale(v()).y);
  hand.add(spear);

  const shaft=new T.Mesh(new T.CylinderGeometry(.023,.026,2.25,8),
    new T.MeshStandardMaterial({color:0x4b3325,roughness:.56,metalness:.25,envMap:reflection}));
  shaft.position.y=.36;
  const metal=new T.MeshStandardMaterial({color:0xd8c38c,metalness:.7,roughness:.3,envMap:reflection});
  const blade=new T.Mesh(new T.LatheGeometry([[.027,0],[.040,.06],[.086,.16],[.041,.32],[0,.48]]
    .map(([x,y])=>new T.Vector2(x,y)),4),metal);
  blade.position.y=1.47;
  blade.scale.z=.55;
  const collarGeometry=new T.CylinderGeometry(.036,.036,.092,8);
  for(const y of [-.755,1.445]){
    const collar=new T.Mesh(collarGeometry,metal);collar.position.y=y;spear.add(collar);
  }
  const wrap=new T.Mesh(new T.CylinderGeometry(.032,.032,.18,8),
    new T.MeshStandardMaterial({color:0x742b24,roughness:.84}));
  wrap.position.y=1.35;
  const tip=new T.Object3D();tip.name='天兵枪尖';tip.position.y=1.95;
  spear.add(shaft,blade,wrap,tip);

  return (index=0)=>{
    const body=cloneSkinnedFighter(template);
    const anchor=new T.Group();
    anchor.add(body);
    const gripGuide=body.getObjectByName(guide.name);
    const lock=makeSpearGripSolver(humanoidBones(body),grips);
    return {body:anchor,height:guardHeight,motion:playback(body,clips,undefined,(index%2)*.5,
      weight=>lock(gripGuide,body,weight)),
      spear:body.getObjectByName(spear.name),spearTip:body.getObjectByName(tip.name)};
  };
}

// The robe has its own skin influences. The hair tips share the spine,
// so isolate the narrow back section in the bind mesh, below the crown.
function runningWind(model){
  const mesh=model.getObjectByProperty('isSkinnedMesh',true);
  const geometry=mesh.geometry,{position,skinIndex,skinWeight}=geometry.attributes;
  const delta=new T.BufferAttribute(new Float32Array(position.count*3),3);
  const twist=new T.BufferAttribute(new Float32Array(position.count*3),3);
  const sway=new T.BufferAttribute(new Float32Array(position.count*3),3);
  const fabric=mesh.skeleton.bones.map(b=>/^Bone_0(0[2349]|1[0-9]|20)$/.test(b.name));
  const ease=T.MathUtils.smoothstep;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    let cloth=0;
    for(let k=0;k<4;k++)if(fabric[skinIndex.getComponent(i,k)])cloth+=skinWeight.getComponent(i,k);
    const hem=cloth*(1-ease(y,.18,.87));
    const hair=ease(-z,.113,.18)*(1-ease(Math.abs(x),.054,.128))*
      ease(y,.90,1.03)*(1-ease(y,1.06,1.45));
    delta.setXYZ(i,x*.16*hem,.058*hem+.018*hair,-.21*hem-.068*hair);
    twist.setXYZ(i,-z*.61*hem+.095*hair,0,x*.61*hem);
    sway.setXYZ(i,-.18*hem-.068*hair,.045*x*hem,0);
  }
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=[delta,twist,sway];mesh.updateMorphTargets();
  return (weight,turn=0,side=0)=>{
    mesh.morphTargetInfluences[0]=weight;
    mesh.morphTargetInfluences[1]=turn;
    mesh.morphTargetInfluences[2]=side;
  };
}

export function createBossMotion(model,donor,sourceBones,mixer,idle,mount,walking,scale){
  const mapping=Object.entries(jointMap).map(([name,source])=>[source,sourceBones.get(name)]);
  const arms=makeYangjianArms(model,sourceBones,mount);
  const ground=makeYangjianFloor(model);
  const locomotion=bakeYangjianLocomotion(model,sourceBones,Object.keys(jointMap),idle,walking,arms,ground);
  const clips=bakeEnemyMotion(donor,model,mapping,null,{idle:locomotion.idle,pose:arms.strike,ground,bones:sourceBones,scale});
  const combat={...clips,...locomotion};
  // Preserve the authored closure around the knife mount as the wrist turns.
  const fingers=idle.tracks.filter(track=>/RightHand(?:Middle|Thumb)\d+\.quaternion$/.test(track.name))
    .map(track=>new T.QuaternionKeyframeTrack(track.name,[0],track.values.slice(0,4)));
  for(const clip of Object.values(combat)){
    if(clip!==combat.riptide){clip.tracks.push(...fingers);continue}
    // Uncurl the distal joints on release and close as the socket meets the prop.
    const move=yangjianMoves.riptide,release=move.release,catchTime=move.beats[move.rushBeat][0];
    for(const track of fingers){
      if(!/RightHand(Middle|Thumb)[23]\./.test(track.name)){clip.tracks.push(track);continue}
      const closed=new T.Quaternion().fromArray(track.values);
      const open=closed.clone().slerp(new T.Quaternion(),track.name.includes('Thumb')?.38:.69);
      clip.tracks.push(new T.QuaternionKeyframeTrack(track.name,
        [release-.055,release+.05,catchTime-.10,catchTime+.015],
        [...closed,...open,...open,...closed]));
    }
  }
  const motion=playYangjianClips(model,mixer,combat,arms);
  motion.forDouble=(copy,weapon)=>{
    const copiedArms=makeYangjianArms(copy,humanoidBones(copy),weapon);
    copy.scale.setScalar(scale);
    return playYangjianClips(copy,new T.AnimationMixer(copy),combat,copiedArms);
  };
  return motion;
}

function playYangjianClips(model,mixer,combat,arms){
  const strides=Object.fromEntries(Object.entries(duelStrides).map(([k,d])=>[k,d*yangjianSize]));
  const controller=playback(model,combat,mixer,0,undefined,strides,arms);
  const wind=runningWind(model);
  let running=false,moving=false,air=0,comboTime=0,gusts;
  // Steer the feet into the path, with the chest and gaze still tracking
  // the opponent. Keep the actor and the combat heading independent.
  const joints=['Hips','Spine','Neck'].map(name=>({
    bone:model.getObjectByName('mixamorig'+name),base:q()
  }));
  let applied=false,steer=0,bank=0,lean=0,pace=0;
  function restorePosture(){
    if(applied)for(const {bone,base} of joints)bone.quaternion.copy(base);
    applied=false;
  }
  function posture(dt,distance,heading,turn,side){
    const speed=moving&&dt>0?(distance??0)/dt:0;
    const drive=T.MathUtils.clamp((speed-pace)/5,-1,1);
    pace=T.MathUtils.damp(pace,speed,10,dt);
    steer=T.MathUtils.damp(steer,moving?heading:0,moving?15:24,dt);
    bank=T.MathUtils.damp(bank,moving?-.118*turn-.068*side:0,moving?10:22,dt);
    lean=T.MathUtils.damp(lean,moving?.124*drive+.04*T.MathUtils.smoothstep(speed,5,9):0,16,dt);
    if(Math.abs(steer)+Math.abs(bank)+Math.abs(lean)<.001)return;
    for(const {bone,base} of joints)base.copy(bone.quaternion);
    applied=true;
    joints[0].bone.rotateY(steer);
    const ribs=joints[1].bone,neck=joints[2].bone;
    ribs.rotateY(-steer*.43);
    ribs.rotateZ(bank);
    ribs.rotateX(lean);
    neck.rotateY(-steer*.54);
    neck.rotateZ(-bank*.75);
    neck.rotateX(-lean*.81);
  }
  let flutter=0,flutterSpeed=0,sway=0,swaySpeed=0,lastHeading;
  const previous=v();
  function resetWind(){
    restorePosture();
    steer=bank=lean=pace=0;
    air=flutter=flutterSpeed=sway=swaySpeed=0;
    lastHeading=undefined;
    wind(0);
  }
  return {...controller,idle:combat.idle,
    resetWind,
    reset(){moving=running=false;gusts=null;resetWind();controller.reset()},
    play(name,restart){
      running=name==='run';
      moving=Boolean(strides[name]);
      gusts=yangjianMoves[name]?.gusts;comboTime=0;
      controller.play(name,restart);
    },
    step(dt,distance,headingOffset=0){
      restorePosture();
      controller.step(dt,distance);
      let gust=running?1:0;
      if(gusts){
        comboTime+=dt;
        for(const [start,peak,end,strength] of gusts){
          if(comboTime>start&&comboTime<end)gust+=strength*T.MathUtils.smoothstep(comboTime,start,peak)
            *(1-T.MathUtils.smoothstep(comboTime,peak,end));
        }
      }
      const anchor=model.parent;
      const heading=anchor.rotation.y+model.rotation.y;
      let turn=0,side=0;
      if(lastHeading!==undefined&&dt>0&&dt<.1){
        const angle=heading-lastHeading;
        const across=anchor.position.x-previous.x,forward=anchor.position.z-previous.z;
        turn=Math.tanh(Math.atan2(Math.sin(angle),Math.cos(angle))/(dt*6));
        side=Math.tanh((across*Math.cos(heading)-forward*Math.sin(heading))/(dt*3.8));
        gust=Math.max(gust,.56*Math.abs(turn),Math.min(.82,Math.hypot(across,forward)/(dt*8)));
      }
      lastHeading=heading;
      previous.copy(anchor.position);
      posture(dt,distance,headingOffset,turn,side);
      const step=Math.min(.025,dt);
      flutterSpeed+=(245*(turn-flutter)-20*flutterSpeed)*step;
      flutter+=flutterSpeed*step;
      swaySpeed+=(155*(side-sway)-15*swaySpeed)*step;
      sway+=swaySpeed*step;
      air=T.MathUtils.damp(air,gust,gust>air?13:7,dt);
      wind(air*(.91+.09*Math.sin(mixer.time*14)),flutter,sway);
    }
  };
}
