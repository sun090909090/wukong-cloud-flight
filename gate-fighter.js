import {gild} from './gate-sage-gold.js';
import {sageHands} from './gate-sage-hands.js';
import {sweepingStrike as strike,strikeTime} from './sweeping-strike.js?v=skill-links';
import {steps,gateMoves,makeFootPlants} from './gate-footwork.js?v=paired';
// The flight pose edits its geometry and skeleton in place. Give the arena clips
// independent bones and writable geometry, while sharing the decoded image maps.
import * as T from 'three';
import {loadRig} from './combat/rig.js?v=character-surfaces';
import {starfall,starMoves,greatSage,makeVaultRoll,createStarFallMotion} from './gate-starfall.js?v=skill-links';
import {gateCombo,gateComboPace,bakeGateCombo} from './gate-combo.js?v=light-chain';
import {gateGait,runningPosture,wukongRunStride as gateRunStride} from './gate-walk.js?v=lowrun';
import {exchangeMoves} from './gate-exchanges.js?v=clinch1';
import {evasions,guardStance,rollPivot,finishFootwork} from './wukong-footwork.js';
import {makeGateHitRecoil} from './gate-hit-recoil.js?v=weight1';
import {rearCarryMoves,rearCarryCombo,rearCarryGrip} from './combat/afternoon-combo.js?v=landed-idle';
const guardIdle=rearCarryMoves.Idle;
const readyPose=guardIdle.keys[0][1];
const armySweep={
  label:'横扫千军',duration:strike.duration,hits:[[strike.windup,strike.release]],
  // heading, pitch, grip XYZ, axial twist, compression, lean, gaze, stance.
  // Stance holds pelvis XZ, right ankle XYZ, then left ankle XYZ.
  keys:[
    [0,readyPose],
    [.12,[168,36,-.39,.90,.045,-16,.045,6,9,[-.028,-.018,-.02,0,-.04,.05,.045,.07]]],
    [.25,[-96,-16,-.18,.98,.28,-30,.09,8,17,[-.055,-.035,-.04,0,-.08,.09,.09,.12]]],
    [.38,[-127,-6,-.23,.96,.25,-55,.15,13,31,[-.085,-.06,-.06,0,-.12,.14,0,.23]]],
    [.44,[-120,-4,-.18,.99,.31,-37,.135,15,25,[.025,.025,-.06,.035,-.12,.14,0,.23]]],
    [.50,[-99,-1,-.13,1.06,.39,-15,.11,13,18,[.07,.06,-.04,.13,-.06,.14,0,.23]]],
    [.55,[-78,3,-.08,1.09,.44,5,.10,10,12,[.09,.08,-.03,.18,.03,.14,0,.23]]],
    [.66,[-68,8,.02,1.12,.47,19,.095,8,18,[.08,.07,-.10,.15,.16,.14,0,.23]]],
    [.75,[-74,3,.07,1.09,.47,29,.13,10,24,[-.035,.05,-.15,0,.17,.12,0,.20]]],
    [.87,[-85,-5,.04,1.04,.45,12,.11,13,16,[-.09,.07,-.15,0,.17,.08,.17,.05]]],
    [.98,[-78,3,.09,1.09,.44,26,.16,14,2,[-.08,.07,-.15,0,.17,.15,.04,.14]]],
    [1.07,[-53,6,.19,1.09,.39,41,.17,13,-19,[-.09,.08,-.15,0,.17,.15,0,.15]]],
    [1.19,[-49,8,.16,1.03,.35,21,.13,8,-11,[-.05,.06,-.15,0,.17,.09,.075,.07]]],
    [1.35,[-61,12,.05,1.04,.36,6,.075,4,-3,[.01,.03,-.055,.06,.085,.02,0,.02]]],
    [1.43,[-106,30,-.29,.995,.21,-4,.032,1,0]],[1.6,readyPose]
  ],
  grips:[[0,...rearCarryGrip],[.09,...rearCarryGrip],[.30,-.32,.06,1],[.38,-.37,.05,1],[1.12,-.37,.05,1],[1.6,...rearCarryGrip]],
  cape:[[0,0,0],[.28,-.24,.06],[.41,-.33,.10],[.56,.52,.25],[.78,1.32,.48],[1.0,1.52,.43],[1.16,-.42,.25],[1.31,.22,.12],[1.46,-.08,.04],[1.6,0,0]]
};
for(const channel of ['keys','grips','cape'])for(const key of armySweep[channel])key[0]=strikeTime(key[0]);
const slam=gateMoves.HeavyAttack;
const heavyAttack={...slam,
  keys:[[0,readyPose],[.155,[125,55,-.32,1.08,.11,-39,.06,-3,22]],
    ...slam.keys.slice(1,-1),[1.10,[85,20,-.17,1.04,.32,-30,.073,4,14]],
    [slam.duration,readyPose]],
  grips:[[0,...rearCarryGrip],[.076,0,-.066,0],[.28,.23,0,1],[.96,.23,0,1],[1.215,...rearCarryGrip],[slam.duration,...rearCarryGrip]],
  cape:[[0,0,0],[.32,-.46,.14],[.53,-.3,.12],[.71,.52,.48],[.94,.28,.18],[slam.duration,0,0]]
};
export const gateCombatMoves={...gateMoves,...evasions,...starMoves,...exchangeMoves,SweepingStrike:armySweep,HeavyAttack:heavyAttack,Idle:guardIdle,Attack1:gateCombo};
export const afternoonRig={daytimeCape:true,...rearCarryCombo,afternoonCombo:bakeGateCombo};

