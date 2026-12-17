import {createReturn,flyingStaff} from './gate-return.js?v=3';
import {makeSolo,soloDuration} from './gate-solo.js?v=arc2';
import {createCrescent} from './gate-crescent.js';
import {eclipse} from './yangjian-eclipse.js?v=eye-light';
import {createClinch,clinchDuration,clinchPoseTime} from './gate-clinch.js?v=body';
import {guardArena,duelArena} from './gate-arena.js';
import {createSoldierFactory,loadEnemyLibrary} from './gate-enemy-motion.js?v=nova';
import {makeGateHitRecoil} from './gate-hit-recoil.js?v=weight1';
import {yangjianMoves as poses,airborneHeight,bodyTurn,yangjianSize} from './yangjian-moves.js?v=nova';
import {makeYangjianSteps} from './yangjian-locomotion.js?v=clinch1';
import {makeRiptideThrow} from './yangjian-throw.js';
import {createYangjianEffects} from './yangjian-effects.js?v=gold-light1';
import {createImpactMist} from './storm-mist.js?v=storm-light';
import {createCloudMotion} from './gate-cloud-motion.js?v=weight1';
import {sweepingStrike as strike,strikePhase,strikeTime} from './sweeping-strike.js?v=skill-links';
import {steps} from './gate-footwork.js?v=skill-rage';
import {gateCombatMoves} from './gate-fighter.js?v=recall-step';
import {createGateDragon,dragonForm} from './gate-dragon.js?v=auto-lock';
import {createGreatSage} from './gate-great-sage.js?v=volume-pass';
import {greatSage,starfall,makeStarRings} from './gate-starfall.js?v=skill-links';
import * as T from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {createEffects} from './combat/arena.js';
import {axeWaveDuration,createGateSweepEffects} from './gate-sweep-effects.js?v=contact-wake';

import {inWindow} from './combat/moves.js';
import {capsuleContact} from './combat/contact.js';

const waveSize=8,waveCount=2,maxHealth=50;
const moves={...gateCombatMoves,DragonForm:dragonForm};
export const maxRage=100;
export const sageName='法相天地';
const skillCosts={recall:flyingStaff.cost,starfall:12,dragon:18,sage:maxRage,ultimate:25};
export function skillRageCost(kind){return skillCosts[kind]??0}
const quickStrikes=new Set(['Attack1','RushCombo','Counter']);
const signedAngle=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
// Summons reuse an existing casting clip, but have their own travel, lock and recovery.
const yangjianMoves={...poses,
  whirl:{...poses.whirl,label:'游龙三式'},surge:{...poses.surge,label:'翻云四式'},
  slam:{...poses.slam,label:'虚实破阵'},seal:{...poses.seal,label:'天眼·定身术'},
  storm:{...poses.storm,label:'九霄雷动',range:18},
  tiger:{...poses.dash,label:'白虎逐影',anim:'dash',range:6.4,active:[.82,1.09],drive:[.27,1.19],
    duration:1.64,lock:true,mark:1.06,radius:1.42,recovery:.94},
};
import {judgmentCrosses} from './yangjian-judgment.js';
import {duel,sealDuration,battleState,turnToward,answer,openSide,
  chooseExchange,chooseSpell,commitExchange,isSpell,recordSpellRelease,spellTempo,aimStrength,predictTarget,
  approachRange,pairedSteps,guardExit,afterStep,disengaging,styleOf,
  observe,readFollowup,recoverDistance,openingTime,dodgeRate,dodgeDistance,dodgeSide} from './yangjian-duel.js?v=weight1';
import {sound} from './duel-sound.js?v=audio3';

const floor=16.76,up=new T.Vector3(0,1,0);
// At half health, follow through the wind-up but leave the final dodge window.
const focusedLock={bow:.70,hound:.67,seal:.70,swords:.85,vault:.82,
  axe:1.46,tempest:1.60,tiger:.58};
const groundTargetFreeze={bow:.84,hound:.46,seal:.52,swords:.72,vault:.62,
  axe:.94,tempest:1.19,tiger:.19};
// A short circling step in the existing recovery. Leave a clear opening
// after contact, with no extra damage or invulnerability during the turn.
const recoverySteps={
  dash:[.86,1.34,.63],cleave:[.94,1.42,.71],palm:[.88,1.34,.51],
  whirl:[2.08,2.47,.53],breaker:[2.19,2.80,.67],surge:[3.84,4.36,.70]
};