// Symmetric filtering in clip time removes corners without introducing the
// latency of a runtime low-pass filter. Quaternion taps share a hemisphere.
function softenClip(clip){
  const count=Math.ceil(clip.duration*(clip.name==='StarFall'?240:120));
  const times=Float32Array.from({length:count+1},(_,i)=>i*clip.duration/count);
  const spread=clip.name==='Attack1'?2.8:2.9;
  const radius=Math.ceil(2.5*spread);
  const weights=Float32Array.from({length:radius*2+1},(_,i)=>Math.exp(-.5*((i-radius)/spread)**2));
  const v=new T.Vector3(),q=new T.Quaternion(),ref=new T.Quaternion(),tap=new T.Quaternion();
  for(const track of clip.tracks){
    const interp=track.createInterpolant(),size=track.getValueSize();
    // Most finger and twist bones have constant tracks.
    if(track.values.every((value,i)=>value===track.values[i%size]))continue;
    const values=new Float32Array(times.length*size);
    for(let i=0;i<=count;i++){
      let mass=0;
      if(size===4)ref.fromArray(interp.evaluate(times[i]));
      q.set(0,0,0,0);v.set(0,0,0);
      for(let j=-radius;j<=radius;j++){
        const w=weights[j+radius];
        const sample=interp.evaluate(times[Math.min(count,Math.max(0,i+j))]);
        if(size===4){
          tap.fromArray(sample);
          const s=tap.dot(ref)<0?-w:w;
          q.set(q.x+tap.x*s,q.y+tap.y*s,q.z+tap.z*s,q.w+tap.w*s);
        }else{
          v.x+=w*sample[0];v.y+=w*sample[1];v.z+=w*sample[2];mass+=w;
        }
      }
      if(size===4)q.normalize().toArray(values,i*size);
      else v.divideScalar(mass).toArray(values,i*size);
    }
    if(track.name==='ShaftDirection.quaternion'){
      // Smooth only the local twist about the motion axis. It is undefined
      // when the donor's direction crosses the back pole of the unit sphere.
      const roll=new Float32Array(times.length),z=new T.Vector3(0,0,1);
      for(let i=1;i<=count;i++){
        q.fromArray(values,4*(i-1)).invert().multiply(tap.fromArray(values,4*i));
        const angle=2*Math.atan2(q.z,q.w);
        roll[i]=roll[i-1]+Math.atan2(Math.sin(angle),Math.cos(angle));
      }
      for(let i=0;i<=count;i++){
        let total=0;
        for(let j=-9;j<=9;j++)total+=roll[Math.min(count,Math.max(0,i+j))]*(10-Math.abs(j));
        const twist=(total/100-roll[i])*T.MathUtils.smoothstep(Math.min(i,count-i),0,9);
        q.fromArray(values,i*4).multiply(tap.setFromAxisAngle(z,twist)).toArray(values,i*4);
      }
    }
    track.times=times;track.values=values;
  }
}