function lightCharacter(model){
  model.traverse(part=>{
    if(!part.isMesh||!part.material.isMeshStandardMaterial)return;
    part.receiveShadow=true;
    if(part.isSkinnedMesh)part.castShadow=true;
  });
}
function healthBar(enemy,color){
  lightCharacter(enemy.body);
  const bar=new T.Group();bar.position.y=enemy.height+.24;enemy.anchor.add(bar);
  const bg=new T.Mesh(new T.PlaneGeometry(1.05,.095),new T.MeshBasicMaterial({color:0x302329,side:T.DoubleSide}));
  const fill=new T.Mesh(new T.PlaneGeometry(1,.055),new T.MeshBasicMaterial({color,side:T.DoubleSide}));
  fill.position.z=.012;bar.add(bg,fill);
  return Object.assign(enemy,{bar,fill,color});
}
export function createGateSkirmish(scene,reflection,notify,densityMap,useEtc2,renderer){
  const bossFx=createYangjianEffects(scene,reflection,{floor});
  bossFx.eclipse.pulse=new T.Vector2();
  const {array,weatherField}=bossFx;
  const weatherOrigin=new T.Object3D();
  let weatherStrikeIn=1.8;
  const root=new T.Group();root.name='南天门守军';root.visible=false;scene.add(root);
  const guards=[],fx=createEffects(scene),sweepFx=createGateSweepEffects(scene,floor),contact=new T.Vector3();
  const mist=createImpactMist(sweepFx.layer,densityMap);
  const crescent=createCrescent(sweepFx.layer);
  const arcTarget=new T.Vector3();
  let launched=false,launchBase=0;
  const clouds=sweepFx.cloudMotion=createCloudMotion();
  const dragon=createGateDragon(scene,sweepFx.layer,densityMap,useEtc2),previousNose=new T.Vector3();
  const recall=createReturn(scene,sweepFx.layer);
  let recallCooldown=0;
  const sage=createGreatSage(scene,sweepFx.slash,renderer);
  sweepFx.sageWave=sage.deckWave;
  sweepFx.renderSageCloud=sage.renderCloud;
  Object.defineProperty(sweepFx,'sageActive',{get:()=>phase==='active'&&move==='GreatSage'});
  let sageCooldown=0,sweepCooldown=0,dragonCooldown=0;
  let dragonHits=0,dragonNextHit=0;
  const dragonAim=new T.Vector3();
  const aimPoint=new T.Vector3();
  const starRings=makeStarRings(sweepFx.slash),starCentre=new T.Vector3();
  const escapeDir=new T.Vector3();
  const blockPoint=new T.Vector3();
  let solo=null,soloTime=0;
  let clinch=null,blockFollow=null,lastLeft=false;
  const caught=()=>moves[move]?.blocking&&move!=='Block'&&move!=='BlockAgain';
  let cancelEvade=null,queuedRoll=null,queuedAttack=null,reaction=null,comboFollow=null;
  let preciseEvade=false;
  let cleanView=false,bound=0,boundYaw=0,heroHead,heroHips;
  let phase='waiting',hp=maxHealth,move=null,time=0,invul=0,fighter=null;
  let rage=0;
  function gainRage(points){
    const wasFull=rage===maxRage;
    rage=Math.min(maxRage,rage+points);
    if(!wasFull&&rage===maxRage)sound('rise');
  }
  function hasRage(cost,showHint=false){
    if(rage>=cost)return true;
    if(showHint)notify(cost===maxRage?`怒气满后可释放${sageName}`:`怒气不足，需 ${cost} 点`);
    return false;
  }
  // Count one successful stroke per contact window, including crowd hits.
  function rewardStrike(){
    if(hit.size)return;
    if(move==='Attack1'||move==='RushCombo'||move==='Counter')gainRage(12);
    else if(move==='HeavyAttack')gainRage(16);
  }
  let wave=0,waveDelay=0,waveAge=0,bossRound=false,bossEnemy,enemies=guards,attempt=0;
  const lastTip=new T.Vector3(),lastHeel=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
  const lower=new T.Vector3(),upper=new T.Vector3();
  const blade=new T.Vector3(),grip=new T.Vector3(),lastBlade=new T.Vector3(),lastGrip=new T.Vector3();
  const barNdc=new T.Vector3(),heroNdc=new T.Vector3();
  const swingDirection=new T.Vector3(),spinCentre=new T.Vector3();
  const staffHand=new T.Vector3(),lastHand=new T.Vector3();
  const playerPush=new T.Vector3(),enemyPush=new T.Vector3();
  const hitPoint=new T.Vector3(),torso=new T.Vector3(),offset=new T.Vector3();
  // The sweep returns the first point in the forgiving gameplay capsule.
  // Keep that test intact, but put the sparks on the *posed* silhouette.
  function visibleHit(point,hips,head,radius){
    hips.getWorldPosition(hitPoint);
    head.getWorldPosition(torso).sub(hitPoint);
    const t=offset.subVectors(point,hitPoint).dot(torso)/Math.max(.01,torso.lengthSq());
    hitPoint.addScaledVector(torso,T.MathUtils.clamp(t,-.46,.86));
    return hitPoint.add(offset.subVectors(point,hitPoint).clampLength(0,radius));
  }
  let playerKick=0,impactAge=1,impactForce=0,hurtAge=1,hurtForce=0;
  let sweepYaw=0,bufferedLight=false,lightBeats=1,crowd=0;
  let sampled=false,hold=0,turnedFrom=0,turn=0,travel=0,hitIndex=-1;
  const ease=T.MathUtils.smoothstep;
  const hit=new Set();
  const loader=new GLTFLoader();
  let readyPromise;
  function loadGuards(){
    bossFx.prepareTiger();
    dragon.prepare();
    readyPromise??=Promise.all([
      loader.loadAsync('./assets/天降.glb'),
      loadEnemyLibrary(loader),loader.loadAsync('./combat/guard-locomotion.glb'),
      loader.loadAsync('./assets/heaven-soldier-fist.glb')
    ]).then(([asset,donor,locomotion,fist])=>{
        const create=createSoldierFactory(asset.scene,donor,reflection,locomotion,fist.scene.getObjectByProperty('isMesh',true));
        const recruits=Array.from({length:waveSize},(_,i)=>{
          const soldier=create(i),anchor=new T.Group();
          anchor.name='天兵 '+(i+1);anchor.add(soldier.body);anchor.visible=false;
          const paceScale=1+Math.sin(i*2.4)*.065;
          return healthBar({...soldier,anchor,boss:false,paceScale},0xdf6553);
        });
        root.add(...recruits.map(g=>g.anchor));
        guards.push(...recruits);
        return true;
      }).catch(e=>{
        readyPromise=null;console.warn('南天门守军加载失败',e);return false;
      });
    return readyPromise;
  }
  function stand(g,max,delay){
    g.body.position.set(0,0,0);
    g.body.rotation.set(0,0,0);
    g.recoil?.reset();g.motion.reset();
    Object.assign(g,{max,hp:max,delay,cool:.36+delay*.73,stun:0,fall:0,
      sweptAway:false,launched:false,lunge:0,strikingWith:null,spearHit:false,kick:0,aimX:0,aimZ:1,speed:0});
    g.fill.scale.x=1;g.fill.position.x=0;g.fill.material.color.setHex(g.color);g.bar.visible=true;
  }
  function releaseWave(origin){
    wave++;waveAge=0;
    guards.forEach((g,i)=>{
      const angle=i*Math.PI/4+(wave===2?Math.PI/8:0),radius=i%2===0?9.3:11.1;
      // Leave enough room for rear arrivals even when the player stands at the arena edge.
      const x=T.MathUtils.clamp(origin.x,-8.5,8.5)+Math.sin(angle)*radius;
      const z=T.MathUtils.clamp(origin.z,-14,3)+Math.cos(angle)*radius;
      g.anchor.position.set(x,floor,z);g.anchor.visible=false;
      g.anchor.rotation.y=Math.atan2(origin.x-x,origin.z-z);
      stand(g,wave===1?2:3,(i%4)*.31+(i>=4?.23:0));
    });
  }
  function reset(){
    solo?.restore();solo=null;
    clinch?.restore();
    dragon.root.visible=dragon.fire.root.visible=false;
    rage=0;preciseEvade=false;
    recall.reset();recallCooldown=dragonCooldown=sageCooldown=sweepCooldown=0;sage.reset();comboFollow=null;
    clinch=null;blockFollow=null;reaction=cancelEvade=queuedRoll=queuedAttack=null;bound=0;cleanView=false;phase='waiting';crowd=0;sweepFx.active=false;hp=maxHealth;move=null;wave=waveDelay=waveAge=0;
    crescent.reset();launched=false;
    hold=invul=time=playerKick=0;impactAge=hurtAge=1;sampled=bufferedLight=false;hit.clear();fx.reset();sweepFx.reset();bossFx.reset();array.reset();mist.reset();clouds.reset();
    if(bossRound){endBossGesture(bossEnemy);bossEnemy.bar.visible=false}
    bossRound=false;enemies=guards;root.visible=false;fighter?.leave();
  }
  function begin(origin){
    if(!fighter||guards.length!==waveSize||phase==='active')return false;
    reset();releaseWave(origin);root.visible=true;phase='active';sweepFx.active=true;fighter.enter();notify('天兵从四面合围');return true;
  }
  function beginBoss({actor,model,motion,height,weapon,tip},showcase=false){
    if(!fighter||phase!==(showcase?'waiting':'cleared'))return false;
    weatherStrikeIn=1.8;
    rage=0;preciseEvade=false;
    recall.reset();recallCooldown=dragonCooldown=sageCooldown=sweepCooldown=0;sage.reset();comboFollow=null;
    const boss=bossEnemy??=healthBar({anchor:actor,body:model,motion,height,weapon,tip,impact:new T.Vector3(),recoil:makeGateHitRecoil(model),boss:true},0xffb44f);
    boss.steps??=makeYangjianSteps(model);
    boss.castProp??=makeRiptideThrow(boss);
    boss.castProp.reset();
    boss.steps.reset();
    clinch=null;blockFollow=null;reaction=cancelEvade=queuedRoll=queuedAttack=null;bound=0;stand(boss,duel.life,0);
    crescent.reset();launched=false;
    hold=time=0;hit.clear();sampled=bufferedLight=false;
    Object.assign(boss,battleState(attempt++),{answerAt:0,
      hand:model.getObjectByName('mixamorigLeftHand'),foot:model.getObjectByName('mixamorigLeftFoot'),
      head:model.getObjectByName('mixamorigHead'),lateralSpeed:0,gait:'idle'});
    setLift(boss,0);bossFx.reset();array.reset();hp=maxHealth;playerKick=0;impactAge=hurtAge=1;boss.cool=1.05;actor.visible=true;
    boss.hips=model.getObjectByName('mixamorigHips');
    boss.rightFoot=model.getObjectByName('mixamorigRightFoot');
    clouds.reset();
    bossRound=true;enemies=[boss];phase='active';sweepFx.active=true;invul=.7;
    if(showcase){
      boss.hp=70;boss.guard=18;boss.unhurt=-8;boss.enraged=true;boss.cool=10;
      rage=maxRage;cleanView=true;
    }
    fighter.enter();notify('杨戬迎战');return true;
  }
  function startMove(id,hero,walk){
    comboFollow=null;cancelEvade=null;bufferedLight=false;
    let best=4.1;
    turnedFrom=walk.yaw;turn=0;
    for(const g of enemies){
      if(g.hp<=0||!g.anchor.visible)continue;
      const p=g.anchor.position,dx=hero.position.x-p.x,dz=hero.position.z-p.z,d=Math.hypot(dx,dz);
      const delta=Math.atan2(dx,dz)-turnedFrom,angle=Math.atan2(Math.sin(delta),Math.cos(delta));
      if(d<best&&Math.abs(angle)<Math.PI*.48){best=d;turn=T.MathUtils.clamp(angle,-Math.PI*35/180,Math.PI*35/180)}
    }
    if((id==='SweepingStrike'&&bossRound&&best===4.1)||(recall.active&&id==='StarFall')){
      const delta=faceEnemy(hero,walk)-turnedFrom;
      turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    }
    travel=id==='HeavyAttack'?Math.min(steps[id].travel,Math.max(0,best-1.42)):0;
    if(id==='Attack1')lightBeats=1;
    sweepYaw=turnedFrom;move=id;time=0;hitIndex=-1;sampled=false;hit.clear();fx.cut();
    fighter.play(id,travel,turnedFrom+turn);
  }
  function faceEnemy(hero,walk,fallback=walk.yaw){
    let yaw=fallback,nearest=bossRound?Infinity:5;
    for(const g of enemies){
      if(!g.hp||!g.anchor.visible)continue;
      const p=g.anchor.position,dx=hero.position.x-p.x,dz=hero.position.z-p.z;
      const d=Math.hypot(dx,dz);
      if(d>.04&&d<nearest){nearest=d;yaw=Math.atan2(dx,dz)}
    }
    return yaw;
  }
  function evade(hero,walk,right,forward,roll){
    if(phase!=='active'||bound>0||clinch||move==='DragonForm')return;
    if(recall.active){
      if(move)return;
      recall.reset();
    }
    if(quickStrikes.has(move)){
      const {hits,takeoff,landing}=moves[move];
      const airborne=time>=takeoff&&time<landing;
      const current=hits.find(([start,end])=>time>=start&&time<end);
      const end=airborne?landing+.02:current?Math.min(current[1],time+.045):time;
      if(end>time||hold>0){
        comboFollow=null;bufferedLight=false;
        cancelEvade={right,forward,roll,end};
        return;
      }
    }
    if(hold>0)return;
    if(move){
      // A second tap during a short step commits to a roll on landing.
      if(moves[move].evade&&move!=='Roll'){
        queuedRoll=Math.hypot(right,forward)<.1?
          {right:escapeDir.x,forward:-escapeDir.z}:{right,forward};
        queuedAttack=null;
        return;
      }
      const recovery=move==='StarFall'?starfall.release:move==='HeavyAttack'?steps.HeavyAttack.release:moves[move].release??Infinity;
      if(!quickStrikes.has(move)&&time<recovery)return;
    }
    cancelEvade=comboFollow=null;
    const focus=faceEnemy(hero,walk);
    if(Math.hypot(right,forward)<.1){
      escapeDir.set(Math.sin(focus),0,Math.cos(focus)).multiplyScalar(roll?-1:1);
    }else escapeDir.set(right,0,-forward).normalize();
    const side=escapeDir.x*Math.cos(focus)-escapeDir.z*Math.sin(focus);
    const ahead=-escapeDir.x*Math.sin(focus)-escapeDir.z*Math.cos(focus);
    move=roll||ahead>.68?'Roll':ahead<-.68?'Retreat':side<0?'SlipLeft':'SlipRight';
    const yaw=move==='Roll'?Math.atan2(-escapeDir.x,-escapeDir.z):focus;
    turnedFrom=walk.yaw;turn=Math.atan2(Math.sin(yaw-walk.yaw),Math.cos(yaw-walk.yaw));
    time=0;preciseEvade=bufferedLight=sampled=false;queuedRoll=queuedAttack=null;
    fx.cut();sweepFx.cut();fighter.play(move);
  }
  function arena(){return bossRound?duelArena:guardArena}
  function displaceHero(hero,walk,dx,dz){
    const field=arena(),x=field.x(walk.x+dx),z=field.z(walk.z+dz);
    hero.position.x+=x-walk.x;hero.position.z+=z-walk.z;
    walk.x=x;walk.z=z;
  }
  function moveEvade(hero,walk,spec,before){
    const {distance,push,land}=spec.evade;
    const d=distance*(ease(time,push,land)-ease(before,push,land));
    displaceHero(hero,walk,escapeDir.x*d,escapeDir.z*d);
    if(before<push&&time>=push||before<land&&time>=land){
      mist.burst(a.copy(hero.position).setY(floor+.39),-escapeDir.x,-escapeDir.z, time>=land?.69:.49);
    }
  }
  function moveDragon(hero,walk,input,before){
    const [launch,brake]=dragonForm.charge;
    let distance=dragonForm.distance*(ease(time,launch,brake)-ease(before,launch,brake));
    const target=bossRound&&bossEnemy.hp>0?bossEnemy.anchor.position:null;
    const steerTime=Math.max(0,Math.min(time,dragonForm.restore)-Math.max(before,dragonForm.change));
    let heading=walk.yaw;
    if(bossRound){
      distance=0;
      if(target){
        const x=target.x-hero.position.x,z=target.z-hero.position.z;
        const gap=Math.hypot(x,z);
        const delta=gap>.01?signedAngle(Math.atan2(-x,-z)-walk.yaw):0;
        const turnLimit=dragonForm.lockTurn*(time-before);
        const turn=T.MathUtils.clamp(delta,-turnLimit,turnLimit);
        walk.yaw+=turn;
        heading+=turn*.5;
        const approach=Math.max(0,gap-dragonForm.breathDistance);
        const facing=Math.max(0,Math.cos(delta));
        distance=Math.min(approach,steerTime*dragonForm.pursuitSpeed*facing);
        dragonAim.copy(target).y+=1.15+bossEnemy.liftHeight;
      }
    }else{
      const magnitude=Math.hypot(input.right,input.forward);
      if(steerTime>0&&magnitude>.1){
        const delta=signedAngle(Math.atan2(-input.right,input.forward)-walk.yaw);
        const limit=dragonForm.turnSpeed*steerTime;
        const turn=T.MathUtils.clamp(delta,-limit,limit);
        heading+=turn*.5;
        walk.yaw+=turn;
        distance=Math.max(distance,dragonForm.flightSpeed*steerTime)*Math.min(1,magnitude);
      }
    }
    displaceHero(hero,walk,-Math.sin(heading)*distance,-Math.cos(heading)*distance);
    hero.rotation.y=walk.yaw;
    previousNose.copy(dragon.nose);
    dragon.pose(hero,walk.yaw,time,target?dragonAim:null,!bossRound||!!target);
    if((before<dragonForm.change&&time>=dragonForm.change)||(before<dragonForm.restore&&time>=dragonForm.restore)){
      mist.burst(a.copy(hero.position).addScaledVector(up,.65),0,1,1.6);
    }
  }
  function steerLight(hero,walk,input,spec,before,dt){
    // Track the stick during the draw and each change of direction, then
    // keep the swing heading fixed while the staff is dealing damage.
    const opening=before<spec.hits[0][0];
    let between=false;
    for(let i=1;i<lightBeats;i++){
      if(before>=spec.hits[i-1][1]&&before<spec.hits[i][0])between=true;
    }
    if(!opening&&!between)return;
    const target=Math.hypot(input.right,input.forward)>.12?
      Math.atan2(-input.right,input.forward):faceEnemy(hero,walk);
    const limit=(opening?15:11)*dt;
    walk.yaw+=T.MathUtils.clamp(signedAngle(target-walk.yaw),-limit,limit);
    hero.rotation.y=walk.yaw;
  }
  function resumeMovement(walk){
    fighter.play(walk.weight>.08?(walk.running?'Run':'Walk'):'Idle');
  }
  function evadeProtection(){
    const safe=moves[move]?.evade?.safe;
    return Boolean(safe&&time>=safe[0]&&time<safe[1]);
  }
  function protectedPlayer(){
    if(move==='GreatSage'&&time<greatSage.duration-.35)return true;
    if(move==='DragonForm'&&time>=dragonForm.change&&time<dragonForm.restore)return true;
    if(move==='StarFall'&&starfall.lift(time,fighter.rig.model.scale.x)>.85)return true;
    return invul>0||evadeProtection();
  }
  function rewardEvade(hero){
    if(preciseEvade)return;
    preciseEvade=true;
    gainRage(8);
    hold=Math.max(hold,.032);
    mist.burst(contact,escapeDir.x,escapeDir.z,.68,true);
    clouds.impact(hero.position,.58,escapeDir);
    sound('evade');
  }
  function canFollowEvade(){
    const evade=moves[move]?.evade;
    return evade&&!queuedRoll&&time>=evade.land-.16;
  }
  function lightMove(walk){
    if(canFollowEvade())return 'Counter';
    return !move&&walk.running&&walk.weight>.25?'RushCombo':'Attack1';
  }
  function comboWindow(){
    if(phase!=='active'||bound||recall.active||cancelEvade||!hit.size)return null;
    const heavy=move==='HeavyAttack';
    if(!heavy&&move!=='Attack1'&&move!=='RushCombo'&&move!=='Counter')return null;
    const hits=moves[move].hits,beat=hits[hitIndex];
    if(!beat)return null;
    const [start,end]=beat;
    if(time<start||time>Math.min(end+.34,hits[hitIndex+1]?.[0]??Infinity))return null;
    const executeAt=heavy?steps.HeavyAttack.release:
      Math.max(end+.025,move==='Attack1'&&hitIndex===hits.length-1?moves.Attack1.landing+.045:0);
    return {heavy,executeAt};
  }
  function stormImpact(at,index,origin){
    if(index===0)sound('thunder');
    if(index<6){
      clouds.impact(at,index===0?1.23:.81);
      mist.burst(at,origin.x-at.x,origin.z-at.z,index?.86:1.23,true,true);
    }
  }
  function attack(hero,walk,kind){
    if(phase!=='active'||bound>0||move==='DragonForm')return;
    if(recall.active){
      if(kind==='light')recall.pull();
      return;
    }
    const cost=skillRageCost(kind);
    if(kind==='recall'){
      if(move||clinch||hold||recallCooldown>0||!hasRage(cost,true))return;
      let target=null,nearest=flyingStaff.range;
      for(const g of enemies){
        if(!g.hp||!g.anchor.visible)continue;
        const d=hero.position.distanceTo(g.anchor.position);
        if(d<=nearest){target=g;nearest=d}
      }
      if(!target){notify('回天棍 · 靠近目标');return}
      rage-=cost;recallCooldown=flyingStaff.cooldown;
      recall.begin(fighter,target,hero);
      walk.yaw=Math.atan2(hero.position.x-target.anchor.position.x,hero.position.z-target.anchor.position.z);
      startMove('Attack1',hero,walk);
      notify('回天棍');sound('rise');return;
    }
    if(clinch){
      if(kind==='light')blockFollow='Counter';
      return;
    }
    if(kind==='block'){
      if(bossRound&&moves[move]?.evade&&canFollowEvade()){
        queuedRoll=null;queuedAttack='block';return;
      }
      if(caught())blockFollow='BlockAgain';
      else if(bossRound&&quickStrikes.has(move)&&hit.has(bossEnemy)&&!comboFollow&&!cancelEvade&&
          (move!=='Attack1'||time<moves.Attack1.takeoff)){
        // Convert confirmed contact straight into a guard, even in hit stop.
        blockFollow=null;bufferedLight=false;startMove('Block',hero,walk);
      }else if(!move&&!hold){blockFollow=null;startMove('Block',hero,walk)}
      return;
    }
    if(moves[move]?.blocking){
      if(caught()&&kind==='light')blockFollow='Counter';
      return;
    }
    const onCooldown=(kind==='dragon'&&dragonCooldown>0)||
      (kind==='ultimate'&&sweepCooldown>0)||(kind==='sage'&&sageCooldown>0);
    if(onCooldown||!hasRage(cost,true))return;
    if(move){
      const spec=moves[move];
      if(kind==='heavy'||kind==='starfall'||kind==='ultimate'||kind==='sage'){
        const link=comboWindow();
        if(link&&!comboFollow&&(kind!=='heavy'||!link.heavy)){
          comboFollow={kind,executeAt:link.executeAt};
          return;
        }
      }
      if(kind!=='heavy'&&(canFollowEvade()||
          (kind==='light'&&spec.evade&&preciseEvade&&!queuedRoll)))queuedAttack=kind;
      if(kind==='light'&&!cancelEvade&&!comboFollow){
        if(move==='Attack1'){
          if(lightBeats<spec.hits.length)lightBeats++;
          else if(time>=spec.landing-.08)bufferedLight=true;
        }else if(spec.advance&&time>=spec.hits[0][0])bufferedLight=true;
      }
      return;
    }
    if(kind==='sage'){
      if(hold>0)return;
      let target=null,nearest=Infinity;
      for(const g of enemies){
        if(!g.hp||!g.anchor.visible)continue;
        const d=g.anchor.position.distanceToSquared(hero.position);
        if(d<nearest){target=g;nearest=d}
      }
      if(!target){notify('附近没有目标');return}
      rage-=cost;
      startMove('GreatSage',hero,walk);
      sage.begin(target);sageCooldown=greatSage.cooldown;
      sweepFx.cut();sound('rise');notify(sageName);return;
    }
    if(kind==='starfall'){
      if(hold>0)return;
      rage-=cost;
      startMove('StarFall',hero,walk);
      sweepFx.cut();sound('summon');
      return;
    }
    if(kind==='dragon'){
      if(hold>0)return;
      if(!dragon.ready){notify(dragon.failed?'白龙模型载入失败':'白龙模型载入中…');return}
      rage-=cost;
      move='DragonForm';time=0;turn=0;turnedFrom=walk.yaw;
      dragonHits=dragonNextHit=0;
      hit.clear();sampled=bufferedLight=false;fx.cut();sweepFx.cut();
      dragon.pose(hero,walk.yaw,0);
      dragonCooldown=dragonForm.cooldown;
      notify(bossRound?'白龙 · 锁定杨戬':dragonForm.label);sound('summon');
      return;
    }
    if(kind==='ultimate'){
      rage-=cost;
      startMove('SweepingStrike',hero,walk);sweepCooldown=strike.cooldown;notify('横扫千军');return;
    }
    if(kind==='light')startMove(lightMove(walk),hero,walk);
  }
  const contactMotion=new T.Vector3(),segment=new T.Vector3(),delta=new T.Vector3();
  // A spinning segment can travel in opposite directions at its ends.
  // Interpolate displacement at the point which actually touched.
  function sampleMotion(start,end,oldStart,oldEnd,trim=0){
    segment.subVectors(b,a);
    const u=T.MathUtils.clamp(delta.subVectors(contact,a).dot(segment)/Math.max(.0001,segment.lengthSq()),0,1);
    contactMotion.subVectors(start,oldStart).lerp(delta.subVectors(end,oldEnd),trim+(1-trim)*u);
  }
  function contactTwist(push,centre){
    const side=push.z*contactMotion.x-push.x*contactMotion.z;
    const lever=(contact.z-centre.z)*push.x-(contact.x-centre.x)*push.z;
    const lateral=side/Math.max(.012,contactMotion.length());
    push.set(push.x+.58*lateral*push.z,0,push.z-.58*lateral*push.x).normalize();
    return T.MathUtils.clamp(1.35*lateral+.85*lever,-1,1);
  }
  function touches(g,p,tip,heel,from,to){
    const lift=g.boss?g.liftHeight:0;
    const height=g.boss&&!g.body.visible?2.15:g.height;
    lower.copy(p);lower.y+=lift+height*.21;upper.copy(p);upper.y+=lift+height*.84;
    const n=Math.max(1,Math.ceil(Math.max(lastTip.distanceTo(tip),lastHeel.distanceTo(heel))*(to-from)/.12));
    const radius=(g.boss?.91*yangjianSize:.70)+(move==='SweepingStrike'?strike.contactMargin:0);
    for(let i=0;i<=n;i++){
      const t=T.MathUtils.lerp(from,to,i/n);
      a.lerpVectors(lastHeel,heel,t);b.lerpVectors(lastTip,tip,t);
      if(capsuleContact(a,b,lower,upper,contact)<radius*radius){
        if(g.boss)sampleMotion(heel,tip,lastHeel,lastTip);
        return true;
      }
    }
    return false;
  }
  let kickSide=1;
  function hitBeat(force,side=1){
    kickSide=side;
    impactAge=0;impactForce=force;
  }
  // Only direct, frontal contacts can be caught. Area damage and binding
  // keep their normal paths, including during the recoil from a catch.
  function catchStrike(g,damage,hero,camera){
    if(!moves[move]?.blocking||reaction||bound||time<.065||time>moves[move].duration-.16)return false;
    const dx=hero.position.x-g.anchor.position.x,dz=hero.position.z-g.anchor.position.z;
    const yaw=hero.rotation.y;
    if(dx*Math.sin(yaw)+dz*Math.cos(yaw)<.28*Math.hypot(dx,dz))return false;
    const perfect=!caught()&&time<=.225;
    const high=damage>=3||contact.y>hero.position.y+1.46||
      (g.boss&&g.strikingWith==='breaker');
    const side=dx*Math.cos(yaw)-dz*Math.sin(yaw);
    const left=move==='Block'?side>0:!lastLeft;
    lastLeft=left;
    reaction=high?'BlockHigh':left?'BlockLeft':'BlockRight';
    playerPush.set(dx,0,dz).normalize();
    const lock=g.boss&&!perfect&&high&&g.liftHeight<.035&&!bossFx.field.active&&
      !isSpell(g.strikingWith)&&!yangjianMoves[g.strikingWith].palm&&!yangjianMoves[g.strikingWith].kick;
    const force=perfect?1.05:high?.92:.61;
    playerKick=perfect?.65:high?5.3:2.25;
    if(perfect)gainRage(14);
    fighter.recoil(playerPush,perfect?.16:force*.44);
    if(g.boss){
      g.pushX=-playerPush.x;g.pushZ=-playerPush.z;
      g.repel=perfect?.42:lock?.12:.04;
      enemyPush.copy(playerPush).negate();
      g.recoil.start(enemyPush,perfect?.68:.22,left?.18:-.18);
      if(perfect){
        g.guard=Math.max(0,g.guard-14);g.unhurt=0;
        if(!g.guard)g.breakPending=true;
        else if(g.liftHeight<.035&&!isSpell(g.strikingWith)&&g.strikingWith!=='parry'){
          endBossGesture(g);g.strikingWith=null;g.choice=g.follow=null;
          beginStep(g,'compose',playerPush.x,playerPush.z);
        }
      }
    }
    // Localize the spark on the visible staff instead of the hurt capsule.
    const point=blockPoint.lerpVectors(lastHeel,lastTip,.5);
    if(g.boss&&g.weapon.visible){
      g.weapon.getWorldPosition(grip);g.tip.getWorldPosition(blade);
      capsuleContact(lastHeel,lastTip,grip,blade,point);
    }
    hold=Math.max(hold,perfect?.084:lock?.07:.038);
    if(lock)reaction='Clinch';
    hitBeat(force,left?.72:-.72);sound('guard');
    sweepFx.impact(point,camera,force+.36,playerPush,perfect?'clash':'guard');
    clouds.impact(hero.position,force,playerPush);
    mist.burst(point,playerPush.x,playerPush.z,force,true);
    notify(perfect?'完美格挡':lock?'角力':'格挡');
    return true;
  }
  function damagePlayer(impact,damage,attacker,hero,camera,lightning=false,melee=false){
    comboFollow=null;
    hp=Math.max(0,hp-damage);invul=1.05;
    if(hp)gainRage(6);
    playerPush.subVectors(hero.position,attacker.position).setY(0);
    if(playerPush.lengthSq()<.0001)playerPush.set(0,0,1).applyQuaternion(attacker.quaternion);
    playerPush.normalize();
    const force=damage>=3?1.25:damage===2?.97:.64;
    // Finish a planted spin or airborne arc before handing control back.
    // Blending straight to a grounded pose here would teleport the visual root.
    const committed=recall.active||move==='GreatSage'||move==='SweepingStrike'||move==='StarFall'||move==='Roll'||
      (move==='Attack1'&&time>=moves.Attack1.takeoff&&time<moves.Attack1.landing);
    reaction=committed?null:damage>=2?'Knockdown':'Stagger';
    playerKick=force*(reaction==='Knockdown'?11:5.5);
    enemyPush.copy(playerPush);
    const twist=melee?contactTwist(enemyPush,hero.position):0;
    fighter.recoil(enemyPush,reaction?force*.55:force,twist*force*.22);
    hold=Math.max(hold,damage>=3?.072:damage===2?.052:.032);
    hurtAge=0;hurtForce=force;hitBeat(force,melee?twist:1);
    const point=move==='GreatSage'?impact:visibleHit(impact,heroHips,heroHead,.23);
    sweepFx.impact(point,camera,force,playerPush,lightning?'thunder':damage>=2?'heavy':'light');
    if(!lightning){
      clouds.impact(point,force,melee?enemyPush:null);
      sound(damage>=2?'hit':'tap');
    }
    notify('受到攻击');
  }
  function spearTouches(g,hero){
    g.spear.getWorldPosition(a);g.spearTip.getWorldPosition(b);
    // Only the forward section of the weapon deals damage.
    a.lerp(b,.46);
    lower.copy(hero.position).addScaledVector(up,.44);
    upper.copy(hero.position).addScaledVector(up,1.81);
    return capsuleContact(a,b,lower,upper,contact)<.66*.66;
  }
  function strikeBossPlayer(g,attack,before,after,hero,camera){
    const melee=!isSpell(g.strikingWith);
    const evading=melee&&!invul&&evadeProtection();
    if((!evading&&protectedPlayer())||attack.radius)return false;
    lower.copy(hero.position).addScaledVector(up,.43);
    upper.copy(hero.position).addScaledVector(up,1.82);
    const samples=Math.max(1,Math.ceil(blade.distanceTo(lastBlade)*(after-before)/.14));
    for(let i=0;i<=samples;i++){
      const ratio=T.MathUtils.lerp(before,after,i/samples);
      b.lerpVectors(lastBlade,blade,ratio);
      a.lerpVectors(lastGrip,grip,ratio).lerp(b,.32);
      // A raised staff can meet a swing before it reaches the body.
      if(moves[move]?.blocking&&!isSpell(g.strikingWith)&&
          capsuleContact(a,b,lastHeel,lastTip,contact)<.16**2&&
          catchStrike(g,attack.damage,hero,camera))return true;
      if(capsuleContact(a,b,lower,upper,contact)<.60*.60){
        if(evading){rewardEvade(hero);return true}
        if(melee)sampleMotion(grip,blade,lastGrip,lastBlade,.32);
        if(!melee||!catchStrike(g,attack.damage,hero,camera))damagePlayer(contact,attack.damage,g.anchor,hero,camera,false,melee);
        return true;
      }
    }
    return false;
  }

  function setLift(g,height){
    g.liftHeight=height;
    g.bar.position.y=g.height+.24+height;
  }
  function endBossGesture(g){
    g.castProp.reset();
    g.steps.reset();
    setLift(g,0);
    g.blocks=g.lastBlock=0;
    // Keep the visible heading on an interrupted turn. The regular facing
    // controller will bring him back after hit stun instead of snapping.
    if(!g.dodge)g.anchor.rotation.y+=Math.atan2(Math.sin(g.body.rotation.y),Math.cos(g.body.rotation.y));
    g.dodge=0;g.sweepStun=0;g.body.position.y=0;
    g.body.visible=g.weapon.visible=true;
    g.body.rotation.set(0,0,0);
    bossFx.conceal();
  }
  function startBossStrike(g,id){
    const attack=yangjianMoves[id],p=g.anchor.position;
    g.branch=g.extend=g.stall=g.delayBeat=0;g.exposed=false;
    g.body.rotation.set(0,0,0);
    g.blocks=g.lastBlock=0;
    g.opening=openingTime(id,attack);
    g.kickReady=g.kickLanded=false;g.strikingWith=id;g.lunge=0;g.speed=g.lateralSpeed=0;g.spearHit=false;
    g.recoverySide=0;
    g.castRate=spellTempo(g,id,attack.duration);
    g.accuracy=Math.max(aimStrength(g),isSpell(id)?.38:0);
    g.focused=g.hp<=g.max*.5;
    g.targetLock=(groundTargetFreeze[id]??0)*g.accuracy;
    if(g.focused&&focusedLock[id])g.targetLock=Math.max(g.targetLock,focusedLock[id]);
    g.aimX=Math.sin(g.anchor.rotation.y);g.aimZ=Math.cos(g.anchor.rotation.y);
    if(id==='riptide')g.bank=openSide(g,g.aimX,g.aimZ,1.55);
    const lead=(attack.groundLead??0)+attack.distance;
    g.impact.set(p.x+g.aimX*lead,p.y,p.z+g.aimZ*lead);
    g.travel=attack.distance;bossFx.cut();
    g.motion.play(attack.anim??id,true);notify(attack.label);
  }

  function awakening(g){
    return g.footwork?.kind==='awaken'||g.footwork?.kind==='eclipse';
  }

  function beginStep(g,kind,dx,dz,counterSpell=null){
    const paired=pairedSteps.has(kind),retreat=kind==='back',rise=kind==='awaken';
    const name=paired?kind+(g.side>0?'R':'L'):retreat?'retreat':kind==='feint'?'brake':kind;
    const rate=kind==='slip'||retreat?dodgeRate(g):paired&&g.enraged?1.12:1;
    const distance=paired?dodgeDistance(g,'slip',dz*g.side,-dx*g.side):
      retreat?dodgeDistance(g,kind,-dx,-dz):0;
    g.body.rotation.set(0,0,0);
    g.lunge=0;g.footwork={kind,name,x:dx,z:dz,elapsed:0,duration:retreat?.56:g.motion.duration(name),rate,distance,counterSpell};
    g.aimX=dx;g.aimZ=dz;g.speed=g.lateralSpeed=0;g.motion.play(name,true);
    if(paired)notify({slip:'错影反击',glide:'闲庭信步',shadow:'云中换影',cross:'俯身掠云',rebound:'踏空折返'}[kind]);
    if(rise){
      array.reset();
      bossFx.field.reset();
      g.enraged=true;g.choice=null;g.follow=null;
      notify('天眼显圣');
    }
  }

  function castEclipse(g,before,t,hero,camera){
    const fx=bossFx.eclipse;
    const lift=ease(t,.14,1.05)*(1-ease(t,eclipse.ringHit,4.98));
    g.body.position.y=lift*(2.18+.13*Math.sin(4*t));
    setLift(g,g.body.position.y);
    if(before<eclipse.lock){
      fx.target.copy(hero.position).y=floor;
      if(t>=eclipse.lock)sound('summon');
    }
    // Limit both pursuit speed and turning response so a sidestep can break contact.
    const cast=g.footwork,at=fx.target;
    const dt=Math.min(t,eclipse.chaseEnd)-Math.max(before,eclipse.lock);
    if(dt>0){
      const dx=hero.position.x-at.x,dz=hero.position.z-at.z;
      const speed=t<eclipse.coreHit?2.65:4.5;
      const gain=Math.min(7,speed/Math.max(.001,Math.hypot(dx,dz)));
      cast.vx=T.MathUtils.damp(cast.vx??0,dx*gain,9,dt);
      cast.vz=T.MathUtils.damp(cast.vz??0,dz*gain,9,dt);
      at.x+=cast.vx*dt;
      at.z+=cast.vz*dt;
    }
    fx.pulse.set(t-eclipse.coreHit,t-eclipse.ringHit);
    fx.draw(t,g,camera);
    const core=before<eclipse.coreHit&&t>=eclipse.coreHit;
    const ring=before<eclipse.ringHit&&t>=eclipse.ringHit;
    const chasing=t>=eclipse.coreHit&&before<eclipse.chaseEnd&&!cast.beamHit;
    if(!core&&!ring&&!chasing)return;
    if(core||ring){
      if(core)sound('sundering');
      sound('thunder');
      bossFx.impact(at,core?eclipse.core:eclipse.outer,core);
      clouds.impact(at,2);
      mist.burst(at,g.aimX,g.aimZ,1.8,true);
    }
    const radius=Math.hypot(hero.position.x-at.x,hero.position.z-at.z);
    const inside=ring?radius>=eclipse.core&&radius<eclipse.outer:
      chasing&&radius<(core?eclipse.core:.85);
    if(inside&&!protectedPlayer()){
      if(!ring)cast.beamHit=true;
      contact.copy(hero.position).addScaledVector(up,.55);
      damagePlayer(contact,core?7:5,g.anchor,hero,camera,true);
    }
  }

  function stepDuel(g,dt,hero,camera,d,dx,dz){
    const f=g.footwork,{kind,name,x,z,duration,rate,distance}=f,p=g.anchor.position;
    const before=f.elapsed,t=f.elapsed=Math.min(duration,before+dt*rate);
    const slide=(a,b)=>ease(t,a,b)-ease(before,a,b);
    let forward=0,side=0;
    if(kind==='slip'){
      g.dodge=t;side=g.side*distance*slide(.035,.415);
      forward=-.54*slide(.04,.31)+.37*slide(.25,.50);
    }else if(kind==='glide'){
      side=g.side*Math.min(1.52,distance)*slide(.075,.51);
      forward=Math.min(.82,Math.max(0,d-1.95))*slide(.20,.57);
    }else if(kind==='shadow'){
      g.dodge=t;side=g.side*distance*slide(.11,.36);
      forward=-.37*slide(.085,.29)+.58*slide(.23,.52);
    }else if(kind==='cross'){
      side=g.side*Math.min(1.34,distance)*(slide(.07,.44)-.65*slide(.50,.84));
      forward=Math.min(Math.max(0,d-1.62),3.33*slide(.14,.74));
    }else if(kind==='rebound'){
      side=g.side*Math.min(1.84,distance)*(slide(.10,.45)-slide(.45,.84));
      forward=Math.min(Math.max(0,d-1.71),1.14*slide(.15,.46)+3.42*slide(.46,.84));
      const lift=1.68*Math.max(0,1-((t-.49)/.35)**2);
      g.body.position.y=lift;setLift(g,lift);
      if(before<.84&&t>=.84)mist.burst(a.copy(p).addScaledVector(up,.3),-x,-z,1.15,true);
    }else if(kind==='back'){
      forward=-distance*slide(0,.56);
      const flank=openSide(g,x,z,.85);
      side=flank*.70*slide(.085,.50);
    }
    else if(kind==='awaken'){
      forward=-2.68*slide(.15,.65);
      const lift=.79*Math.max(0,1-((t-.4)/.25)**2);
      g.body.position.y=lift;setLift(g,lift);
      if(before<.65&&t>=.65){
        mist.burst(a.copy(p).addScaledVector(up,.4),-x,-z,1.8,true);
        bossFx.impact(p,4.8,true);sound('rise');
      }
      if(before<1.17&&t>=1.17)bossFx.impact(p,7);
    }else if(kind==='compose'){
      // Gather the rear foot under the shifting torso, then angle away.
      forward=-.29*slide(.035,.30)+.13*slide(.46,.80);
      side=g.side*.34*slide(.18,.70);
    }else if(kind==='feint')forward=Math.min(Math.max(0,d-1.6),.56*slide(0,.19));
    p.x+=x*forward+z*side;p.z+=z*forward-x*side;duelArena.confine(p);
    turnToward(g,Math.atan2(dx,dz),dt,5.5);
    g.steps.restore();g.motion.step(t-before,Math.abs(forward));g.steps.step(name,t);
    if(kind==='eclipse')castEclipse(g,before,t,hero,camera);
    if(kind==='slip'||kind==='shadow')bossFx.cast('slip',g,camera);
    if(kind==='shadow')bossFx.echo(g,before,t);
    if(kind==='awaken'){
      g.lunge=t;bossFx.cast('awaken',g,camera,{});
    }
    if(t<duration)return;
    g.steps.reset();g.footwork=null;g.dodge=0;g.lunge=0;bossFx.conceal();
    if(kind==='awaken'){
      beginStep(g,'eclipse',dx,dz);
      sound('rise');
    }else if(kind==='eclipse'){
      g.cool=1.35;
      g.exposed=true;
    }else if(kind==='compose'){
      g.cool=.04;
    }else if(f.counterSpell&&d<=yangjianMoves[f.counterSpell].range+.65){
      g.choice=f.counterSpell;g.cool=.10;
    }else if(kind==='back'){
      g.cool=.26;
    }else{
      g.follow=afterStep(g,kind,d,x,z);
      if(!g.follow){g.cool=.24;return}
      if(kind==='feint')g.styles[0]=styleOf(g.follow);
      g.cool=(kind==='feint'&&g.seen?.evading) ? .19 : 0;
    }
  }

  function launch(g,id,d,hero){
    const attack=yangjianMoves[id],p=g.anchor.position;
    startBossStrike(g,id);
    if(id==='twinstorm')g.bank=1.57*openSide(g,g.aimX,g.aimZ,1.57);
    if(id==='judgment'){g.repel=0;sound('summon')}
    if(attack.lock||id==='storm'){
      predictTarget(g.impact,g,hero.position,.32,1.75).setY(floor);
    }
    if(id==='tempest'){
      g.travel=Math.max(0,d-1.46);
      g.bank=1.26*openSide(g,g.aimX,g.aimZ,1.26);
    }
    if(id==='axe')g.travel=Math.max(0,d-2.85);
    if(id==='tiger'||id==='vault')g.travel=Math.max(0,d-1.12);
    if(id==='storm'){
      bossFx.field.cast();
      recordSpellRelease(g,id);
    }
    if(id==='slam')duelArena.confine(g.impact);
  }

  function steerAttack(g,target,dt,speed){
    const p=g.anchor.position;
    turnToward(g,Math.atan2(target.x-p.x,target.z-p.z),dt,speed);
    g.aimX=Math.sin(g.anchor.rotation.y);g.aimZ=Math.cos(g.anchor.rotation.y);
  }

  function adjustBossAim(g,id,attack,hero,dt,before){
    if(!g.accuracy)return;
    const p=g.anchor.position;
    const t=g.lunge;
    // Cap both the chase speed and the final approach to the predicted point.
    if(g.targetLock>0&&before<g.targetLock){
      const ahead=Math.min(.54,Math.max(0,attack.mark-t));
      const trackingTime=Math.min(dt,g.targetLock-before);
      if(g.focused){
        predictTarget(aimPoint,g,hero.position,ahead,2.65).setY(floor);
        const gap=g.impact.distanceTo(aimPoint);
        const speed=6+3*g.accuracy;
        if(gap>0)g.impact.lerp(aimPoint,Math.min(1-Math.exp(-10*trackingTime),speed*trackingTime/gap));
      }else{
        predictTarget(g.impact,g,hero.position,ahead,2.65).setY(floor);
      }
      if(id==='vault'||id==='axe'||id==='tempest'||id==='tiger'){
        const distance=Math.hypot(g.impact.x-p.x,g.impact.z-p.z);
        const remainingDistance=Math.max(0,distance-(id==='axe'?2.85:id==='tempest'?1.46:1.12));
        if(before>attack.drive[0]){
          // Preserve the remaining travel when part of the approach is done.
          const remainingTime=1-ease(before,...attack.drive);
          g.travel=remainingDistance/Math.max(.35,remainingTime);
        }else{
          g.travel=remainingDistance;
        }
      }
      steerAttack(g,g.impact,trackingTime,g.focused?2.4+g.accuracy:4+3*g.accuracy);
    }
    // The bright part of the warning and the active swing both use
    // the final heading. No turning once the player has to dodge.
    const steerUntil=(attack.active[0]-.28)*(g.focused?1:g.accuracy);
    if(!attack.lock&&!attack.bolts&&id!=='storm'&&id!=='riptide'&&id!=='parry'&&
        steerUntil>0&&t<steerUntil){
      predictTarget(aimPoint,g,hero.position,.23,1.55);
      steerAttack(g,aimPoint,dt,g.focused?3+g.accuracy:4.2+2.9*g.accuracy);
    }
  }
  function duelAI(g,dt,hero,camera,d,dx,dz){
    const p=g.anchor.position;
    observe(g,dt,hero.position,move,time,!!moves[move]?.evade);
    if(g.repel>0){
      const shift=g.repel*(1-Math.exp(-10*dt));
      g.repel-=shift;p.x+=g.pushX*shift;p.z+=g.pushZ*shift;duelArena.confine(p);
    }
    if(g.breakPending&&g.liftHeight<.035&&g.body.visible&&!awakening(g)){
      endBossGesture(g);g.strikingWith=g.choice=g.follow=g.footwork=null;
      g.breakPending=false;g.broken=duel.breakTime;g.repel=.55;g.cool=0;g.speed=0;
      g.motion.play('broken',true);bossFx.field.reset();bossFx.impact(p,2.7,true);
      clouds.impact(p,1.75);
      mist.burst(a.copy(p).addScaledVector(up,.4),-dx,-dz,1.65,true);
      sound('break');notify('架势已破');
    }
    if(g.broken){
      g.broken=Math.max(0,g.broken-dt);
      g.steps.restore();g.motion.step(dt);g.steps.step('broken',duel.breakTime-g.broken);
      if(g.broken>duel.breakTime-.62)bossFx.cast('shatter',g,camera,{});
      if(!g.broken){g.steps.reset();g.guard=duel.guard;g.defendIn=0;g.exposed=false}
      return;
    }
    if(g.sweepStun>0){
      const duration=g.motion.duration('sweepHit');
      g.sweepStun=Math.max(0,g.sweepStun-dt*(g.enraged?1.24:1));
      const t=duration-g.sweepStun;
      g.steps.restore();g.motion.step(dt);g.steps.step('sweepHit',t);
      setLift(g,g.sweepLift*(1-ease(t,0,.24)));
      if(!g.sweepStun){g.steps.reset();g.cool=g.enraged?.09:.18}
      return;
    }
    // A visible wind-up gives time to move off the line. Commit to the
    // flank before release and keep the landing vulnerable to a late cast.
    const read=g.seen;
    if(!g.strikingWith&&!g.footwork&&!g.follow&&!g.exposed&&!g.defendIn&&
        d>4.5&&d<11.8&&read?.move==='SweepingStrike'&&read.time>.29&&read.time<.86&&
        g.clock>=g.answerAt&&!bossFx.field.active&&(g.enraged||g.hp>g.max*.5)){
      const side=dodgeSide(g,dx,dz);
      if(side){
        g.side=side;g.defendIn=3.25;g.answered=read.started;
        beginStep(g,'shadow',dx,dz,d>8?'judgment':'swords');
        if(duelArena.contains(p.x+dz*side*2.6,p.z-dx*side*2.6))
          g.footwork.distance=Math.max(g.footwork.distance,2.6);
        return;
      }
    }
    // Read the delayed pose while recovering. Do not erase the punish
    // window after a perfect catch, or redirect a committed attack.
    const settling=g.footwork?.kind==='compose'&&g.footwork.elapsed>.51;
    if(!g.strikingWith&&(!g.footwork||settling)&&!g.exposed&&!g.follow&&
       g.clock>=g.answerAt&&g.unhurt>.24&&d<3.58&&
       (settling||g.cool>0&&g.cool<1.1)&&!isSpell(g.choice)&&
       (g.enraged||g.hp>g.max*.5)&&quickStrikes.has(g.seen?.move)){
      const reply=answer(g,d,dx,dz);
      if(reply){
        if(settling){g.steps.reset();g.footwork=null}
        g.choice=null;g.cool=0;g.answerAt=g.clock+2.15;
        commitExchange(g,reply);
        if(reply==='parry')launch(g,reply,d,hero);
        else beginStep(g,reply,dx,dz);
        return;
      }
    }
    if(g.strikingWith){
      advanceBossStrike(g,dt,hero,d,camera);
      return;
    }
    if(g.footwork){stepDuel(g,dt,hero,camera,d,dx,dz);return}
    g.cool=Math.max(0,g.cool-dt);
    const angle=turnToward(g,Math.atan2(dx,dz),dt,g.enraged?7.2:6.1);
    if(!g.cool){
      g.exposed=false;
      if(!g.enraged&&g.hp<=g.max/2){beginStep(g,'awaken',dx,dz);return}
      const transformed=move==='GreatSage'||move==='DragonForm';
      const canCast=!bossFx.field.active;
      if((!canCast||transformed)&&isSpell(g.choice))g.choice=null;
      if(canCast&&!g.choice&&!g.follow)g.choice=chooseSpell(g,d,dx,dz,yangjianMoves,transformed);
      const plannedSpell=isSpell(g.choice)?g.choice:null;
      // Under pressure, make space before releasing a spell. A guarded hit
      // still earns its normal counter and a missed dodge still takes damage.
      const mobile=g.hp<=g.max*.70;
      const canReact=!g.follow&&(!plannedSpell||mobile)&&(g.meleeSince<3||mobile&&g.meleeSince<5);
      const react=canReact&&answer(g,d,dx,dz,!!plannedSpell);
      if(react){
        const flank=g.side;
        commitExchange(g,react);
        if(pairedSteps.has(react))g.side=flank;
        if(react==='parry')launch(g,react,d,hero);
        else beginStep(g,react,dx,dz,plannedSpell);
        return;
      }
      if(!g.follow&&!g.choice)g.choice=chooseExchange(g,d,dx,dz);
    }
    const id=g.follow||g.choice;
    const range=approachRange[id]??yangjianMoves[id]?.range??3.75;
    const gap=d-range,closing=gap>.02;
    if(!g.cool&&!closing&&angle<.18){
      if(!g.follow)commitExchange(g,id);
      g.follow=null;
      if(pairedSteps.has(id)||id==='feint'){
        const side=dodgeSide(g,dx,dz);
        if(side)g.side=side;
        beginStep(g,side?id:'feint',dx,dz);
      }else launch(g,id,d,hero);
      return;
    }
    const opening=g.clock<1.05;
    const side=openSide(g,dx,dz,1.15);
    const approach=closing&&!opening;
    const retreating=g.seen&&g.seen.vx*dx+g.seen.vz*dz>2;
    const pursuitSpeed=g.enraged?(retreating?9.7:8.5):7.8;
    const pace=approach
      ?T.MathUtils.lerp(2.8,pursuitSpeed,ease(gap,.10,2.1))+(retreating?.6:0)
      :!opening&&g.cool>.12&&d<2.5?-(2.5-d)*1.3:0;
    g.speed=T.MathUtils.damp(g.speed,pace,approach?14:19,dt);
    const forward=g.speed>0?(approach?Math.min(gap,g.speed*dt):0):g.speed*dt;
    const entry=d<5.1?.88:[.88,1.74,0][g.attempt%3];
    const arcSpeed=opening?entry:approach?(g.enraged?3.8:3.0)*ease(gap,0,.72):
      (g.enraged?3.15:2.35)*ease(g.cool,0,.21);
    g.lateralSpeed=T.MathUtils.damp(g.lateralSpeed,side*arcSpeed,18,dt);
    const arc=g.lateralSpeed*dt;
    const oldX=p.x,oldZ=p.z;
    p.x+=forward*dx+arc*dz;p.z+=forward*dz-arc*dx;
    duelArena.confine(p);
    const movedX=p.x-oldX,movedZ=p.z-oldZ,dist=Math.hypot(movedX,movedZ);
    const along=movedX*dx+movedZ*dz,across=movedX*dz-movedZ*dx;
    // Hold the current gait through small changes near a diagonal or
    // the walk/run boundary. Restarting fades mid-step snaps the shoulders.
    const lateral=Math.abs(across)>Math.abs(along)*(g.gait.startsWith('strafe')?.75:1.02);
    const gait=dist<.12*dt?'idle':lateral?(across>0?'strafeR':'strafeL'):
      along<0?'retreat':dist>(g.gait==='run'?3.12:3.65)*dt?'run':'walk';
    const heading=lateral?Math.atan2(-along*Math.sign(across),Math.abs(across)):
      Math.atan2(across*Math.sign(along),Math.abs(along));
    const steer=T.MathUtils.clamp(heading,-.60,.60)*ease(dist/dt,.15,3.8);
    g.gait=gait;
    g.motion.play(gait);g.motion.step(dt,dist,steer);
  }

  function staggerFromSweep(g,direct){
    const wasCasting=g.strikingWith==='storm';
    const lift=g.liftHeight;
    endBossGesture(g);
    if(wasCasting)bossFx.field.reset();
    g.strikingWith=g.footwork=g.choice=g.follow=null;
    g.speed=g.lunge=0;
    g.exposed=false;
    g.repel=direct?.98:.51;
    g.sweepLift=lift;
    g.sweepStun=g.motion.duration('sweepHit');
    g.motion.play('sweepHit',true);
    notify('杨戬踉跄');
  }

  // Resolve a crossing before either hurt capsule. Use the actual posed
  // segments and consume just this beat so a multi-hit string can continue.
  const crossing=new T.Vector3();
  function crossBlows(g,camera,heel,tip,dx,dz){
    const id=g.strikingWith;
    if(!quickStrikes.has(move)||!id||g.spearHit||g.breakPending||g.liftHeight>.12||
       g.dodge||!g.weapon.visible||isSpell(id))return false;
    const attack=yangjianMoves[id];
    if(attack.kick||attack.palm||attack.radius||attack.lock)return false;
    const beat=attack.beats?.find(([start,end])=>g.lunge>=start&&g.lunge<end)??attack.active;
    if(g.lunge<beat[0]||g.lunge>=beat[1])return false;
    g.weapon.getWorldPosition(grip);g.tip.getWorldPosition(blade);
    if(capsuleContact(heel,tip,grip,blade,crossing)>.29**2||crossing.y<floor+.38)return false;
    const side=dz*swingDirection.x-dx*swingDirection.z>=0?1:-1;
    hit.add(g);g.spearHit=true;g.unhurt=0;
    g.guard=Math.max(0,g.guard-11);g.breakPending=!g.guard;
    gainRage(7);
    playerPush.set(dx,0,dz);playerKick=2.6;
    enemyPush.copy(playerPush).negate();g.pushX=-dx;g.pushZ=-dz;g.repel=.19;
    g.recoil.start(enemyPush,.57,.22*side);fighter.recoil(playerPush,.48,-.19*side);
    hold=Math.max(hold,.064);hitBeat(1.14,side);
    sweepFx.impact(crossing,camera,1.42,swingDirection,'clash');
    bossFx.flash(crossing,14);clouds.impact(crossing,1.28,enemyPush);
    mist.burst(crossing,dx,dz,1.35,true);sound('clash');
    return true;
  }
  function hurtBoss(g,damage,loss,dx,dz,camera,sweep=null,melee=false){
    const guard=g.strikingWith==='parry'&&g.lunge<1.84&&
      dx*Math.sin(g.anchor.rotation.y)+dz*Math.cos(g.anchor.rotation.y)>.35;
    g.pressure=g.clock-g.lastContact<1.15?g.pressure+1:1;
    g.lastContact=g.clock;
    hit.add(g);g.unhurt=0;g.pushX=-dx;g.pushZ=-dz;
    const force=guard?.42:damage>=3?1.13:damage===2?.86:.56;
    g.hp=Math.max(0,g.hp-damage*(guard?.25:g.broken?duel.breakBonus:1));
    if(!g.broken){
      g.guard=Math.max(0,g.guard-loss);
      if(!g.guard)g.breakPending=true;
    }
    hold=Math.max(hold,guard?.044:damage>=3?.074:.035);
    let point=g.body.visible?visibleHit(contact,g.hips,g.head,.32):contact;
    if(guard&&recall.airborne)point=contact;
    else if(guard&&sampled&&move!=='DragonForm'&&move!=='GreatSage'){
      g.weapon.getWorldPosition(grip);g.tip.getWorldPosition(blade);
      if(capsuleContact(lastHeel,lastTip,grip,blade,blockPoint)<.48**2)point=blockPoint;
    }
    const style=g.breakPending?'break':guard?'clash':damage>=3?'heavy':move==='Counter'?'counter':'light';
    enemyPush.set(-dx,0,-dz);
    const side=melee?contactTwist(enemyPush,g.anchor.position):0;
    hitBeat(force,melee?side:1);
    sweepFx.impact(point,camera,force+.35,melee?contactMotion:swingDirection,style);
    clouds.impact(point,guard?.62:force+.14,melee?enemyPush:null);
    mist.burst(point,enemyPush.x,enemyPush.z,force+.12,guard);
    if(melee&&!guard&&!g.broken&&!g.breakPending&&!g.strikingWith&&!g.footwork&&g.liftHeight<.035){
      g.pushX=enemyPush.x;g.pushZ=enemyPush.z;
      g.repel=Math.max(g.repel,damage>=3?.34:damage===2?.14:.046);
    }
    g.recoil.start(enemyPush,force*.72,side*(guard?.12:damage>=3?.31:damage===2?.23:.14));
    if(guard){
      g.blocks++;g.lastBlock=g.lunge;
      g.guardSide=side===0?openSide(g,dx,dz,.5):Math.sign(side);
      if(g.hp&&!g.breakPending&&move==='HeavyAttack'&&!bossFx.field.active){
        reaction='Clinch';playerPush.set(dx,0,dz);playerKick=3;
        fighter.recoil(playerPush,.35);
      }
      g.repel=.18;bossFx.flash(point,9);notify('杨戬格挡');sound('guard');
    }else if(sweep!==null&&g.hp&&!g.broken&&!g.breakPending&&g.body.visible&&!awakening(g)){
      staggerFromSweep(g,sweep);
      sound('hit');
    }else if(damage>=3){
      if(g.exposed||g.broken)g.repel=Math.max(g.repel,.21);
      sound('hit');
    }else if(!g.breakPending)sound('tap');
    // A clean counter or a heavy finish takes the whole body off line.
    // Keep airborne paths, spells and existing stuns intact.
    const grounded=g.hp&&!guard&&!g.broken&&!g.breakPending&&!g.sweepStun&&
      !g.dodge&&!awakening(g)&&g.body.visible&&g.liftHeight<.035&&!isSpell(g.strikingWith);
    if(grounded&&((melee&&(damage>=3||move==='Counter'||damage===2&&g.pressure>=2))||
        move==='StarFall'&&sweep===null)){
      endBossGesture(g);
      g.strikingWith=g.choice=g.footwork=g.follow=null;
      g.lunge=g.speed=g.lateralSpeed=0;
      g.sweepLift=0;g.sweepStun=g.motion.duration('sweepHit');
      g.repel=recall.active&&move==='StarFall'?3.35:damage>=3?.78:.46;
      g.motion.play('sweepHit',true);
      clouds.impact(g.anchor.position,damage>=3?1.16:.81,enemyPush);
    }
    // Catch the return stroke while the first hit is still settling.
    // Leave earned openings, phase transitions and spell queues intact.
    if(melee&&g.hp&&g.clock>=g.answerAt&&!g.exposed&&!g.broken&&!g.breakPending&&
       !g.footwork&&!g.strikingWith&&!g.follow&&!g.sweepStun&&!isSpell(g.choice)&&
       (g.enraged||g.hp>g.max*.5)&&g.liftHeight<.035&&
       (move==='RushCombo'&&hitIndex===0||move==='Attack1'&&hitIndex===0)&&
       dx*Math.sin(g.anchor.rotation.y)+dz*Math.cos(g.anchor.rotation.y)>.42){
      g.answerAt=g.clock+3.6;g.choice=null;
      const flank=move==='Attack1'&&g.pressure>=2&&dodgeSide(g,dx,dz);
      if(flank){
        g.side=flank;
        beginStep(g,'shadow',dx,dz);
      }else startBossStrike(g,'parry');
    }
    g.fill.scale.x=g.hp/g.max;g.fill.position.x=(g.fill.scale.x-1)*.5;
    if(!g.hp){
      endBossGesture(g);bossFx.field.reset();g.strikingWith=g.footwork=g.choice=g.follow=null;
      g.bar.visible=false;g.motion.play('hit',true);notify('杨戬负伤');
    }
  }

  function twinTravel(g,attack,before){
    const p=g.anchor.position,t=g.lunge;
    const arc=time=>ease(time,.08,.45)-ease(time,.49,1.15)
      -.29*ease(time,1.15,1.56)+.45*ease(time,1.56,2.05)-.16*ease(time,2.05,2.52)
      +.48*(ease(time,4.45,4.96)-ease(time,4.96,5.59));
    const offset=g.bank*(arc(t)-arc(before));
    p.x+=g.aimZ*offset;p.z-=g.aimX*offset;
    for(const bolt of attack.bolts){
      if(before<bolt.lock&&t>=bolt.lock){
        const target=g.seen??p;
        aimPoint.set(target.x,p.y,target.z);
        predictTarget(g.impact,g,aimPoint,Math.min(.52,bolt.mark-bolt.lock),2.35)
          .sub(p).clampLength(0,bolt.reach).add(p);
        duelArena.confine(g.impact);
        if(bolt===attack.bolts[0])g.travel=Math.max(0,p.distanceTo(g.impact)-1.18);
        sound('summon');
      }
    }
    const drive=ease(t,...attack.drive)-ease(before,...attack.drive);
    if(drive>0){
      const toward=a.subVectors(g.impact,p).normalize();
      p.addScaledVector(toward,drive*g.travel);
    }
  }
  function advanceBossStrike(g,dt,hero,distance,camera){
    const id=g.strikingWith,attack=yangjianMoves[id],p=g.anchor.position;
    const chase=recoverDistance(g);
    if(chase){
      endBossGesture(g);g.strikingWith=null;
      g.side=chase.side;
      beginStep(g,'cross',chase.dx,chase.dz);
      return;
    }
    const press=id==='parry'&&g.blocks===2&&distance<2.25&&g.seen&&!g.seen.evading&&
      (g.seen.move==='Attack1'||g.seen.move==='RushCombo')&&g.lunge<1.85;
    if(press&&g.lunge-g.lastBlock>.28)g.kickReady=true;
    const exit=id==='parry'&&(!g.kickReady||distance>3.35)?guardExit(g,distance):null;
    if(exit||disengaging(g,distance)){
      endBossGesture(g);g.strikingWith=null;
      if(exit==='riposte'){launch(g,exit,distance,hero);return}
      const side=pairedSteps.has(exit)&&dodgeSide(g,g.aimX,g.aimZ);
      if(side)g.side=side;
      g.exposed=!side;
      beginStep(g,side?exit:'compose',g.aimX,g.aimZ);
      return;
    }
    dt=readFollowup(g,dt,distance)*g.castRate;
    // Once the return stroke has been caught, turn through the guard
    // poses without pausing. Keep the actual kick and recovery readable.
    if(id==='parry'&&(g.blocks>=3||press)&&g.lunge<1.82&&distance<2.8){
      dt*=1+.46*ease(g.lunge-g.lastBlock,0,.16)*(1-ease(g.lunge,1.57,1.82));
    }
    const before=g.lunge;g.lunge+=dt;
    adjustBossAim(g,id,attack,hero,dt,before);
    if(isSpell(id)&&id!=='storm'){
      const release=attack.bolts?.[0].mark??attack.mark??attack.active[0];
      if(before<release&&g.lunge>=release)recordSpellRelease(g,id);
    }
    g.exposed=g.lunge>=g.opening.end&&id!=='storm';
    const beat=attack.beats?.find(([start,end])=>g.lunge>=start&&before<end)??attack.active;
    const active=g.lunge>=beat[0]&&before<beat[1];
    const slash=active&&id!=='judgment'&&(!attack.radius||id==='slam'||id==='storm')&&!attack.kick&&!attack.palm;
    if(active&&before<beat[0]&&attack.beats){
      bossFx.cut();
      g.spearHit=false;
    }
    if(slash){
      g.tip.getWorldPosition(lastBlade);
      g.castProp.grip.getWorldPosition(lastGrip);
    }

    let step=g.travel*(ease(g.lunge,...attack.drive)-ease(before,...attack.drive));
    if(attack.steps){
      step=0;
      const follow=attack.rushBeat!==undefined?attack.drive[0]:attack.steps.at(-1)[0];
      for(const [from,to,span] of attack.steps)step+=(span+(from===follow?g.extend:0))*(ease(g.lunge,from,to)-ease(before,from,to));
    }
    if(!attack.lock&&!attack.radius&&!attack.bolts&&(id!=='riptide'||g.lunge>4.08)&&id!=='parry'&&id!=='judgment'){
      const o=g.seen;
      const retreat=o?Math.max(0,o.vx*g.aimX+o.vz*g.aimZ):0;
      if(distance>2.2&&retreat>1.15)step*=1+.34*g.accuracy;
    }
    if(attack.bolts)twinTravel(g,attack,before);
    if(g.exposed&&!g.spearHit&&!attack.radius&&!attack.bolts&&!attack.kick&&id!=='judgment'){
      const end=g.opening.end;
      step+=.26*(ease(g.lunge,end,end+.28)-ease(before,end,end+.28));
    }
    if(attack.retreat){
      const [from,to,span]=attack.retreat;
      const back=span*(ease(g.lunge,from,to)-ease(before,from,to));
      if(back>0){
        p.x-=g.aimX*back;p.z-=g.aimZ*back;
      }
    }
    if(id==='riptide'){
      const drift=time=>.91*ease(time,.04,.46)-1.40*ease(time,.42,.93)
        -.93*ease(time,1.21,2.12)+1.42*ease(time,2.12,2.98)
        +.14*ease(time,4.07,4.39)+1.28*ease(time,4.44,4.99)-.52*ease(time,5.20,5.79);
      const offset=g.bank*(drift(g.lunge)-drift(before));
      p.x+=g.aimZ*offset;p.z-=g.aimX*offset;
      if(before<attack.drive[0]&&g.lunge>=attack.drive[0]){
        mist.burst(a.copy(p).addScaledVector(up,.27),-g.aimX,-g.aimZ,1.13,true);
      }
      if(g.lunge>=attack.beats.at(-1)[1]&&g.seen){
        turnToward(g,Math.atan2(g.seen.x-p.x,g.seen.z-p.z),dt,7.2);
      }
    }
    if(id==='tempest'){
      // Return the side offset to zero on the dive. Both the approach and
      // landing use the original target, even if Wukong has since moved.
      const drift=t=>ease(t,.06,.48)*(1-ease(t,...attack.drive));
      const offset=g.bank*(drift(g.lunge)-drift(before));
      p.x+=g.aimZ*offset;p.z-=g.aimX*offset;
    }
    if(id==='parry'&&g.blocks&&g.blocks<3){
      // Yield around the contact, then face the opponent from the new line.
      const u=g.lunge-g.lastBlock;
      const drift=g.guardSide*.43*(ease(u,.01,.32)-ease(before-g.lastBlock,.01,.32));
      p.x+=drift*g.aimZ;p.z-=drift*g.aimX;
      turnToward(g,Math.atan2(hero.position.x-p.x,hero.position.z-p.z),dt,5.8);
    }
    const recovery=recoverySteps[id];
    if(recovery&&g.lunge>recovery[0]){
      const [start,end,span]=recovery;
      if(before<=start)g.recoverySide=openSide(g,g.aimX,g.aimZ,span);
      const side=g.recoverySide*span*(ease(g.lunge,start,end)-ease(before,start,end));
      p.x+=side*g.aimZ;p.z-=side*g.aimX;
      if(g.seen)turnToward(g,Math.atan2(g.seen.x-p.x,g.seen.z-p.z),dt,4.4);
    }
    const crossing=id==='riptide'&&g.lunge>attack.steps.at(-1)[0];
    const advance=id==='axe'||id==='tiger'||id==='tempest'||crossing?step:Math.min(step,Math.max(0,distance-1.12));
    p.x+=g.aimX*advance;p.z+=g.aimZ*advance;
    duelArena.confine(p);
    const clip=poses[attack.anim??id],rate=clip.duration/attack.duration;
    g.body.rotation.y=bodyTurn(clip,g.lunge*rate);
    g.steps.restore();
    g.motion.step(dt*rate);
    g.steps.step(id,g.lunge);
    setLift(g,airborneHeight(clip,g.lunge*rate));
    g.weapon.visible=!(id==='bow'&&g.lunge>.15&&g.lunge<1.49);
    if(id==='riptide')g.castProp.step(attack,g.lunge);
    if(id!=='storm'&&id!=='judgment'&&id!=='nova'){
      // The axe circle follows the apparition until the downswing.
      const warningStart=id==='axe'&&g.focused?attack.summon:g.targetLock;
      bossFx.warn(id,attack,p,g.anchor.rotation.y,g.impact,g.lunge,warningStart);
    }
    if(id==='skyfall')bossFx.echo(g,before-.38,g.lunge-.38);
    if(attack.hop&&attack.beats&&before<attack.hop[3]&&g.lunge>=attack.hop[3]){
      mist.burst(a.copy(p).addScaledVector(up,.38),-g.aimX,-g.aimZ,1.04,true);
    }
    bossFx.cast(id,g,camera,attack);
    if(id==='judgment'&&active){
      if(before<beat[0])sound('sundering');
      sweepFx.impactGlow.set(g.impact.x,g.impact.y,g.impact.z,1.12);
      if(!g.spearHit&&judgmentCrosses(g,attack,before,hero.position)){
        g.spearHit=true;
        if(!protectedPlayer()){
          contact.copy(hero.position).addScaledVector(up,.66);
          damagePlayer(contact,attack.damage,g.anchor,hero,camera);
        }
      }
      if(before<beat[1]&&g.lunge>=beat[1]){
        mist.burst(g.impact,g.aimX,g.aimZ,1.5,true);
      }
    }
    if(id==='axe'){
      const takeoff=attack.air[0];
      if(before<takeoff&&g.lunge>=takeoff)
        mist.burst(a.copy(p).addScaledVector(up,.21),-g.aimX,-g.aimZ,1.38,true);
      if(before<attack.summon&&g.lunge>=attack.summon)sound('summon');
    }
    if(id==='tiger'&&!g.body.visible){
      // Cast light onto the cloud bank without displacing a brighter hit flash.
      const glow=sweepFx.impactGlow;
      const power=.72*ease(g.lunge,.25,.43)*(1-ease(g.lunge,1.09,1.34));
      if(glow.w<power)glow.set(p.x-g.aimX,p.y+.6,p.z-g.aimZ,power);
    }
    if((id==='tiger'||id==='hound')&&before<.27&&g.lunge>=.27){
      mist.burst(a.copy(p).addScaledVector(up,.68),g.aimX,g.aimZ,1.42);
    }
    if(attack.air&&before<attack.air[0]&&g.lunge>=attack.air[0]){
      mist.burst(a.copy(p).addScaledVector(up,.26),-g.aimX,-g.aimZ,.84);
    }
    const evading=active&&(attack.kick||attack.palm)&&!invul&&evadeProtection();
    if(active&&(attack.kick||attack.palm)&&!g.spearHit&&(evading||!protectedPlayer())){
      (attack.palm?g.hand:g.foot).getWorldPosition(contact);
      if(Math.hypot(contact.x-hero.position.x,contact.z-hero.position.z)<(attack.palm ? .78 : .91)){
        g.spearHit=true;
        if(evading)rewardEvade(hero);
        else if(!catchStrike(g,attack.damage,hero,camera)){
          damagePlayer(contact,attack.damage,g.anchor,hero,camera);
          if(attack.kick&&reaction==='Knockdown'){
            launchBase=hero.position.y;g.kickLanded=launched=true;playerKick=0;
            hold=Math.max(hold,.083);hitBeat(1.32,1);
            clouds.impact(hero.position,1.18,playerPush);sound('clash');
          }else playerKick*=attack.palm?1.55:2.55;
        }
      }
    }
    if(slash){
      const from=T.MathUtils.clamp((beat[0]-before)/dt,0,1);
      const to=T.MathUtils.clamp((beat[1]-before)/dt,0,1);
      g.tip.getWorldPosition(blade);g.weapon.getWorldPosition(grip);
      const wide=attack.arcBeat!==undefined&&beat===attack.beats[attack.arcBeat];
      bossFx.trace(blade,grip,lastBlade,lastGrip,from,to,wide?1.31:attack.width);
      if(id==='dash'||(attack.pursuit&&beat===attack.beats.at(attack.rushBeat??-1))||(id==='whirl'&&beat===attack.beats[2]))bossFx.thrust(grip,blade,camera);
      if(before<beat[0])bossFx.flash(blade,11);
      if(!g.spearHit)g.spearHit=strikeBossPlayer(g,attack,from,to,hero,camera);
    }
    const burst=attack.bolts?.find(bolt=>before<bolt.mark&&g.lunge>=bolt.mark)??attack;
    if(id!=='storm'&&burst.radius&&before<burst.mark&&g.lunge>=burst.mark){
      if(id==='nova'){
        sound('sundering');
        sweepFx.impactGlow.set(g.impact.x,g.impact.y+.24,g.impact.z,2.1);
      }else if(id==='axe'){
        sound('sundering');
        sweepFx.axeImpact(g.impact);
      }else if(attack.bolts){
        sound('sundering');
        sweepFx.impactGlow.set(g.impact.x,g.impact.y,g.impact.z,burst.radius*.57);
      }
      bossFx.impact(g.impact,burst.radius,id==='tiger'||id==='axe'||id==='seal'||!!attack.bolts,id==='tempest');
      if(id!=='axe'&&id!=='seal')clouds.impact(g.impact,Math.min(1.65,burst.radius*.63));
      mist.burst(a.copy(g.impact).addScaledVector(up,.43),g.aimX,g.aimZ,1.50);
      if(!(id==='seal'&&(move==='GreatSage'||move==='DragonForm'))&&!protectedPlayer()&&Math.hypot(hero.position.x-g.impact.x,hero.position.z-g.impact.z)<burst.radius){
        contact.copy(hero.position).addScaledVector(up,.55);
        damagePlayer(contact,burst.damage,g.anchor,hero,camera);
        if(id==='seal'&&hp>0){
          // Keep the visible pose but discard the interrupted attack and its pending hits.
          recall.reset();bound=sealDuration;boundYaw=hero.rotation.y;
          playerKick=0;cancelEvade=queuedRoll=queuedAttack=reaction=null;
          bufferedLight=sampled=false;hit.clear();fx.cut();sweepFx.cut();
          move=null;time=0;sound('guard');notify('定身术 · 被定身');
        }
      }
    }
    // A miss can turn into one flanking pursuit before the recovery
    // finishes. The next exchange always has a normal punish window.
    if((id==='riposte'||id==='cleave')&&!g.spearHit&&g.lunge>=attack.active[1]+.11&&
       g.lunge<attack.active[1]+.16&&distance>1.6&&distance<4.8&&
       g.clock>=g.answerAt&&!g.breakPending&&!g.follow&&!bossFx.field.active&&
       (g.seen?.evading||g.seen?.move==='Counter')){
      const side=dodgeSide(g,g.aimX,g.aimZ);
      if(side){
        g.answerAt=g.clock+3.6;g.side=side;
        endBossGesture(g);g.strikingWith=null;
        beginStep(g,'shadow',g.aimX,g.aimZ);
        mist.burst(p,g.aimX,g.aimZ,1.15,true);
        return;
      }
    }
    if(g.lunge>=attack.duration){
      const followKick=g.kickLanded&&id==='parry'&&distance>4.1&&!bossFx.field.active;
      endBossGesture(g);g.strikingWith=null;g.cool=g.opening.cool;
      if(followKick){
        // Aim across the recovery lane. A wall, missed kick or block
        // leaves the ordinary close-range options available instead.
        const o=g.seen;
        const across=o?Math.abs(o.vx*g.aimZ-o.vz*g.aimX):0;
        const next=across>1.45?'swords':g.recentSpells[0]==='judgment'?'bow':'judgment';
        g.choice=g.follow=null;
        turnToward(g,Math.atan2(hero.position.x-p.x,hero.position.z-p.z),dt,8);
        commitExchange(g,next);launch(g,next,distance,hero);return;
      }
      if(id==='storm')g.cool=g.enraged&&distance>5.8?.88:1.18;
      if(id==='seal'||(id==='tiger'&&distance>3.3)){
        g.choice=distance>4?'dash':'whirl';
      }else if(id==='palm'&&distance<2.7){
        beginStep(g,'back',g.aimX,g.aimZ);
      }else if(!g.enraged&&!g.composed&&(id==='whirl'||id==='breaker'||id==='riposte')){
        g.composed=true;
        beginStep(g,'compose',g.aimX,g.aimZ);
      }else if(id!=='parry'){
        g.composed=false;
      }
    }
  }

  function tick(dt,hero,walk,tip,heel,camera,input){
    // Sample the actual IK-constrained weapon through the fast turn, including on slow frames.
    impactAge+=dt;hurtAge+=dt;
    if(phase==='active'){
      recallCooldown=Math.max(0,recallCooldown-dt);
      sageCooldown=Math.max(0,sageCooldown-dt);
      sweepCooldown=Math.max(0,sweepCooldown-dt);
    }
    if(move!=='SweepingStrike')crescent.reset();
    if(phase==='active')dragonCooldown=Math.max(0,dragonCooldown-dt);
    // Ease the view above nearby guards rather than drawing through them.
    let nearest=4.5;
    if(!bossRound&&phase==='active'){
      for(const g of guards){
        if(!g.anchor.visible||g.hp<=0)continue;
        const p=g.anchor.position;
        nearest=Math.min(nearest,Math.hypot(p.x-hero.position.x,p.z-hero.position.z));
      }
    }
    crowd=T.MathUtils.damp(crowd,1-ease(nearest,1.9,4.5),8,dt);
    const slices=move||bossRound||recall.active?Math.max(1,Math.ceil(dt*90)):1;
    for(let i=0;i<slices;i++)advance(dt/slices,hero,walk,tip,heel,camera,input);
    if(bossRound){
      if(phase!=='active'||!bossEnemy.hp){bound=0;array.reset()}
      bossFx.bind(hero.position,bound,heroHead,camera);
    }
    if(fighter)sage.update(fighter.rig,phase==='active'&&move==='GreatSage'?time:-1,tip,heel);
    const transformed=phase==='active'&&move==='DragonForm'&&time>=dragonForm.change&&time<dragonForm.restore;
    if(phase==='active'&&(transformed||dragon.root.visible))fighter.rig.model.visible=!transformed;
    dragon.root.visible=transformed;
    if(transformed){
      const gold=dragon.animate(time);
      sweepFx.dragonGlow.set(hero.position.x,floor+.46,hero.position.z,gold*.80);
      sweepFx.dragonAxis.set(Math.sin(walk.yaw),Math.cos(walk.yaw));
      sweepFx.dragonFire=dragon.fire.length;
    }else{
      dragon.fire.root.visible=false;
      sweepFx.dragonGlow.w=sweepFx.dragonFire=0;
    }
    if(bossRound){
      if(phase==='active'&&bossEnemy.hp){
        bossFx.field.draw(camera);
        if(weatherField.active)weatherField.draw(camera);
        else if(weatherField.visible)weatherField.reset();
        if(bossFx.eclipse.active)bossFx.eclipse.lightning(camera);
      }
      else{bossFx.field.reset();weatherField.reset()}
    }
    const contacts=sweepFx.actors;
    let support=1;
    if(phase==='active'){
      const {legs,model}=fighter.rig;
      support=clouds.follow(0,hero.position,legs[0].end,legs[1].end,floor,model.visible&&move!=='GreatSage',dt);
      if(bossRound){
        const g=bossEnemy;
        clouds.follow(1,g.anchor.position,g.foot,g.rightFoot,floor,g.hp>0&&g.body.visible,dt);
      }
      clouds.step(dt);
    }
    sweepFx.prone=move==='Knockdown'?ease(time,.135,.316)*(1-ease(time,.57,.88)):0;
    contacts[0].set(hero.position.x,floor,hero.position.z,support);
    for(let i=1;i<contacts.length;i++){
      const g=enemies[i-1];
      if(!g?.anchor.visible){contacts[i].w=0;continue}
      const p=g.anchor.position;
      contacts[i].set(p.x,p.y,p.z,(1-ease(g.fall,0,.37))*(1-ease(p.y-floor+(g.boss?g.liftHeight:0),.12,1.5)));
    }
  }
  function beginClinch(hero,walk){
    recall.reset();
    const g=bossEnemy;
    endBossGesture(g);
    g.strikingWith=g.choice=g.follow=g.footwork=null;
    g.repel=g.speed=g.lateralSpeed=playerKick=0;
    g.recoil.reset();g.motion.play('clinch',true);
    comboFollow=cancelEvade=queuedRoll=queuedAttack=reaction=blockFollow=null;
    bufferedLight=sampled=false;hit.clear();fx.cut();sweepFx.cut();bossFx.cut();
    move='Clinch';time=0;fighter.play(move);
    clinch=createClinch(hero,walk,g,fighter);
    notify('角力');
  }
  function stepClinch(dt,hero,walk,tip,heel,camera){
    const g=bossEnemy,before=time;
    // Stretch the release for the promo only. Keep the mixer clock and
    // ordinary player counters on their original timeline.
    const prior=soloTime;
    if(solo){
      solo.restore();
      const inserted=Math.min(soloDuration-soloTime,Math.max(0,time+dt-2.27));
      soloTime+=inserted;
      dt-=inserted;
    }
    time=Math.min(clinchDuration,time+dt);
    const pose=clinchPoseTime(time),elapsed=pose-clinchPoseTime(before);
    clinch.restore();
    clinch.orient(pose);
    fighter.step(elapsed,walk,tip,heel);
    g.motion.step(elapsed);
    clinch.pose(pose,tip,heel);
    clinch.place(pose,tip,heel,displaceHero);
    sweepFx.follow(hero.position,tip,heel,move,pose,0,false);
    fighter.plantClinch(pose);g.steps.step('clinch',pose);
    if(solo&&soloTime>0){
      solo.sample(soloTime);
      fighter.spinCloth(soloTime-prior,soloTime);
      fighter.rig.tip.getWorldPosition(tip);fighter.rig.heel.getWorldPosition(heel);
      if(prior<.39&&soloTime>=.39)sound('evade');
      if(prior<.83&&soloTime>=.83)sound('rise');
      if(prior<1&&soloTime>=1){
        clouds.impact(g.anchor.position,.81);
        sound('evade');
      }
      if(prior<1.31&&soloTime>=1.31){
        clouds.impact(hero.position,1.26);
        mist.burst(hero.position,0,1,.64,true);
        sound('tap');
      }
    }
    bossFx.step(dt+soloTime-prior);
    for(const beat of [.26,.69,1.25,1.72,1.91]){
      if(before>=beat||time<beat)continue;
      g.weapon.getWorldPosition(grip);g.tip.getWorldPosition(blade);
      capsuleContact(heel,tip,grip,blade,blockPoint);
      const split=beat===1.91;
      hitBeat(split?.92:.28);
      bossFx.flash(blockPoint,split?12:4);
      clouds.impact(beat===1.25?g.anchor.position:hero.position,split?1.07:.49);
      if(split||beat===.26||beat===1.25){
        sweepFx.impact(blockPoint,camera,split?1.52:.58,playerPush,split?'clash':'guard');
        sound('guard');
      }
      if(split)mist.burst(blockPoint,playerPush.x,playerPush.z,1.22,true);
    }
    if(time>=clinchDuration){
      solo?.restore();solo=null;
      clinch=null;move=null;time=0;sampled=false;
      g.motion.play('idle');g.cool=.46;g.exposed=true;
      if(blockFollow)startMove(blockFollow,hero,walk);
      else fighter.play('Idle');
      blockFollow=null;
    }
  }
  function advance(dt,hero,walk,tip,heel,camera,input){
    if(!root.visible&&!bossRound)return;
    if(move==='SweepingStrike')hero.rotation.y=sweepYaw;
    mist.step(dt);
    // Spread the same time debt over the follow-through. Light contacts
    // never freeze a pose. Keep the hard accent for heavy impacts.
    const flow=bossRound&&phase==='active'&&!reaction&&
      (quickStrikes.has(move)||caught()&&hold<.05);
    const frozen=Math.min(dt*(flow?.48:1),hold);hold-=frozen;dt-=frozen;
    sweepFx.step(dt,camera,frozen);
    if(dt<=0)return;
    if(clinch){stepClinch(dt,hero,walk,tip,heel,camera);return}
    invul=Math.max(0,invul-dt);
    if(bound>0){
      bound=Math.max(0,bound-dt);
      if(bound)hero.rotation.y=boundYaw;
      else {fighter.play('Idle');sampled=false}
    }
    const active=phase==='active';
    if(cancelEvade&&quickStrikes.has(move)&&time>=cancelEvade.end&&!hold){
      const {right,forward,roll}=cancelEvade;move=null;
      evade(hero,walk,right,forward,roll);
    }
    if(blockFollow&&caught()&&time>=(move==='BlockHigh'?.23:.12)){
      startMove(blockFollow,hero,walk);blockFollow=null;
    }
    if(active&&!bound)recall.advance(dt,id=>{
      startMove(id,hero,walk);
      if(id==='StarFall'){sweepFx.cut();sound('summon')}
      else sound('rise');
    });
    const before=time, spec=moves[move];
    const giant=move==='GreatSage',ultimate=move==='SweepingStrike',falling=move==='StarFall',dragonCast=move==='DragonForm';
    if(active&&bound)waveAge+=dt;
    if(active&&!bound){
      const planted=falling&&time+dt>=starfall.touchdown;
      if(planted)playerKick=0;
      if(launched&&move==='Knockdown'){
        const progress=t=>Math.min(1,t/.49);
        const u=progress(time+dt),v=progress(time);
        const distance=5.65*(u-v)*(1.33-.33*(u+v))+
          1.12*(ease(time+dt,.49,.84)-ease(time,.49,.84));
        displaceHero(hero,walk,playerPush.x*distance,playerPush.z*distance);
        hero.position.y=launchBase+4.68*u*(1-u);
        if(v<1&&u===1){
          clouds.impact(hero.position,1.62,playerPush);
          mist.burst(a.copy(hero.position).addScaledVector(up,.31),playerPush.x,playerPush.z,1.52,true);
          sound('hit');hitBeat(.81,-.35);
        }
        if(time+dt>=.84)launched=false;
      }
      if(playerKick>.02){
        const damping=Math.exp(-15*dt),distance=playerKick*(1-damping)/15;
        displaceHero(hero,walk,playerPush.x*distance,playerPush.z*distance);
        playerKick*=damping;
      }
      time+=dt;waveAge+=dt;
      if(spec?.evade)moveEvade(hero,walk,spec,before);
      if(!move&&recall.turnIn>0){
        const delta=signedAngle(faceEnemy(hero,walk)-walk.yaw);
        walk.yaw+=delta*(1-Math.exp(-dt*24*recall.turnIn));
        hero.rotation.y=walk.yaw;
      }else if(!move&&bossRound&&walk.weight<.08&&!bound){
        const delta=faceEnemy(hero,walk)-walk.yaw;
        walk.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-10*dt));
        hero.rotation.y=walk.yaw;
      }
      if(giant){
        const p=sage.track(greatSage.phase(greatSage.story(time)));
        const dx=p.x-hero.position.x,dz=p.z-hero.position.z,d=Math.hypot(dx,dz);
        const delta=Math.atan2(-dx,-dz)-walk.yaw;
        if(d>.01&&(time<.36||(time>=greatSage.climb+greatSage.land-.43&&time<greatSage.climb+greatSage.land-.16)))walk.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*13));
        hero.rotation.y=walk.yaw;
        if(d>1.54&&time>1.39&&time<2.3){
          const step=Math.min(d-1.54,(d-1.54)*dt/Math.max(.05,2.16-before));
          displaceHero(hero,walk,step*dx/d,step*dz/d);
        }
        if(before<greatSage.climb+.91&&time>=greatSage.climb+.91)sound('summon');
        if(before<greatSage.climb+13.3&&time>=greatSage.climb+13.3)sound('rise');
      }else if(move==='Attack1'){
        if(recall.active){
          const delta=faceEnemy(hero,walk)-walk.yaw;
          walk.yaw+=signedAngle(delta)*(1-Math.exp(-22*dt));
          hero.rotation.y=walk.yaw;
        }else steerLight(hero,walk,input,spec,before,dt);
      }else if(move&&before<(falling?.07:.15)){
        walk.yaw=turnedFrom+turn*ease(time,0,falling?.07:.15);
        hero.rotation.y=walk.yaw;
      }
      if(dragonCast)moveDragon(hero,walk,input,before);
      if(move==='Attack1'||move==='HeavyAttack'||falling||spec?.advance){
        const drive=steps.HeavyAttack.drive;
        let d=spec.advance?spec.advance(time)-spec.advance(before):
          falling?starfall.advance(time)-starfall.advance(before):
          move==='Attack1'?spec.travelAt(time)-spec.travelAt(before):
          travel*(ease(time,...drive)-ease(before,...drive));
        const fx=-Math.sin(walk.yaw),fz=-Math.cos(walk.yaw);
        for(const g of enemies){
          if(g.hp<=0||!g.anchor.visible)continue;
          const dx=g.anchor.position.x-hero.position.x,dz=g.anchor.position.z-hero.position.z;
          if(dx*fx+dz*fz>0)d=Math.min(d,Math.max(0,Math.hypot(dx,dz)-1.42));
        }
        if(d>0)displaceHero(hero,walk,fx*d,fz*d);
        if(move==='Attack1'&&before<spec.landing&&time>=spec.landing){
          mist.burst(a.copy(hero.position).setY(floor+.39),-fx,-fz,.72);
        }
      }
      if(ultimate){
        const facing=turnedFrom+turn*ease(time,0,.15);
        // The local weapon has matching headings on the first and last sweep keys.
        const pivot=ease(time,strike.drive,strike.release);
        const brake=.095*ease(time,strike.release,strikeTime(1.065))*(1-ease(time,strikeTime(1.065),strikeTime(1.27)));
        sweepYaw=facing+2*Math.PI*pivot+brake;
        hero.rotation.y=sweepYaw;
      }
      if(walk.running&&!move)walk.focusYaw=faceEnemy(hero,walk);
      fighter.step(dt,walk,tip,heel,recall.active);
      if(recall.active)recall.follow(hero,tip,heel,walk.phase);
      if(giant)sage.align(fighter.rig,greatSage.phase(greatSage.story(time)),tip,heel,floor);
      // The planted foot shifts the visible body away from the controller
      // during the spin. Anchor the arc, camera and shock at the actual hips.
      if(ultimate){
        fighter.rig.legs[0].top.parent.getWorldPosition(spinCentre);
        spinCentre.y=hero.position.y;
      }
      fighter.rig.staffGrip.getWorldPosition(staffHand);
      if(!sampled){lastHeel.copy(heel);lastTip.copy(tip);lastHand.copy(staffHand);sampled=true}
    }
    const index=active&&spec?spec.hits.findIndex(([begin,end],i)=>
      (move!=='Attack1'||i<lightBeats)&&time>=begin&&before<end):-1;
    const striking=index>=0&&!recall.airborne;
    const window=striking?spec.hits[index]:null;

    if(striking&&index!==hitIndex){
      sound(ultimate||move==='HeavyAttack'?'sweep':'swing');
      hit.clear();hitIndex=index;fx.cut();sweepFx.cut();
    }
    const trail=spec?.trail??window;
    fx.step(dt,active&&!recall.airborne&&!striking&&inWindow(time,trail),tip,heel,.19);
    if(bossRound){
      bossFx.step(dt);
      if(!active||(!bossEnemy.strikingWith&&!bossEnemy.footwork))bossFx.conceal();
    }
    sweepFx.gather(hero.position,ultimate&&time<strike.windup?ease(time,0,strike.windup):0);
    const t0=striking?T.MathUtils.clamp((window[0]-before)/dt,0,1):0;
    const t1=striking?T.MathUtils.clamp((window[1]-before)/dt,0,1):0;
    const shock=ultimate&&before<strike.release&&time>=strike.release;
    // Lock the direction during the wind-up. A later sidestep can
    // escape the arc, without giving either actor invulnerability.
    if(bossRound&&ultimate&&before<strike.windup&&time>=strike.windup)
      arcTarget.copy(bossEnemy.anchor.position);
    const ranged=shock&&bossRound&&!hit.size&&hero.position.distanceTo(bossEnemy.anchor.position)>3.25;
    if(ranged){
      crescent.launch(hero.position,arcTarget);
      clouds.impact(hero.position,1.03);
      sound('rise');
    }
    const heavy=move==='HeavyAttack';
    const land=giant?greatSage.climb+greatSage.land:starfall.land;
    const landing=(giant||falling)&&before<land&&time>=land;
    if(landing){
      starCentre.copy(giant?sage.mark:heel).setY(floor+.09);
      recall.land(starCentre,walk.yaw);
      sweepFx.cleave(starCentre,walk.yaw,floor,camera);
      if(!giant)clouds.impact(starCentre,1.84);
      mist.ground(starCentre,walk.yaw,floor);
      mist.burst(starCentre,0,1,giant?3.2:1.96);
      if(giant)sweepFx.impactGlow.set(starCentre.x,floor+.42,starCentre.z,2.1);
      // A direct contact has already triggered its hit stop.
      if(!hit.size){
        hitBeat(1.24);
        hold=Math.max(hold,.076);
        sound('sundering');
      }
    }
    starRings(giant?'StarFall':move,giant?time-land+starfall.land:time,starCentre);
    const strikingEnd=falling?heel:tip,previousEnd=falling?lastHeel:lastTip;
    const speed=swingDirection.subVectors(strikingEnd,previousEnd).length()/dt;
    const starGlow=giant?ease(greatSage.story(time),greatSage.grip,greatSage.grip+.20)*(1-ease(time,land+.38,land+.85)):falling?starfall.glow(time):0;
    sweepFx.follow(ultimate?spinCentre:hero.position,tip,heel,active?move:null,time,speed,striking,starGlow);
    // Damage windows also contain small pauses and recoil. Only draw moving
    // strokes, and separate them before resuming so they never bridge a pause.
    if(striking){
      if(speed>3.2){
        const weight=ultimate?1.22:heavy?1.13:move==='Counter'?1.23:index===2?1.14:bossRound?1.02:.89;
        sweepFx.trace(strikingEnd,staffHand,previousEnd,lastHand,t0,t1,weight);
      }else if(sweepFx.slash.tracing)sweepFx.cut();
    }
    if(active&&heavy&&before<spec.hits[0][1]&&time>=spec.hits[0][1]){
      sweepFx.cleave(tip,hero.rotation.y,floor,camera);
      clouds.impact(tip,1.44);
      mist.ground(tip,hero.rotation.y,floor);
      hitBeat(.72);
    }
    if(shock&&!ranged){
      // The short link keeps the circular arc but leaves the next takeoff
      // visible above the clouds. The standalone skill keeps its full wave.
      if(recall.active)clouds.impact(spinCentre,1.14);
      else sweepFx.release(spinCentre,camera);
    }
    if(active&&!bossRound)heroNdc.copy(hero.position).addScaledVector(up,1.05).project(camera);
    let simultaneous=enemies.filter(g=>g.hp>0&&g.strikingWith).length;
    for(const g of enemies){
      g.recoil?.restore();
      const p=g.anchor.position;
      if(g.delay>0){
        if(active)g.delay=Math.max(0,g.delay-dt);
        if(g.delay>0)continue;
      }
      if(g.hp>0)g.anchor.visible=true;
      if(g.hp<=0){
        const fall=g.fall;
        g.fall=Math.min(1,g.fall+dt*(g.launched?1.12:2.3));
        g.body.rotation.x=g.launched?-.38*ease(g.fall,0,.12)-.97*g.fall:-1.35*g.fall;
        g.body.position.y=-2.8*g.fall*g.fall;
        if(g.sweptAway){
          const slide=(g.launched?g.flightRange:2.15)*(ease(g.fall,0,.79)-ease(fall,0,.79));
          p.x+=g.pushX*slide;p.z+=g.pushZ*slide;
          g.body.position.y+=(g.launched?g.lift:1.42)*Math.sin(Math.PI*g.fall);
          g.body.rotation.z=-g.pushX*.70*g.fall;
        }
        g.anchor.visible=g.fall<1;g.motion.play('hit');g.motion.step(dt);continue;
      }
      g.bar.quaternion.copy(g.anchor.quaternion).invert().multiply(camera.quaternion);
      const cameraDistance=g.anchor.position.distanceTo(camera.position);
      g.bar.scale.setScalar(T.MathUtils.clamp(cameraDistance*.058,.18,1));
      g.bar.visible=!g.boss&&!cleanView&&cameraDistance>2.25;
      if(active&&g.bar.visible){
        g.bar.getWorldPosition(barNdc).project(camera);
        // Do not put foreground health bars across the hero's face or hands.
        if(Math.abs(barNdc.x-heroNdc.x)*camera.aspect<.30&&Math.abs(barNdc.y-heroNdc.y)<.26)g.bar.visible=false;
      }
      if(!active)continue;
      let dx=hero.position.x-p.x,dz=hero.position.z-p.z,d=Math.hypot(dx,dz);dx/=d||1;dz/=d||1;
      // Allow crossovers during rolls and flight, but don't let two idle
      // roots occupy the same space after a close pursuit.
      if(g.boss&&!bound&&d<1.1&&g.liftHeight<.12&&!falling&&!giant&&!dragonCast&&!spec?.evade&&g.body.visible){
        if(d<.001){dx=Math.sin(g.anchor.rotation.y);dz=Math.cos(g.anchor.rotation.y)}
        const push=(1.1-d)*(1-Math.exp(-18*dt));
        displaceHero(hero,walk,dx*push,dz*push);
        const left=1.1-Math.hypot(hero.position.x-p.x,hero.position.z-p.z);
        if(left>0&&!g.strikingWith){p.x-=dx*left;p.z-=dz*left;duelArena.confine(p)}
      }
      // Both the free shaft and the advancing shock can miss. Only the
      // actual contact drives recoil, damage, health bars and sound.
      const freeHit=recall.airborne&&recall.touch(g,contact);
      const waveHit=!landing&&!hit.has(g)&&recall.waveHit(g,contact);
      if(freeHit||waveHit){
        const damage=waveHit?5:2;
        if(g.boss){
          hurtBoss(g,damage,waveHit?22:8,dx,dz,camera,waveHit?true:null);
        }else{
          hit.add(g);g.hp=Math.max(0,g.hp-damage);g.stun=.34;
          g.lunge=0;g.strikingWith=null;g.cool=.7;
          g.kick=waveHit?6:2.8;g.pushX=-dx;g.pushZ=-dz;
          g.fill.scale.x=g.hp/g.max;g.fill.position.x=(g.hp/g.max-1)*.5;
          sweepFx.impact(contact,camera,1.2,enemyPush.set(-dx,0,-dz),'heavy');
          sound('hit');
          if(!g.hp){g.sweptAway=true;g.bar.visible=false;continue}
        }
      }
      const contactStrike=ultimate&&striking&&!hit.has(g)&&touches(g,p,tip,heel,t0,t1);
      const cloudStrike=shock&&!hit.has(g)&&d<(g.boss?3.25:3.6)&&(!g.boss||g.liftHeight<.55);
      // A jumping target can clear the cloud shock but still intersect
      // the descending shaft. Check this only on the single impact tick.
      let directContact=false;
      if(giant&&landing&&g.boss&&g.liftHeight>=.85&&g.body.visible){
        lower.copy(p).addScaledVector(up,.38+g.liftHeight);
        upper.copy(p).addScaledVector(up,1.82+g.liftHeight);
        directContact=capsuleContact(tip,heel,lower,upper,contact)<.54**2;
      }
      const starHit=landing&&!hit.has(g)&&(directContact||((!g.boss||g.liftHeight<.85)&&
        Math.hypot(p.x-starCentre.x,p.z-starCentre.z)<(giant?greatSage.radius:starfall.radius)));
      if(starHit&&!directContact)contact.copy(p).addScaledVector(up,.68);
      let dragonHit=false;
      const ramming=dragonCast&&time>=dragonForm.charge[0]&&before<dragonForm.charge[1];
      const canHitDragonTarget=g.boss?dragonHits<3&&time>=dragonNextHit:!hit.has(g);
      if(dragonCast&&canHitDragonTarget&&(ramming||dragon.fire.root.visible)){
        const lift=g.boss?g.liftHeight:0;
        lower.copy(p).addScaledVector(up,.38+lift);
        upper.copy(p).addScaledVector(up,1.82+lift);
        dragonHit=dragon.fire.touches(lower,upper,contact)||
          (ramming&&capsuleContact(previousNose,dragon.nose,lower,upper,contact)<dragonForm.radius**2);
        if(dragonHit)dragon.flash(time);
      }
      const finisher=index===2||(spec?.advance&&index===spec.hits.length-1);
      const power=giant?greatSage.damage:dragonHit?(g.boss&&dragonHits>0?dragonForm.breathDamage:dragonForm.damage):falling?starfall.damage:heavy?3:finisher?2:1;
      if(g.boss){
        const arcHit=ultimate&&!hit.has(g)&&crescent.step(dt,g,contact);
        const inReach=!starHit&&!ultimate&&striking&&!hit.has(g)&&d<4.4;
        const connects=inReach&&!crossBlows(g,camera,heel,tip,dx,dz)&&touches(g,p,tip,heel,t0,t1);
        if(starHit||dragonHit||connects||contactStrike||cloudStrike||arcHit){
          if(cloudStrike&&!contactStrike)contact.copy(p).addScaledVector(up,.65);
          const damage=arcHit?2:ultimate?(contactStrike?strike.multiplier:1):power;
          if(connects)rewardStrike();
          const dragonGuard=dragonHits>0?10:dragonForm.guardDamage;
          if(dragonHit){
            dragonHits++;
            dragonNextHit=time+dragonForm.breathInterval;
          }
          hurtBoss(g,damage,giant?65:dragonHit?dragonGuard:falling?39:ultimate?20:heavy?26:8,dx,dz,camera,
            arcHit&&isSpell(g.strikingWith)?null:ultimate?contactStrike:null,connects||contactStrike);
        }
        if(g.hp){
          duelAI(g,dt,hero,camera,d,dx,dz);
          g.recoil.step(dt);
        }
        continue;
      }
      if(contactStrike||cloudStrike){
        sound('hit');
        g.pushX=-dx;g.pushZ=-dz;
        if(contactStrike){
          const span=b.distanceTo(a);
          const along=span?T.MathUtils.clamp(contact.distanceTo(a)/span,0,1):1;
          const vx=T.MathUtils.lerp(heel.x-lastHeel.x,tip.x-lastTip.x,along);
          const vz=T.MathUtils.lerp(heel.z-lastHeel.z,tip.z-lastTip.z,along);
          const speed=Math.hypot(vx,vz);
          if(speed>.0001){g.pushX=vx/speed;g.pushZ=vz/speed}
          if(!hit.size){hold=strike.hitstop;hitBeat(.63)}
          sweepFx.impact(contact,camera,1.18,swingDirection);
        }else contact.copy(p).addScaledVector(up,.6);
        hit.add(g);
        mist.burst(contact,g.pushX,g.pushZ,contactStrike?1.65:.70);
        const damage=contactStrike?strike.multiplier:2;
        g.hp=Math.max(0,g.hp-damage);g.fill.scale.x=g.hp/g.max;g.fill.position.x=(g.fill.scale.x-1)*.5;
        g.flightRange=strike.knockback*(contactStrike?1:.50);
        g.strikingWith=null;g.lunge=0;g.speed=0;
        if(!g.hp){
          g.motion.play('hit');g.lift=2.95;g.sweptAway=g.launched=true;g.bar.visible=false;
        }else{
          g.stun=.38;g.cool=Math.max(g.cool,.8);g.kick=g.flightRange*8;
        }
        continue;
      }
      if(starHit||dragonHit||(!ultimate&&striking&&!hit.has(g)&&d<4.4&&touches(g,p,tip,heel,t0,t1))){
        if(!hit.size){
          sound(heavy||finisher||starHit||dragonHit?'hit':'tap');
          hold=Math.max(hold,heavy?.065:.035);
          hitBeat(heavy?.78:finisher?.58:.36);
        }
        rewardStrike();
        hit.add(g);g.hp=Math.max(0,g.hp-power);g.stun=.38;g.lunge=0;g.strikingWith=null;g.cool=.8;
        g.kick=giant||falling||dragonHit?6:heavy?3.5:2.4;g.pushX=-dx;g.pushZ=-dz;
        g.fill.scale.x=g.hp/g.max;g.fill.position.x=(g.hp/g.max-1)*.5;
        sweepFx.impact(contact,camera,heavy?1.32:finisher?1.14:1,swingDirection,heavy?'heavy':finisher?'default':'light');
        mist.burst(contact,-dx,-dz,heavy?1.3:.82);
        if(!g.hp){g.sweptAway=(move==='Attack1'&&index===2)||giant||falling||dragonHit;g.bar.visible=false;notify('天兵败退')}
      }
      if(g.hp<=0){
        g.motion.play('hit');g.motion.step(dt);continue;
      }
      g.stun=Math.max(0,g.stun-dt);
      g.cool=Math.max(0,g.cool-dt);
      let liveSpear=false,distanceWalked=0;
      if(g.stun){
        g.motion.play('hit');
        const slide=g.kick*(1-Math.exp(-8*dt))/8;
        p.x+=g.pushX*slide;p.z+=g.pushZ*slide;g.kick*=Math.exp(-8*dt);
      }else if(g.strikingWith){
        const before=g.lunge,duration=g.motion.duration(g.strikingWith);
        g.lunge+=dt;
        const mark=g.strikingWith==='slash'?.38:.46;
        const step=(ease(g.lunge,mark-.20,mark+.08)-ease(before,mark-.20,mark+.08))*.50;
        const advance=Math.min(step,Math.max(0,d-1.15));
        p.x+=g.aimX*advance;p.z+=g.aimZ*advance;
        liveSpear=!g.spearHit&&g.lunge>=mark-.055&&before<mark+.10;
        if(g.lunge>=duration){
          g.strikingWith=null;g.cool=1.25;
        }
      }else{
        const yaw=Math.atan2(dx,dz),delta=yaw-g.anchor.rotation.y;
        g.anchor.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-13*dt));
        const range=1.83,closing=d>range+.08;
        const gap=d-range;
        const pace=g.paceScale*(T.MathUtils.lerp(.58,1.73,ease(gap,.08,.98))+1.60*ease(gap,1.35,4.65));
        g.speed=T.MathUtils.damp(g.speed,closing?pace:0,8,dt);
        const step=Math.min(Math.max(0,d-range),g.speed*dt);
        p.x+=dx*step;p.z+=dz*step;
        distanceWalked=step;
        if(closing)g.cool=Math.max(g.cool,.15);
        const angle=dx*Math.sin(g.anchor.rotation.y)+dz*Math.cos(g.anchor.rotation.y);
        if(!closing&&!g.cool&&simultaneous<2&&angle>.82){
          g.strikingWith=(g.reverse=!g.reverse)?'slash':'reverse';
          g.lunge=0;g.aimX=dx;g.aimZ=dz;
          g.speed=0;g.spearHit=false;simultaneous++;
          g.motion.play(g.strikingWith);
        }else{
          const running=g.speed>2.36;
          g.motion.play(closing?(running?'run':'walk'):'idle');
        }
      }
      // Clear a ring around the player so soldiers can converge without overlapping.
      for(const other of enemies){
        if(other===g||other.hp<=0||!other.anchor.visible)continue;
        const ax=p.x-other.anchor.position.x,az=p.z-other.anchor.position.z;
        const gap=Math.hypot(ax,az);
        if(gap>.001&&gap<1.34){p.x+=ax/gap*(1.34-gap)*dt*5;p.z+=az/gap*(1.34-gap)*dt*5}
      }
      g.motion.step(dt,distanceWalked);
      g.recoil?.step(dt);
      const evading=liveSpear&&!invul&&evadeProtection();
      if(liveSpear&&(evading||!protectedPlayer())&&spearTouches(g,hero)){
        g.spearHit=true;
        if(evading)rewardEvade(hero);
        else if(!catchStrike(g,1,hero,camera))damagePlayer(contact,1,g.anchor,hero,camera);
      }
      g.fill.material.color.setHex(g.strikingWith&&g.lunge<.30?0xffed8d:g.color);
    }
    if(active){
      if(bossRound&&bossEnemy.hp&&hp){
        const blocked=awakening(bossEnemy)||clinch||bound||bossEnemy.strikingWith==='judgment'||bossEnemy.strikingWith==='axe';
        array.step(dt,bossEnemy,hero.position,blocked,(at,inside,damage)=>{
          stormImpact(at,0,hero.position);
          if(!inside||protectedPlayer()||clinch||bound)return;
          contact.copy(hero.position).addScaledVector(up,.55);
          damagePlayer(contact,damage,bossEnemy.anchor,hero,camera,true);
        });
        const trackedTarget=lead=>predictTarget(aimPoint,bossEnemy,hero.position,lead,3.1);
        bossFx.field.step(dt,trackedTarget,floor,(at,radius,index)=>{
          stormImpact(at,index,hero.position);
          if(protectedPlayer()||Math.hypot(hero.position.x-at.x,hero.position.z-at.z)>=radius)return;
          contact.copy(hero.position).addScaledVector(up,.55);
          damagePlayer(contact,1,bossEnemy.anchor,hero,camera,true);
        });
        if(bossEnemy.hp<=bossEnemy.max*.30){
          if(!blocked&&!bossFx.field.active&&!weatherField.active){
            weatherStrikeIn-=dt;
            if(weatherStrikeIn<=0){
              weatherField.cast();
              weatherStrikeIn=2.1+Math.random()*1.9;
            }
          }
          if(weatherField.active)weatherField.step(dt,hero.position,floor,(at,radius)=>{
            stormImpact(at,0,hero.position);
            if(!hp||clinch||bound||protectedPlayer()||
                Math.hypot(hero.position.x-at.x,hero.position.z-at.z)>=radius)return;
            contact.copy(hero.position).addScaledVector(up,.55);
            weatherOrigin.position.copy(at);
            damagePlayer(contact,1,weatherOrigin,hero,camera,true);
          });
        }
      }
      lastHeel.copy(heel);lastTip.copy(tip);lastHand.copy(staffHand);
      if(!hp){
        sound('lost');recall.reset();phase=bossRound?'boss-lost':'lost';sweepFx.active=false;if(bossRound)endBossGesture(bossEnemy);move=null;fighter.leave();notify('败下阵来');
        return;
      }
      // Resolve the whole contact slice before changing the move. All enemies
      // in this slice must see the same strike window and sampled endpoints.
      if(reaction==='Clinch'){beginClinch(hero,walk);return}
      if(reaction){
        const next=reaction;reaction=null;
        if(!bound){
          cancelEvade=queuedRoll=queuedAttack=null;
          bufferedLight=sampled=false;hit.clear();fx.cut();sweepFx.cut();
          turnedFrom=walk.yaw;
          const angle=Math.atan2(playerPush.x,playerPush.z)-turnedFrom;
          turn=next==='Knockdown'?Math.atan2(Math.sin(angle),Math.cos(angle)):0;
          move=next;time=0;fighter.play(move);
          return;
        }
      }
      if(enemies.every(g=>g.hp<=0&&g.fall>=1)&&(!spec||time>=spec.duration)){
        if(!bossRound&&wave<waveCount){
          waveDelay+=dt;
          if(waveDelay>=.82){waveDelay=0;hp=Math.min(maxHealth,hp+2);releaseWave(hero.position);notify('第二队天兵从侧翼压上')}
        }else{
          sound('win');recall.reset();phase=bossRound?'won':'cleared';sweepFx.active=false;move=null;fighter.leave();
          notify(bossRound?'杨戬败退':'天兵已清');
          return;
        }
      }
      if(bound)return;
      if(comboFollow&&!hold&&time>=comboFollow.executeAt){
        const {kind}=comboFollow;
        comboFollow=null;move=null;
        if(kind==='heavy'){
          startMove('HeavyAttack',hero,walk);notify('连招 · 重劈');
        }else{
          attack(hero,walk,kind);
          if(!move)resumeMovement(walk);
        }
        return;
      }
      const stopLight=move==='Attack1'&&(recall.chasing||time>=(lightBeats===spec.hits.length?spec.release:spec.hits[lightBeats-1][1]+.018));
      const resume=!cancelEvade&&!comboFollow&&(stopLight||
        (spec?.evade&&time>=spec.evade.land&&(walk.weight>.08||queuedRoll||queuedAttack))||
        (spec?.advance&&time>=spec.release&&(walk.weight>.08||bufferedLight)));
      if(spec?.reaction&&time>=spec.release){
        // Release input at the original 1 s mark. The mixer can finish the
        // recovery on its own unless a new command interrupts it first.
        move=null;
      }else if(spec?.chain && time>=spec.chain[0]){
        startMove(move==='Attack1'?'Attack2':'Attack3',hero,walk);
      }else if(spec&&!hold&&(time>=spec.duration||resume)){
        if(spec.evade&&queuedRoll){
          const {right,forward}=queuedRoll;
          move=null;evade(hero,walk,right,forward,true);
        }else if(spec.evade&&queuedAttack){
          const kind=queuedAttack;queuedAttack=null;move=null;
          if(kind==='light')startMove('Counter',hero,walk);
          else{
            attack(hero,walk,kind);
            if(!move)resumeMovement(walk);
          }
        }else if(bufferedLight){
          bufferedLight=false;
          startMove('Attack1',hero,walk);
        }else{
          move=null;resumeMovement(walk);
        }
      }
    }
  }
  return {loadGuards,reset,begin,beginBoss,attack,evade,tick,bind(value){
      fighter=value;heroHead=fighter.rig.model.getObjectByName('mixamorigHead');
      heroHips=fighter.rig.legs[0].top.parent;lightCharacter(fighter.rig.model);
    },
    retryBoss(){
      recall.reset();
      clinch=null;
      comboFollow=null;
      bossEnemy.castProp.reset();
      crescent.reset();launched=false;
      bound=0;bossFx.reset();array.reset();clouds.reset();mist.reset();
      sweepFx.axeWave.w=1;
      bossEnemy.bar.visible=false;
      phase='cleared';hp=maxHealth;bossRound=false;enemies=guards;
    },
    get recallCooldown(){return Math.ceil(recallCooldown)},
    get recallActive(){return recall.active},
    recallPursuit(hero,input){return recall.pursuit(hero,input,arena())},
    get sageCooldown(){return Math.ceil(sageCooldown)},
    get sweepCooldown(){return Math.ceil(sweepCooldown)},
    sageCamera(camera,hero){if(move==='GreatSage')sage.direct(camera,hero,time)},
    get dragonCooldown(){return Math.ceil(dragonCooldown)},
    get dragonActive(){return move==='DragonForm'},
    get dragonLocked(){return bossRound&&move==='DragonForm'&&bossEnemy.hp>0},
    get dragonFraming(){return move==='DragonForm'?ease(time,0,dragonForm.change)*
      (1-ease(time,dragonForm.restore-.12,dragonForm.duration)):0},
    get starLift(){return move==='StarFall'?starfall.lift(time,fighter.rig.model.scale.x):0},
    get attacking(){
      if(recall.active)return true;
      if(clinch||bound>0||hold>0)return true;
      if(!move)return false;
      if(moves[move].blocking||move==='GreatSage'||move==='StarFall'||move==='DragonForm'||moves[move].reaction)return true;
      if(moves[move].advance)return time<moves[move].release;
      const evasion=moves[move].evade;
      if(evasion)return time<evasion.land||!!queuedRoll||!!queuedAttack;
      return move==='SweepingStrike'||time<(move==='Attack1'?moves.Attack1.duration-.08:steps.HeavyAttack.release);
    },
    get arena(){return arena()},
    get phase(){return phase},
    startCloseExchange(hero,walk){
      solo=makeSolo(fighter.rig.model,bossEnemy.body);
      soloTime=0;
      bossEnemy.guard=65;
      startBossStrike(bossEnemy,'parry');
      attack(hero,walk,'light');
      attack(hero,walk,'light');
    },
    startShowcaseSpell(){
      beginStep(bossEnemy,'eclipse',0,1);
      sound('rise');
    },
    get cleanView(){return cleanView},
    set cleanView(value){cleanView=value},
    get crowd(){return crowd},
    get liftFraming(){
      if(move!=='Attack1')return 0;
      const {takeoff,landing,cancel}=moves.Attack1;
      return ease(time,takeoff-.20,takeoff+.14)*(1-ease(time,landing,cancel[0]));
    },
    get heavyStrike(){return move==='HeavyAttack'},
    get formationFraming(){return bossRound?0:1-ease(waveAge,.55,3.6)},
    get skillState(){return move==='GreatSage'||move==='StarFall'||move==='DragonForm'?move:move==='SweepingStrike'?strikePhase(time):'Idle'},
    get strikeFraming(){return move==='SweepingStrike'?ease(time,0,strike.windup*.65)*(1-ease(time,strike.release,strike.duration)):0},
    get burst(){return move==='SweepingStrike'?ease(time,strike.windup,strike.drive)*(1-ease(time,strike.release,strike.duration)):0},
    // Stay below the airborne guards until the front fills the frame.
    get overhead(){return sweepFx.wave.w<.185?0:1-ease(sweepFx.wave.w,.47,.87)},
    get contactZoom(){return impactForce*(1-ease(impactAge,0,.16))},
    get sweepTurn(){return !recall.active&&move==='SweepingStrike'?ease(time,strike.windup,strike.release):0},
    get shake(){
      const t=time-strike.windup;
      const sweep=move==='SweepingStrike'&&t>0&&t<.16?strike.shake*Math.sin(t*104)*(1-t/.16):0;
      const hit=impactAge<.22?.095*impactForce*Math.cos(impactAge*62)*(1-impactAge/.22)**2:0;
      return sweep+hit*kickSide;
    },
    get impactDip(){
      const t=impactAge;
      return t<.24?.10*impactForce*Math.sin(t*35)*(1-t/.24)**2:0;
    },
    get hurtFlash(){return hurtAge<.30?.32*hurtForce*(1-hurtAge/.30)**2:0},
    get attackCloseup(){
      if(recall.active&&move!=='StarFall')return 0;
      if(move==='StarFall')return starfall.closeup(time);
      if(move==='HeavyAttack')return .65*ease(time,0,.36)*(1-ease(time,.74,1.28));
      if(move==='Attack1')return .86*ease(time,0,.30)*(1-ease(time,moves.Attack1.cancel[0],moves.Attack1.duration));
      return move==='SweepingStrike'? .56*ease(time,0,strike.windup)*(1-ease(time,strike.windup,strike.drive)):0
    },
    get spinCentre(){return spinCentre},
    get sweepEffect(){return sweepFx},
    frameClinch(position,aspect){clinch?.frame(position,time,aspect)},
    get bossEffect(){return bossRound?bossFx:null},
    get bossPosition(){return bossRound&&phase==='active'?bossEnemy.anchor.position:null},
    get bossLift(){return bossRound?bossEnemy.liftHeight:0},
    get eclipseTime(){
      return bossRound&&phase==='active'&&bossEnemy.footwork?.kind==='eclipse'?bossEnemy.footwork.elapsed:0;
    },
    get judgmentFraming(){
      if(!bossRound||bossEnemy.strikingWith!=='judgment')return 0;
      const t=bossEnemy.lunge;
      return ease(t,0,.74)*(1-ease(t,1.72,2.42));
    },
    get axeFraming(){
      if(!bossRound||bossEnemy.strikingWith!=='axe')return 0;
      const t=bossEnemy.lunge;
      return ease(t,.14,.88)*(1-ease(t,1.54,2.12));
    },
    get axeRiseFraming(){
      if(!bossRound||bossEnemy.strikingWith!=='axe')return 0;
      const t=bossEnemy.lunge,{air,summon}=yangjianMoves.axe;
      return ease(t,air[0],.76)*(1-ease(t,summon,summon+.28));
    },
    get axeImpactFraming(){
      const t=sweepFx.axeWave.w*axeWaveDuration;
      return ease(t,0,.29)*(1-ease(t,.77,1.62));
    },
    get bossShake(){
      const age=this.eclipseTime;
      if(age){
        const after=age-(age>=eclipse.ringHit?eclipse.ringHit:eclipse.coreHit);
        return after>=0&&after<.36 ? .21*Math.sin(after*64)*(1-after/.36)**2 : 0;
      }
      const elapsed=sweepFx.axeWave.w*axeWaveDuration;
      if(elapsed<.31)return .26*Math.sin(elapsed*66)*(1-elapsed/.31)**2;
      const attack=bossRound&&yangjianMoves[bossEnemy.strikingWith];
      if(!(attack?.air||attack?.bolts)||attack===yangjianMoves.axe)return 0;
      const mark=attack.bolts?.find(bolt=>bossEnemy.lunge<bolt.mark+.19)?.mark??attack.mark;
      const t=bossEnemy.lunge-mark;
      return t>0&&t<.19?.125*Math.sin(t*79)*(1-t/.19):0;
    },
    get opponent(){
      const g=bossEnemy;
      return bossRound&&phase==='active'?{hp:g.hp,max:g.max,warning:bossFx.eclipse.warning||array.label,life:g.hp/g.max,guard:g.guard/duel.guard,
        broken:g.broken>0,enraged:g.enraged}:null;
    },
    get playerHud(){
      const enemiesLeft=bossRound?(bossEnemy?.hp??0):
        enemies.filter(enemy=>enemy.hp>0).length+(waveCount-wave)*waveSize;
      const enemyCount=bossRound?duel.life:waveCount*waveSize;
      const enemyName=bossRound?'杨戬':'天兵';
      const precise=preciseEvade&&moves[move]?.evade;
      const lightBeat=move==='Attack1'?Math.max(1,moves.Attack1.hits.findLastIndex(([start])=>time>=start)+1):0;
      const action=recall.active?recall.label:move==='DragonForm'&&bossRound?'白龙 · 锁定杨戬':
        bound?'被定身':move==='Stagger'?'受击踉跄':move==='Knockdown'?'倒地':
        hurtAge<.30?'受到攻击':move==='GreatSage'?sageName:
        precise?(queuedAttack==='light'?'精准闪避 · 已接反挑':queuedRoll||queuedAttack?'精准闪避':'精准闪避 · 普攻反挑'):
        lightBeat?`三连棍 · ${lightBeat}/3`:bossRound&&bossEnemy?.sweepStun>0?'杨戬踉跄':moves[move]?.label??'';
      const link=comboWindow();
      const canHeavy=!!link&&!link.heavy&&!comboFollow;
      const options=[];
      if(clinch)options.push(blockFollow?[null,'已接反击']:['J','分开后反击']);
      if(caught())options.push(['J','反击'],['block','续挡']);
      if(!precise&&!queuedAttack&&canFollowEvade())options.push(['J','反挑']);
      if(canHeavy)options.push(['heavy','重劈']);
      if(link&&!comboFollow){
        if(!sageCooldown&&hasRage(skillRageCost('sage')))options.push(['G',sageName]);
        if(!sweepCooldown&&hasRage(skillRageCost('ultimate')))options.push(['R','横扫']);
        if(hasRage(skillRageCost('starfall')))options.push(['Q','坠星']);
      }
      const followName=comboFollow&&{heavy:'重劈',ultimate:'横扫',starfall:'坠星',sage:sageName}[comboFollow.kind];
      const combo=followName?[['接',followName]]:options;
      return {health:hp,maxHealth,rage,enemyName,enemiesLeft,enemyCount,action,combo,canHeavy};
    }
  };
}