export function gateRigAssets(asset,hand,cape,rod){
  const model=asset.scene.clone(true);
  const source=asset.scene.getObjectByProperty('isSkinnedMesh',true);
  const body=model.getObjectByProperty('isSkinnedMesh',true);
  const skeleton=source.skeleton.clone();
  skeleton.bones=source.skeleton.bones.map(b=>model.getObjectByName(b.name));
  body.bind(skeleton,source.bindMatrix);body.geometry=source.geometry.clone();body.material=source.material.clone();
  const fist=hand.scene.clone(true);
  fist.traverse(o=>{if(o.isMesh)o.geometry=o.geometry.clone()});
  const silk=cape.scene.clone(true);
  silk.traverse(o=>{if(o.isMesh)o.material=o.material.clone()});
  const staff=rod.clone(true);staff.position.set(0,0,0);staff.rotation.set(0,0,0);staff.scale.setScalar(1);
  return [{scene:model,animations:asset.animations},{scene:fist},{scene:silk},staff,rod.handheldMaterial.map];
}

export async function createGateFighter(renderer,reflection,assets,hero,source,standingPose){
  const running=assets[0].animations.find(clip=>clip.name==='Male_Head_Down_Charge');
  const locomotion={
    Walk:assets[0].animations.find(clip=>clip.name==='Walking'),
    Run:runningPosture(running,0),RunLeft:runningPosture(running,1),RunRight:runningPosture(running,-1)
  };
  const moves={...gateCombatMoves,Guard:guardStance,
    Walk:gateGait(guardIdle,locomotion.Walk,false),
    Run:gateGait(guardIdle,locomotion.Run,true),
    RunLeft:gateGait(guardIdle,locomotion.RunLeft,true,1),
    RunRight:gateGait(guardIdle,locomotion.RunRight,true,-1)
  };
  const rig=await loadRig(renderer,{assets,reflection,moves,locomotion,standingPose,...afternoonRig});
  const {model,mixer,clips}=rig;
  const vaultRoll=makeVaultRoll(rig.arms);
  // Keep the original rest pose for the combo retargeter, then switch
  // to the breathing guard for the live mixer.
  finishFootwork(clips);
  clips.Idle=clips.Guard;
  const specials=[...Object.keys(evasions),...Object.keys(starMoves),...Object.keys(exchangeMoves),'Attack1','HeavyAttack','SweepingStrike'];
  for(const name of ['Idle',...specials])softenClip(clips[name]);
  model.position.copy(source.position);model.scale.copy(source.scale);model.quaternion.copy(source.quaternion);
  model.name='南天门悟空';model.visible=false;hero.add(model);
  const actions={},gaits=Object.keys(locomotion);
  const pivot=rollPivot(model);
  for(const id of ['Idle',...gaits,...specials,'Attack2','Attack3']){
    const action=actions[id]=mixer.clipAction(clips[id]);
    if(!moves[id].loop){action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true}
  }
  const feet=makeFootPlants(rig),recoil=makeGateHitRecoil(model);
  const sweepHome=model.position.clone(), planted=new T.Vector3(), ankle=new T.Vector3();
  const correction=new T.Vector3();
  const starMotion=createStarFallMotion(rig,sweepHome);
  const eyelid={value:0},gold={value:new T.Vector3()},armor=model.getObjectByProperty('isSkinnedMesh',true).material;
  const priorShader=armor.onBeforeCompile;
  armor.onBeforeCompile=function(shader,renderer){
    priorShader.call(this,shader,renderer);
    shader.uniforms.eyelid=eyelid;
    // The face has no eyelid joints. Shade the lids in bind space so they
    // remain attached during the nod and are absent from ordinary combat.
    shader.vertexShader='varying vec3 restPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n restPoint=position;');
    shader.fragmentShader='varying vec3 restPoint; uniform float eyelid;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(eyelid>.001&&restPoint.z>0.){
        float luma=dot(outgoingLight,vec3(.30,.59,.11));
        float x=(abs(restPoint.x)-.024)/.021;
        float y=restPoint.y-1.309-.007*x;
        float cap=1.-smoothstep(.64,1.14,length(vec2(x,y/.014)));
        float crease=y+.004-.003*x*x;
        float seal=smoothstep(.0001,.0019,abs(crease)-.016*(1.-eyelid));
        vec3 lid=vec3(.32,.136,.064)*(.69+.33*clamp(1.-abs(y)*95.,0.,1.)+.18*min(luma,1.));
        lid*=.20+.80*smoothstep(.00035,.0019,abs(crease));
        outgoingLight=mix(outgoingLight,lid,cap*(1.-smoothstep(.05,.7,1.-eyelid)*(1.-seal)));
        outgoingLight*=1.-.32*eyelid;
      }
      #include <opaque_fragment>`);
  };
  armor.customProgramCacheKey=()=>'sage-illuminated-v3';
  gild(armor,gold,true);
  const face=model.getObjectByName('mixamorigHead');
  const baseFace=new T.Quaternion();
  let palms,nodding=false;
  function unpose(){
    if(!nodding)return;
    face.quaternion.copy(baseFace);nodding=false;
  }
  const normalScale=model.scale.clone();
  function restoreSize(){unpose();palms?.reset();gold.value.setScalar(0);eyelid.value=0;model.scale.copy(normalScale);model.position.copy(sweepHome)}
  let support=null;
  function followSweepFoot(t,linked){
    // Translate the visual root about the supporting ankle while the hero turns.
    // Capture the other foot at touchdown, then unwind the offset during recovery.
    // During the recall chain the leap replaces the long sweep recovery.
    // Transfer weight off the pivot ankle as the turn finishes, before
    // the vault acquires its own support. Keep the standalone sweep intact.
    if(linked&&t>=strike.release+.10){model.position.copy(sweepHome);return}
    if(t>strikeTime(1.07)){
      model.position.lerpVectors(sweepHome,correction,1-T.MathUtils.smoothstep(t,strikeTime(1.07),strike.duration));
      return;
    }
    const leg=rig.legs.find(l=>l.side===(t<strike.windup||t>=strikeTime(.75)?-1:1));
    leg.end.getWorldPosition(ankle);
    if(support!==leg){support=leg;planted.copy(ankle)}
    hero.worldToLocal(ankle);
    model.position.add(hero.worldToLocal(correction.copy(planted)).sub(ankle).setY(0));
    if(linked){
      const weight=1-T.MathUtils.smoothstep(t,strike.drive+.33,strike.release+.10);
      correction.subVectors(model.position,sweepHome);
      const reach=correction.length();
      if(reach>.42)correction.setLength(.42+.20*Math.tanh((reach-.42)/.20));
      model.position.copy(sweepHome).addScaledVector(correction,weight);
      leg.end.getWorldPosition(planted);
    }
    correction.copy(model.position);
  }
  const layers=Object.values(actions).map(action=>({action,from:0}));
  let id='Idle',clock=0,blendAge=0,blendDuration=0,repeatedLight;
  function play(next,travel=0,yaw=0){
    if(id==='Roll')pivot(0);
    if(id==='GreatSage')restoreSize();
    if(id==='StarFall'||next==='StarFall')starMotion.reset();
    if(next==='SweepingStrike'){support=null;correction.copy(sweepHome)}
    if(next==='Clinch')recoil.reset();
    if(next==='Clinch'||next==='Attack1'||moves[next].advance)feet.startCombo();
    if(next==='HeavyAttack')feet.plant(next,travel,yaw);
    if(next==='Attack1'&&id===next){
      if(!repeatedLight){
        const clip=clips.Attack1;
        repeatedLight=mixer.clipAction(new T.AnimationClip('Attack1 repeat',clip.duration,clip.tracks));
        repeatedLight.setLoop(T.LoopOnce,1);repeatedLight.clampWhenFinished=true;
        layers.push({action:repeatedLight,from:0});
      }
      [actions.Attack1,repeatedLight]=[repeatedLight,actions.Attack1];
    }
    // A quick run-to-walk-to-strike must continue the current mixture.
    // Starting another two-way fade can pop a nearly faded layer to 100%.
    for(const layer of layers){
      const a=layer.action;
      layer.from=a.isScheduled()?a.getEffectiveWeight():0;
    }
    blendAge=0;
    const quick=moves[next].blocking||moves[next].reaction||evasions[next];
    const fromLight=id==='Attack1'||id==='RushCombo'||id==='Counter';
    if(id==='SweepingStrike'&&next==='StarFall')blendDuration=.083;
    else if(quick)blendDuration=.065;
    else if(moves[next].loop)blendDuration=fromLight?.12:.17;
    else if(next==='Attack1'||next==='RushCombo')blendDuration=.08;
    else blendDuration=next==='SweepingStrike'?.085:next==='StarFall'?.058:.115;
    id=next;
    actions[next].reset().play();
    if(next==='GreatSage'){
      // Keep the skill clock running, but carry the live breathing cycle into flight.
      actions.GreatSage.setEffectiveWeight(0);
      if(!actions.Idle.isScheduled())actions.Idle.reset().setEffectiveWeight(0).play();
    }
  }
  function blend(dt){
    const casting=id==='GreatSage';
    if(casting && blendAge>=blendDuration && actions.Idle.isScheduled()){
      const weight=T.MathUtils.smoothstep(actions.GreatSage.time+dt,.12,.30);
      actions.GreatSage.setEffectiveWeight(weight);
      actions.Idle.setEffectiveWeight(1-weight);
      if(weight===1)actions.Idle.stop();
    }
    if(blendAge>=blendDuration)return;
    const target=actions[casting?'Idle':id];
    blendAge=Math.min(blendDuration,blendAge+dt);
    const mix=T.MathUtils.smoothstep(blendAge,0,blendDuration);
    for(const {action,from} of layers){
      if(casting&&action===actions[id])continue;
      if(action!==target&&!action.isScheduled())continue;
      action.setEffectiveWeight(T.MathUtils.lerp(from,action===target?1:0,mix));
      if(mix===1&&action!==target)action.stop();
    }
  }
  return {rig,play,
    recoil:recoil.start,restoreFeet:feet.restore,plantClinch:feet.solveClinch,
    enter(){starMotion.reset();restoreSize();recoil.reset();pivot(0);feet.restore();mixer.stopAllAction();id='Idle';blendDuration=0;actions.Idle.reset().setEffectiveWeight(1).play();source.parent.visible=false;model.visible=true;clock=0;mixer.update(0);rig.lockGrips()},
    leave(){starMotion.reset();restoreSize();recoil.reset();pivot(0);model.visible=false;source.parent.visible=true;mixer.stopAllAction()},
    spinCloth(dt,t){
      const tuck=T.MathUtils.smoothstep(t,.33,.83)*(1-T.MathUtils.smoothstep(t,1.23,1.67));
      clock+=dt;
      rig.animateCloth(clock,false,dt,.58*tuck,.21*tuck);
    },
    step(dt,walk,tip,heel,linked=false){
      const walking=walk.weight>.08;
      // The last turn of the staff plays only while standing still.
      const returning=id==='Knockdown'&&actions[id].time>=moves[id].release;
      if(moves[id].loop||(returning&&(walking||actions[id].time>=moves[id].duration))){
        let next=walking?'Walk':'Idle';
        if(walking&&walk.running){
          const heading=walk.yaw??0;
          const lateral=Math.sin((walk.focusYaw??0)-heading);
          // Hysteresis keeps small changes of bearing from restarting a fade.
          const crossing=id==='RunLeft'||id==='RunRight';
          const side=Math.abs(lateral)>(crossing?.59:.76);
          next=side?(lateral>0?'RunLeft':'RunRight'):'Run';
        }
        if(id!==next)play(next);
      }
      feet.restore();
      blend(dt);
      let runWeight=0;
      for(const gait of gaits){
        const action=actions[gait];
        if(action.enabled&&action.isScheduled()){
          action.time=walk.phase*moves[gait].duration;
          action.paused=true;
          if(gait!=='Walk')runWeight+=action.getEffectiveWeight();
        }
      }
      recoil.restore();unpose();
      if(id==='GreatSage')palms?.restore();
      mixer.update(dt);
      const sec=id==='GreatSage'?greatSage.story(actions[id].time):0;
      if(id==='GreatSage'){
        const t=greatSage.phase(sec),step=T.MathUtils.smoothstep;
        // Nod independently of the spine. The mixer restores the base rotation every tick.
        eyelid.value=step(sec,.15,.31)*(1-step(sec,1.02,1.21));
        baseFace.copy(face.quaternion);nodding=true;
        face.rotateX(.165*(1-step(sec,1.10,1.58))+.205*step(sec,3.59,5.2)*(1-step(sec,6.10,9.84))-.065*step(sec,9.84,12.21)*(1-step(sec,15.32,15.88)));
        const sweep=step(sec,11.82,13.90)*(1-step(sec,13.93,14.86));
        const charge=step(sec,greatSage.raise,16.16);
        const flare=step(sec,greatSage.land-.12,greatSage.land)*(1-step(sec,greatSage.land+.04,greatSage.land+.33));
        const reveal=greatSage.manifestGlow(sec);
        const giant=Math.max(reveal,step(t,1.39,1.47))*(1-step(t,2.75,3.19));
        gold.value.set(
          giant*(.52+.44*reveal+.26*sweep+.48*charge),
          .76*reveal+.41*sweep+charge,
          Math.max(.32*reveal,flare)
        );
        model.position.copy(sweepHome);model.position.y+=greatSage.lift(t,actions[id].time);
        model.scale.copy(normalScale).multiplyScalar(greatSage.size(t));
      }
      if(runWeight>0)feet.solveRun(walk.phase,runWeight,gateRunStride);
      if(moves[id].advance)feet.solveRise(actions[id].time,moves[id].pivot);
      if(id==='Roll')pivot(actions.Roll.time);
      if(id==='SweepingStrike')followSweepFoot(actions[id].time,linked);
      if(id==='Attack1')feet.solveCombo(actions[id].time/gateComboPace);
      if(id==='HeavyAttack')feet.solve(id,actions[id].time);
      recoil.step(dt);
      const falling=id==='StarFall',starTime=actions.StarFall.time;
      if(falling)starMotion.prepare(starTime);
      const fist=runWeight>=.5||falling;
      const relax=id==='GreatSage'?T.MathUtils.smoothstep(actions[id].time,.22,1.28)*
        (1-T.MathUtils.smoothstep(sec,15.32,15.56)):0;
      // As the palm IK releases, keep the cuff outside the shaft. Fade
      // the roll with the outgoing clip, including the blend back to idle.
      const sage=actions.GreatSage;
      const roll=sage.isScheduled()?1.65*sage.getEffectiveWeight()*
        T.MathUtils.smoothstep(greatSage.story(sage.time),17.44,17.68):0;
      const fallTime=id==='Knockdown'?actions.Knockdown.time:0;
      const contact=T.MathUtils.smoothstep(fallTime,.215,.313);
      const brace=contact*(1-T.MathUtils.smoothstep(fallTime,.615,.752));
      rig.lockGrips(actions.Walk.isScheduled()?actions.Walk.getEffectiveWeight():0,dt,fist,relax,roll,brace);
      if(falling){
        const vaultPhase=starTime<starfall.pushOff?
          .277*T.MathUtils.smoothstep(starTime,0,starfall.pushOff):
          Math.min(.63,.277+.353*(starTime-starfall.pushOff)/(starfall.land-starfall.pushOff));
        starMotion.finish(starTime,dt);
        vaultRoll(vaultPhase,dt);
      }
      if(id==='GreatSage'){
        palms??=sageHands(rig,gold);
        const blend=T.MathUtils.smoothstep(actions[id].time,.13,.37)*(1-T.MathUtils.smoothstep(sec,17.57,17.8));
        const extend=T.MathUtils.smoothstep(sec,13.42,13.75)*(1-T.MathUtils.smoothstep(sec,15.48,15.70));
        const flex=.37+.62*T.MathUtils.smoothstep(sec,11.58,13.16)-.33*T.MathUtils.smoothstep(sec,14.02,14.61)
          +.31*T.MathUtils.smoothstep(sec,15.45,15.91)-.60*T.MathUtils.smoothstep(sec,17.07,17.65);
        if(blend>0)palms.fit(dt,blend,extend,flex);
      }
      rig.tip.getWorldPosition(tip);rig.heel.getWorldPosition(heel);
      const rollTime=id==='Roll'?actions.Roll.time:0;
      const fold=T.MathUtils.smoothstep(rollTime,.105,.235)*(1-T.MathUtils.smoothstep(rollTime,.46,.605));
      const prone=T.MathUtils.smoothstep(fallTime,.23,.427)*(1-T.MathUtils.smoothstep(fallTime,.50,.628));
      clock+=dt;rig.animateCloth(clock,false,dt,fold,prone);
      const energy=id==='GreatSage'?T.MathUtils.smoothstep(sec,11.83,12.86)*(1-T.MathUtils.smoothstep(sec,16.97,17.61)):falling?starfall.glow(starTime):0;
      rig.updateStrike(dt,id==='SweepingStrike'?actions[id].time:-1,energy);
    }
  };
}
