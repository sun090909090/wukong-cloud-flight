import {unpackGlb} from './gpu-textures.js?v=fast1';
import {soloDuration} from './gate-solo.js?v=arc2';
import {createComet,createSunGate} from './flight-radiance.js';
import {enableDuelSound,sound,flightWind,bindSoundButton} from './duel-sound.js?v=audio3';
import {createDescent,flightShot} from './gate-descent.js?v=comet';
import {makeSkyPose} from './flight-pose.js?v=comet';
import {mistLobe} from './storm-mist.js?v=fall';
import {sweepingStrike} from './sweeping-strike.js?v=skill-links';
import {gateWalkSpeed,gateWalkStride,gateRunSpeed,wukongRunStride as gateRunStride} from './gate-walk.js?v=lowrun';
import {gateRigAssets,createGateFighter} from './gate-fighter.js?v=recall-step';
import {createGateSkirmish,maxRage,skillRageCost,sageName} from './gate-skirmish.js?v=audio3';
import {createBattleControls} from './battle-controls.js?v=return-1';
import {makeArrivalWalk,makeWalkPose} from './arrival-walk.js?v=arena';
import {bendCape as applyCapeBend} from './cape-bend.js?v=character-surfaces';
import {frameShowcase,frameExchange} from './gate-showcase.js?v=arc2';
import {createDuelWeather} from './duel-weather.js';
import {createCloudRenderer} from './cloud-rendering.js?v=gold-light1';
import * as T from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { makeReflectionMap,finishCostume,smoothStaffNormals } from './lookdev.js?v=character-surfaces';
import { attachIdleHand } from './grip-fit.js';
import { createOpening } from './opening.js?v=fast1';
import { OBJLoader } from './vendor/addons/loaders/OBJLoader.js';
import { createFlightCombat } from './flight-combat.js?v=fall';
import { ascent,confrontation,encounterDistance } from './heaven-gate.js';
import {createYangjianEntrance} from './yangjian-entrance.js?v=fast1';
const el=id=>document.getElementById(id),canvas=document.querySelector('canvas');
let renderer;
try{renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'})}catch(error){el('message').textContent='当前浏览器无法启动 WebGL，请开启硬件加速后重新打开。';el('start').hidden=true;throw error}
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.1,720);
scene.fog=new T.FogExp2(0xc8d9e5,.009);
// Light returned by the cloud deck reaches the underside of the costume.
const skylight=new T.HemisphereLight(0xcce0ff,0x9baac5,1.14);scene.add(skylight);
const sunLight=new T.DirectionalLight(0xffdaaa,1.62);sunLight.position.set(-16,34,15);scene.add(sunLight);
const faceLight=new T.DirectionalLight(0xf6d3a3,1.12);
faceLight.position.set(5,7,-4);scene.add(faceLight,faceLight.target);
// Restrict the shadow frustum to the fighters. Distant kings never enter
// this map, and the volumetric deck handles its own contact falloff.
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
faceLight.castShadow=true;
faceLight.shadow.autoUpdate=false;
// Allocate a valid depth texture before the first lit draw, even at rest.
faceLight.shadow.needsUpdate=true;
faceLight.shadow.mapSize.set(1024,1024);
faceLight.shadow.normalBias=.018;
faceLight.shadow.bias=-.00026;
Object.assign(faceLight.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.2,far:25});
faceLight.shadow.camera.updateProjectionMatrix();
const keyDirection=new T.Vector3(6.5,9.1,-5.2);
const reflection=makeReflectionMap(renderer);
const stormReflection=makeReflectionMap(renderer,true);
const plumeTime={value:0};
function group(parent){const p=new T.Group();parent.add(p);return p}
const hero=group(scene),rider=group(hero);
const openingScale=1.42,riderFootY=.39;
const launchDuration=1.85,climbHeight=5.6,cruiseSpeed=7.9,brakingDistance=21;
const {clamp,smootherstep}=T.MathUtils;
const airCombat=createFlightCombat(scene,routeHeight);
const strikeButton=el('strike');
const bodyCenter=new T.Vector3(),staffTip=new T.Vector3(),staffHeel=new T.Vector3();
const feetWorld=new T.Vector3();
const opening=createOpening(scene,camera,canvas,reflection,renderer);
const yangjian=createYangjianEntrance(scene,renderer,stormReflection,el('yangjian-name'));
const weather=createDuelWeather();
const atmosphere=createCloudRenderer(renderer,{terrain:true,middle:false,weather});
const cloudSelect=el('cloud-quality'),cloudOptions=el('cloud-options');
const battleSettings=el('battle-settings'),settingsToggle=el('settings-toggle');
const actionControls=createBattleControls(battleSettings);
const battleQualitySlot=el('battle-quality-slot'),generalQualitySlot=el('general-quality-slot');
const playerHealth=el('player-health'),playerHealthCount=el('player-health-count'),playerHealthFill=el('player-health-fill');
const rageMeter=el('rage-meter'),rageFill=el('rage-fill'),rageAmount=el('rage-amount');
const battleOpponents=el('battle-opponents'),playerCombatState=el('player-combat-state');
let frozenFrame=false;
canvas.addEventListener('webglcontextrestored',()=>{frozenFrame=false});
const touchPointer=matchMedia('(pointer: coarse)');
let savedCloudQuality=touchPointer.matches?'medium':'high';
try{savedCloudQuality=localStorage.getItem('cloud-quality')||savedCloudQuality}catch{}
const selectedCloudQuality=new URLSearchParams(location.search).get('cloud')||savedCloudQuality;
if(atmosphere.setQuality(selectedCloudQuality))cloudSelect.value=selectedCloudQuality;
cloudSelect.addEventListener('change',()=>{
  frozenFrame=false;
  atmosphere.setQuality(cloudSelect.value);
  try{localStorage.setItem('cloud-quality',cloudSelect.value)}catch{}
});
const staff = group(scene);
let capeCloth, updateFlightPose,updateWalkPose;
const walk=makeArrivalWalk();
const groundFight=createGateSkirmish(scene,stormReflection,signal,atmosphere.densityMap,renderer.extensions.has('WEBGL_compressed_texture_etc'),renderer);
const descent=createDescent(scene,stormReflection,groundFight.sweepEffect,camera);
const muster=el('muster'),hurtVignette=el('hurt-vignette');
let prepareGroundFighter,fighterLoading,groundLoading,groundReady=false,groundFailed=false;
let bossLoading,bossFailed=false;
function warmGroundFighter(){
  if(groundLoading||groundReady||!prepareGroundFighter)return;
  groundFailed=false;
  fighterLoading??=prepareGroundFighter().catch(error=>{fighterLoading=null;throw error});
  groundLoading=Promise.all([groundFight.loadGuards(),fighterLoading]).then(([ready,fighter])=>{
    groundReady=ready;
    if(ready)groundFight.bind(fighter);
    groundFailed=!ready;
  }).catch(error=>{
    groundFailed=true;console.error('对战角色加载失败',error);
  }).finally(()=>{groundLoading=null;syncFightUI(true)});
  syncFightUI(true);
}
let lastFightUI='';
const duelHud=el('duel-hud');
const dragonButton=el('dragon-form');
const comboHint=el('combo-hint'),heavyButton=el('heavy-strike');
const skillButtons=[
  {button:el('return-staff'),get key(){return actionControls.label('recall')},kind:'recall',name:'回天棍',timer:el('recall-cooldown')},
  {button:el('starfall'),key:'Q',kind:'starfall',name:'踏云坠星',timer:el('starfall-cooldown')},
  {button:el('great-sage'),key:'G',kind:'sage',name:sageName,timer:el('sage-cooldown')},
  {button:el('army-sweep'),key:'R',kind:'ultimate',name:'横扫千军',timer:el('sweep-cooldown')},
  {button:dragonButton,key:'F',kind:'dragon',name:'七十二变·白龙',timer:el('dragon-cooldown')},
];
function showOpponent(){
  const state=groundFight.opponent;
  duelHud.hidden=!state;
  if(!state)return;
  const title=state.broken?'破势':state.enraged?'显圣真君':'杨戬';
  const warning=el('duel-warning');
  if(warning.textContent!==state.warning)warning.textContent=state.warning;
  if(el('duel-name').textContent!==title)el('duel-name').textContent=title;
  duelHud.classList.toggle('broken',state.broken);
  el('duel-life').style.transform='scaleX('+state.life+')';
  el('duel-guard').style.transform='scaleX('+state.guard+')';
}
bindSoundButton(el('sound-toggle'));
function wakeSound(){
  enableDuelSound();
}
window.addEventListener('pointerdown',wakeSound);
window.addEventListener('keydown',wakeSound);

function syncFightUI(force=false){
  if(mode!=='encounter')return;
  showOpponent();
  const state=groundFight.phase,active=state==='active';
  if(!active)document.body.classList.remove('clean-view');
  const dragonCooldown=groundFight.dragonCooldown;
  const sageCooldown=groundFight.sageCooldown,sweepCooldown=groundFight.sweepCooldown;
  const dragonActive=groundFight.dragonActive||groundFight.recallActive;
  const hud=active?groundFight.playerHud:null;
  const combo=actionControls.showComboHints&&hud?hud.combo
    .filter(([shortcut])=>!touchPointer.matches||(shortcut!=='heavy'&&shortcut!=='block'))
    .map(([shortcut,text])=>{
      if(!shortcut)return text;
      if(touchPointer.matches)return shortcut==='接'?`接 ${text}`:text;
      return `${actionControls.label(shortcut)??shortcut} ${text}`;
    }).join(' · '):'';
  const stance=active&&groundFight.opponent?Math.ceil(groundFight.opponent.guard*100):null;
  const key=[state,stance,groundFight.recallCooldown,actionControls.label('recall'),dragonCooldown,sageCooldown,sweepCooldown,dragonActive,hud?.health,hud?.rage,combo,hud?.canHeavy,
    hud?.enemyName,hud?.enemiesLeft,hud?.action,groundReady,groundFailed,Boolean(bossLoading),bossFailed].join('|');
  if(!force&&lastFightUI===key)return;
  lastFightUI=key;
  document.body.classList.toggle('skirmish',active);
  const qualitySlot=active?battleQualitySlot:generalQualitySlot;
  if(cloudOptions.parentElement!==qualitySlot)qualitySlot.append(cloudOptions);
  if(!active)battleSettings.open=false;
  if(hud){
    rageMeter.classList.toggle('full-rage',hud.rage===maxRage);
    rageMeter.setAttribute('aria-valuenow',hud.rage);
    rageAmount.textContent=`${hud.rage}/${maxRage}`;
    rageFill.style.transform=`scaleX(${hud.rage/maxRage})`;
    playerHealthCount.textContent=`${hud.health} / ${hud.maxHealth}`;
    playerHealth.setAttribute('aria-valuenow',hud.health);
    playerHealth.setAttribute('aria-valuemax',hud.maxHealth);
    playerHealthFill.style.transform=`scaleX(${hud.health/hud.maxHealth})`;
    battleOpponents.textContent=stance!==null?'架势 '+stance+'%':`${hud.enemyName} ${hud.enemiesLeft} / ${hud.enemyCount}`;
    playerCombatState.hidden=!hud.action;
    playerCombatState.textContent=hud.action;
    comboHint.hidden=!combo;
    comboHint.textContent=combo;
  }
  el('block').disabled=dragonActive;
  heavyButton.disabled=!hud?.canHeavy;
  strikeButton.hidden=true;
  const cooldowns={recall:groundFight.recallCooldown,sage:sageCooldown,ultimate:sweepCooldown,dragon:dragonCooldown,starfall:0};
  for(const {button,timer,key,name,kind} of skillButtons){
    const cooldown=cooldowns[kind],cost=skillRageCost(kind);
    const lacksRage=(hud?.rage??0)<cost;
    const price=cost===maxRage?'满怒':`怒${cost}`;
    button.disabled=dragonActive||cooldown>0||lacksRage;
    timer.textContent=cooldown?`${cooldown}s`:price;
    timer.classList.toggle('skill-rage-cost',cooldown===0);
    const requirement=cost===maxRage?'需要满怒，消耗全部怒气':`消耗 ${cost} 点怒气`;
    button.title=`${key} ${name} · ${requirement}`;
    button.setAttribute('aria-label',`${name}，${requirement}${cooldown?`，冷却 ${cooldown} 秒`:''}`);
  }
  const labels={waiting:'迎战天兵',lost:'再战天兵',cleared:bossFailed?'重试加载杨戬':'杨戬即将登场…',
    'boss-lost':'再战杨戬',won:'重开南天门'};
  muster.disabled=!groundReady&&!groundFailed||state==='cleared'&&!bossFailed;
  muster.textContent=groundReady?(labels[state]??'迎战天兵'):groundFailed?'重试载入天兵':'天兵载入中…';
  const titles={waiting:'南天门前',lost:'败下阵来',cleared:'天兵已清','boss-lost':'杨戬胜出',won:'杨戬败退'};
  el('title').textContent=titles[state]??'南天门前';
  const messages={waiting:'两队天兵将从四面合围。清场后，杨戬亲自迎战。',lost:'可以重新迎战天兵。',
    cleared:bossFailed?'杨戬资源载入失败，可以重试。':'杨戬即将现身。','boss-lost':'天兵已清，可以直接再战杨戬。',won:'已击退天兵与杨戬。'};
  if(messages[state])el('message').textContent=messages[state];
}
muster.onclick=()=>{
  if(mode!=='encounter')return;
  if(!groundReady){warmGroundFighter();return}
  if(groundFight.phase==='boss-lost'){
    yangjian.reset();groundFight.retryBoss();summonBoss();return;
  }
  if(groundFight.phase==='cleared'){summonBoss();return}
  yangjian.reset();
  if(groundFight.begin(hero.position))syncFightUI();
};
el('disengage').onclick=()=>{
  if(mode!=='encounter')return;
  groundFight.reset();yangjian.reset();clearControls();
  syncFightUI(true);signal('已退出交战');
};
const crosswind={value:0},capeClock={value:0};
const airstream={value:new T.Vector4()};
const bendCape=(mesh,turn)=>applyCapeBend(mesh,crosswind,capeClock,turn,undefined,null,airstream);
async function loadStaff(){
  const [object,texture,frieze]=await Promise.all([
    new OBJLoader().loadAsync('./assets/staff.obj'),
    new T.TextureLoader().loadAsync('./assets/staff-web.webp'),
    new T.TextureLoader().loadAsync('./assets/pillar-dragon-frieze.webp')
  ]);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const material=new T.MeshStandardMaterial({map:texture,roughness:.30,metalness:.91,envMap:reflection,envMapIntensity:1.06});
  // Fade the submerged shaft over several metres so mist crosses it gradually.
  material.transparent=true;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 stoneWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nstoneWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 stoneWorld;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',
      '#include <alphamap_fragment>\nfloat mistHeight=stoneWorld.y+.35*sin(stoneWorld.x*2.+stoneWorld.z); diffuseColor.a*=smoothstep(-28.,-12.,mistHeight);');
  };
  // Bronze highlights follow the relief and the direction of the gate light.
  const mist=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    mist(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.3);
      vec3 gateDir=normalize(mat3(viewMatrix)*vec3(.24,.38,-.89));
      float rim=edge*(.14+.86*max(0.,dot(normal,gateDir)));
      outgoingLight=outgoingLight*vec3(1.18,1.01,.80)+vec3(.81,.32,.055)*rim;
      #include <opaque_fragment>
    `);
  };
  frieze.colorSpace=T.SRGBColorSpace;frieze.wrapS=T.RepeatWrapping;frieze.anisotropy=8;
  const carved=material.clone();
  carved.onBeforeCompile=shader=>{
    material.onBeforeCompile(shader);shader.uniforms.dragonFrieze={value:frieze};
    shader.vertexShader='varying vec3 staffLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstaffLocal=position;');
    shader.fragmentShader='uniform sampler2D dragonFrieze;varying vec3 staffLocal;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float axial=(.495-staffLocal.x)/.094;
      float u=.5+atan(-staffLocal.y,staffLocal.z)/6.2831853;
      vec3 enamel=texture2D(dragonFrieze,vec2(u,1.-clamp(axial,0.,1.))).rgb;
      float band=smoothstep(.015,.060,axial)*(1.-smoothstep(.96,1.24,axial));
      float luma=dot(outgoingLight,vec3(.2126,.7152,.0722));
      outgoingLight=mix(outgoingLight,enamel*(.76+.70*min(luma,1.))+.28*outgoingLight,.93*band);
      #include <opaque_fragment>
    `);
  };
  object.handheldMaterial=material;
  object.traverse(part=>{if(part.isMesh){smoothStaffNormals(part.geometry);part.material=carved;part.renderOrder=3}});
  object.rotation.z=Math.PI/2;
  object.scale.setScalar(42);
  const bounds=new T.Box3().setFromObject(object);
  object.position.y=3-.39-bounds.max.y;
  staff.add(object);
  const lip=new T.MeshStandardMaterial({color:0xd09a42,metalness:.8,roughness:.32,envMap:reflection});
  const capRadius=(bounds.max.x-bounds.min.x)*.47;
  for(const ratio of [.73,.91]){
    const ring=new T.Mesh(new T.TorusGeometry(capRadius*ratio,.011,8,96),lip);
    ring.rotation.x=-Math.PI/2;ring.position.y=2.619;
    staff.add(ring);
  }
  return object;
}
async function loadWukong(loader){
  try{
    const buffer=await window.riderDownload;
    window.riderDownload=null;
    if(!buffer)throw Error('网页版模型不可用');
    return await loader.parseAsync(await unpackGlb(buffer),'./assets/');
  }catch(error){
    console.warn('回退至原始悟空模型',error);
    return loader.loadAsync('./assets/孙悟空.glb');
  }
}
async function loadRider() {
  try {
    const loader=new GLTFLoader();
    const [asset,staffSource,cape,handAsset]=await Promise.all([loadWukong(loader),loadStaff(),loader.loadAsync('./assets/crimson-cape.glb'),loader.loadAsync('./assets/idle-right-grip.glb')]);
    const model = asset.scene;
    yangjian.bindWalk(asset);
    yangjian.prepare();
    const gateAssets=gateRigAssets(asset,handAsset,cape,staffSource);
    model.traverse(node=>{if(node.isSkinnedMesh)finishCostume(node,plumeTime,reflection)});
    const bounds = new T.Box3().setFromObject(model, true);
    const height = bounds.max.y - bounds.min.y;
    // Pose both sides from the bind skeleton so both soles share a support plane.
    const bones={};
    model.traverse(node=>{if(node.isBone)bones[node.name.replace(/^mixamorig:?/,'')]=node});
    function aim(name,child,direction){
      const bone=bones[name],end=bones[child];
      model.updateMatrixWorld(true);
      const axis=end.getWorldPosition(new T.Vector3()).sub(bone.getWorldPosition(new T.Vector3())).normalize();
      const world=bone.getWorldQuaternion(new T.Quaternion());
      const turn=new T.Quaternion().setFromUnitVectors(axis,direction.normalize());
      bone.quaternion.copy(bone.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(turn).multiply(world));
    }
    for(const [side,sign] of [['Left',1],['Right',-1]]){
      const foot=bones[side+'Foot'];
      const sole=foot.getWorldQuaternion(new T.Quaternion());
      aim(side+'UpLeg',side+'Leg',new T.Vector3(sign*.15,-1,.13));
      aim(side+'Leg',side+'Foot',new T.Vector3(sign*.08,-1,-.14));
      foot.quaternion.copy(foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(sole));
      const hand=bones[side+'Hand'];
      const handRest=hand.getWorldQuaternion(new T.Quaternion());
      aim(side+'Arm',side+'ForeArm',new T.Vector3(sign*(side==='Right'?.56:.19),-1,side==='Right'?-.34:-.16));
      aim(side+'ForeArm',side+'Hand',new T.Vector3(sign*(side==='Right'?.26:.015),-1,side==='Left'?.35:-.44));
      // Distribute the turn along the forearm; keep the wrist aligned with the fingers.
      const arm=bones[side+'ForeArm'];
      arm.rotateY(sign*.52);
      const relaxed=handRest.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-sign*1.33));
      hand.quaternion.copy(arm.getWorldQuaternion(new T.Quaternion()).invert().multiply(relaxed));
    }
    // The source rig has no articulated finger joints. Curve the distal
    // finger vertices in bind space and rotate their shading frame with them.
    model.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const geo=mesh.geometry,{position,normal,tangent,skinIndex,skinWeight}=geo.attributes;
      const handIds=new Set(mesh.skeleton.bones.flatMap((bone,i)=>bone.name.includes('Hand')?[i]:[]));
      const n=new T.Vector3();
      for(let i=0;i<position.count;i++){
        let weight=0;
        for(let k=0;k<4;k++)if(handIds.has(skinIndex.getComponent(i,k)))weight+=skinWeight.getComponent(i,k);
        const depth=.789-position.getY(i);
        if(depth<=0||weight<.02)continue;
        if(position.getX(i)<0)continue;
        const curve=8.3*weight,angle=depth*curve;
        position.setY(i,.789-Math.sin(angle)/curve);
        position.setZ(i,position.getZ(i)+(1-Math.cos(angle))/curve);
        for(const attr of [normal,tangent]){
          n.fromBufferAttribute(attr,i);
          const c=Math.cos(angle),s=Math.sin(angle);
          attr.setXYZ(i,n.x,c*n.y+s*n.z,-s*n.y+c*n.z);
        }
      }
    });
    model.rotation.y = Math.PI;
    model.scale.setScalar(2.65 / height);
    bounds.setFromObject(model, true);
    const center = bounds.getCenter(new T.Vector3());
    model.position.set(-center.x, -0.39 - bounds.min.y, -center.z);
    rider.add(model);
    hero.position.y=3;hero.updateMatrixWorld(true);
    model.add(cape.scene);
    cape.scene.traverse(part=>{if(part.isMesh)capeCloth=part});
    bones.Spine2.attach(cape.scene);
    if(capeCloth)bendCape(capeCloth);

    // Place the shaft in the cupped right palm, then parent it to the wrist.
    const mesh=model.getObjectByProperty('isSkinnedMesh',true);
    const weapon=staffSource.clone();
    weapon.traverse(part=>{if(part.isMesh)part.material=staffSource.handheldMaterial});
    const axis=new T.Vector3(-.72,.91,.31).normalize();
    // Angle the short end away from the back so the windblown cape stays
    // behind the shaft. The wrist and its attached grip turn together.
    const openingAxis=new T.Vector3(-.92,.82,.55).normalize();
    const grip=attachIdleHand(mesh,bones.RightHand,handAsset.scene,axis,scene);
    weapon.position.copy(grip).addScaledVector(axis,.53);
    weapon.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),axis);
    weapon.scale.set(3.45,2.05,2.05);
    scene.add(weapon);bones.RightHand.attach(weapon);
    const wristBone=bones.RightHand;
    const wristBlend=new T.Quaternion();
    const wristAtRest=wristBone.parent.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(new T.Quaternion().setFromUnitVectors(axis,openingAxis))
      .multiply(wristBone.getWorldQuaternion(new T.Quaternion()));
    const flightGrip=weapon.position.clone();
    const openingGrip=wristBone.worldToLocal(grip.clone().addScaledVector(axis,-.37));
    const pivot=rider.worldToLocal(bones.Hips.getWorldPosition(new T.Vector3()));
    const skyPose=makeSkyPose(bones,hero,rider,weapon,grip,pivot);
    const otherFoot=new T.Vector3();
    const {RightArm:upper,RightForeArm:forearm,RightHand:wrist,Spine1:chest,Spine2:shoulders}=bones;
    // Relative to the right shoulder: wrist position, shaft direction, and blend weight.
    const swing=new T.LinearInterpolant([0,.12,.18,.25,.34,.42,.59],[
      .50,.17,.24, .94,.31,.25, 0,
      .50,.17,.24, .94,.31,.25, .91,
      .55,.03,-.35, .80,.10,-.59, 1,
      .29,.04,-.60, .05,.04,-1, 1,
      -.10,.10,-.57, -.81,.14,-.59, 1,
      -.20,.19,-.33, -.93,.31,.17, .81,
      -.20,.19,-.33, -.93,.31,.17, 0
    ],7);
    const shoulder=new T.Vector3(),elbow=new T.Vector3(),hand=new T.Vector3(),target=new T.Vector3();
    const reach=new T.Vector3(),pole=new T.Vector3(),direction=new T.Vector3(),originalAxis=new T.Vector3();
    const heroRotation=new T.Quaternion(),wristRotation=new T.Quaternion(),turn=new T.Quaternion();
    function poseSwing(time,influence){
      const [x,y,z,sx,sy,sz,weight]=swing.evaluate(time);
      const blend=T.MathUtils.smoothstep(weight,0,1)*influence;
      chest.rotateY(-.19*sx*blend);shoulders.rotateY(-.26*sx*blend);
      upper.getWorldPosition(shoulder);forearm.getWorldPosition(elbow);wrist.getWorldPosition(hand);
      const upperLength=shoulder.distanceTo(elbow),forearmLength=elbow.distanceTo(hand);
      hero.getWorldQuaternion(heroRotation);
      target.set(x,y,z).applyQuaternion(heroRotation).add(shoulder).lerp(hand,1-blend);
      reach.subVectors(target,shoulder);
      const distance=T.MathUtils.clamp(reach.length(),Math.abs(upperLength-forearmLength)+.001,upperLength+forearmLength-.003);
      reach.normalize();
      target.copy(shoulder).addScaledVector(reach,distance);
      pole.set(.8,-.45,.54).applyQuaternion(heroRotation);
      pole.addScaledVector(reach,-pole.dot(reach)).normalize();
      const axial=(upperLength**2-forearmLength**2+distance**2)/(2*distance);
      elbow.copy(shoulder).addScaledVector(reach,axial).addScaledVector(pole,Math.sqrt(Math.max(0,upperLength**2-axial**2)));
      weapon.getWorldQuaternion(turn);
      originalAxis.set(1,0,0).applyQuaternion(turn);
      direction.set(sx,sy,sz).applyQuaternion(heroRotation).normalize();
      wrist.getWorldQuaternion(wristRotation);
      turn.setFromUnitVectors(originalAxis,direction).multiply(wristRotation);
      wristRotation.slerp(turn,blend);
      aim('RightArm','RightForeArm',direction.subVectors(elbow,shoulder));
      aim('RightForeArm','RightHand',direction.subVectors(target,elbow));
      forearm.getWorldQuaternion(turn);
      wrist.quaternion.copy(turn.invert().multiply(wristRotation));
    }
    updateWalkPose=makeWalkPose(bones,hero,aim);
    updateFlightPose = (intro,departure,landing,time,swingTime) => {
      if (intro) {
        wristBone.quaternion.copy(wristAtRest);
        weapon.position.copy(openingGrip);
        return;
      }
      const scale=T.MathUtils.lerp(openingScale,1,departure);
      rider.scale.setScalar(scale);
      skyPose(launch,dive,touchdown,scale,vx,vy);
      const release=smootherstep(launch,.44,1.43);
      if(launch<.32)wristBone.quaternion.slerpQuaternions(wristAtRest,wristBlend.copy(wristBone.quaternion),smootherstep(launch,0,.32));
      weapon.position.lerpVectors(openingGrip,flightGrip,release);
      // Complete the last playable swing before the off-hand catches the shaft.
      const swingInfluence=departure*(1-smootherstep(dive,.25,.43));
      if(swingTime!==null&&swingInfluence>0)poseSwing(swingTime,swingInfluence);
      chest.getWorldPosition(bodyCenter);
      weapon.localToWorld(staffTip.set(.5,0,0));
      weapon.localToWorld(staffHeel.set(-.5,0,0));
      bones.RightFoot.getWorldPosition(feetWorld);
      bones.LeftFoot.getWorldPosition(otherFoot);
      feetWorld.lerp(otherFoot,.5);
    };
    const standingPose=new Map(Object.values(bones).filter(b=>b.isBone).map(b=>[b.name,b.quaternion.clone()]));
    prepareGroundFighter=()=>createGateFighter(renderer,stormReflection,gateAssets,hero,model,standingPose);
    // Enlarge the opening pose around the soles resting on the staff cap.
    rider.scale.setScalar(openingScale);
    rider.position.y=riderFootY*(openingScale-1);
    opening.bind(model);
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}
const riderLoading=loadRider();
let flightPreparation;
function prepareFlight(){
  if(flightPreparation)return;
  const button=el('start'),message=el('message');
  button.disabled=true;
  button.textContent='准备飞行…';
  message.textContent='正在载入悟空。';
  opening.prepareLaunchPoint();
  flightPreparation=riderLoading.then(riderReady=>{
    if(!riderReady){
      message.textContent='悟空载入失败，请刷新页面重试。';
      button.textContent='载入失败';
      return;
    }
    const ranks=descent.load();
    warmGroundFighter();
    // Start the first GPU draws before launch. Slow network requests for
    // optional combat assets must never block takeoff indefinitely.
    Promise.all([ranks,groundLoading]).then(()=>{
      if(mode==='intro')atmosphere.warmEffects(scene,camera,groundFight.sweepEffect);
    }).catch(error=>console.warn('飞行预热失败',error));
    button.disabled=false;
    message.textContent='';
    button.textContent='跃入云海';
  }).finally(()=>{flightPreparation=null});
}
prepareFlight();
const ringCount=2;
const comet=createComet(atmosphere),gates=[];
for(let i=0;i<ringCount;i++){
  const ring=group(scene);
  const hoop=createSunGate(atmosphere);
  const storm=group(ring);
  storm.position.set(5,-.5,0);
  const lobes=[[-1.13,-.08,1.35,.84],[1.04,.05,1.48,.97],[.08,.52,1.64,1.13]];
  for(const [j,[px,py,w,h]] of lobes.entries()){
    const puff=mistLobe(atmosphere.densityMap,.36+j*.43+i*.28);
    puff.position.set(px,py,j*.07);puff.scale.set(w,h,1);storm.add(puff);
  }
  ring.userData.hoop=hoop;
  ring.userData.storm=storm;
  gates.push(ring);
}
const chasePosition=new T.Vector3(),chaseLook=new T.Vector3(),chaseCamera=new T.PerspectiveCamera();
const cameraRight=new T.Vector3();
const dragonLook=new T.Vector3(),dragonCamera=new T.Vector3();
const keys=new Set();let mode='intro',dist=0,x=0,y=3,vx=0,vy=0,score=0,crushed=0,lives=3,age=0,windTime=0,msgTime=0,drag=null,launch=0,previous=performance.now();

let dive=0,touchdown=0,descentStart=-1,afterLanding=0;
const dropSeconds=2.75,arrivalHold=2.24;
function routeHeight(distance){
  const glide=1.65*smootherstep(distance,42,65)*(1-smootherstep(distance,68,encounterDistance));
  // Tangentially join the climb to the cloud ramp. The first ring and
  // incoming rocks use this same route, so levelling off never costs height.
  const ramp=ascent(distance),climb=climbHeight+.042*distance;
  const blend=Math.max(0,2-Math.abs(ramp-climb));
  return Math.max(ramp,climb)+blend*blend/8+glide;
}
function placeGate(p,id){
  const along=(id+1)*32;
  p.userData.id=id;
  p.position.set(Math.sin(id*1.58)*7,3+routeHeight(along)+Math.sin(id*1.13)*3,dist-along);
  p.visible=id<ringCount;
  p.userData.hoop.visible=false;
}
function reset(){
  dist=score=crushed=vx=vy=x=launch=dive=touchdown=afterLanding=0;
  descentStart=-1;descent.reset();
  y=lives=3;walk.reset();groundFight.reset();yangjian.reset();document.body.classList.remove('skirmish','yangjian-entrance');
  bossFailed=false;
  atmosphere.emit(0,null);airCombat.reset();gates.forEach(placeGate);el('feedback').textContent='';msgTime=0;
}
function hud(){
  const label=mode==='encounter'?'南天门前　/　四大天王':
    '金环 '+score+' / '+ringCount+'　碎石 '+crushed+'　'+Math.floor(dist)+' / '+encounterDistance+' 丈　'+'♥'.repeat(lives);
  const node=el('hud');
  if(node.textContent!==label)node.textContent=label;
}
function play(){
  frozenFrame=false;
  previous=performance.now();
  if(mode==='intro'){
    warmGroundFighter();descent.load();opening.leave();
  }
  if(mode!=='paused'){
    if(mode!=='intro')camera.position.set(0,5.2,22.8);
    reset();
  }
  document.body.classList.remove('encounter');
  enableDuelSound();flightWind(true);sound('sweep');
  mode='play';document.body.classList.add('flying');el('panel').hidden=true;el('pause').hidden=strikeButton.hidden=false;hud()
}
function stop(next){
  flightWind(false);
  if(next==='over')sound('lost');
  mode=next;clearControls();
  document.body.classList.toggle('encounter',next==='encounter');
  el('panel').hidden=false;el('pause').hidden=strikeButton.hidden=true;
  el('title').textContent={paused:'云间小憩',encounter:'南天门前',over:'跌落云端'}[next];
  el('message').textContent='飞行 '+Math.floor(dist)+' 丈　·　穿过 '+score+' 道金环　·　击碎 '+crushed+' 块飞石';
  showcaseButton.style.display=exchangeButton.style.display='';
  el('start').textContent=next==='paused'?'继续飞行　→':'再飞一次　→';
  if(next==='encounter'){airCombat.reset();syncFightUI(true)}
}
function finishBossEntrance(){
  yangjian.finish(camera);
  document.body.classList.remove('yangjian-entrance');
  stop('encounter');
  if(groundFight.beginBoss(yangjian.combat))yangjian.engage();
  syncFightUI(true);
}
function summonBoss(){
  if(mode!=='encounter'||groundFight.phase!=='cleared'||bossLoading)return;
  bossFailed=false;
  const stage=()=>{
    if(mode!=='encounter'||groundFight.phase!=='cleared')return;
    if(!yangjian.ready){
      bossFailed=true;syncFightUI(true);return;
    }
    if(!yangjian.start(camera,opening.launchPoint,hero.position)){
      yangjian.land(hero.position);finishBossEntrance();return;
    }
    mode='yangjian';
    clearControls();
    el('pause').hidden=strikeButton.hidden=true;
    el('panel').hidden=true;
    el('feedback').textContent='';
    document.body.classList.remove('skirmish');
    document.body.classList.add('yangjian-entrance');
    yangjian.update(0,camera);
  };
  if(yangjian.ready&&opening.launchPoint){stage();return}
  bossLoading=Promise.all([yangjian.prepare(),opening.prepareLaunchPoint()]).then(stage).finally(()=>{
    bossLoading=null;syncFightUI(true);
  });
  syncFightUI(true);
}
function reachGate(){
  stop('encounter');
  const ready=new CustomEvent('wukong:encounter-ready',{
    cancelable:true,detail:{scene,camera,hero,opponents:opening.opponents}
  });
  if(!window.dispatchEvent(ready)){
    mode='battle';
    el('panel').hidden=true;
  }
}
el('start').onclick=play;el('pause').onclick=()=>stop('paused');onblur=()=>{clearControls();if(mode==='play')stop('paused')};
el('skip-yangjian').onclick=()=>{if(mode==='yangjian')finishBossEntrance()};
let showcaseTime=null;
const showcaseButton=el('showcase');
const exchangeButton=el('close-duel');
let closeExchange=false;
showcaseButton.onclick=()=>playShowcase(false);
exchangeButton.onclick=()=>playShowcase(true);
async function playShowcase(close){
  closeExchange=close;
  exchangeButton.disabled=true;
  enableDuelSound();
  showcaseButton.disabled=true;
  showcaseButton.textContent='正在载入决战…';
  const start=el('start');
  start.disabled=true;
  try{
    await flightPreparation;
    start.disabled=true;
    await Promise.all([groundLoading,descent.load(),yangjian.prepare(),opening.prepareLaunchPoint()]);
    if(!groundReady||!yangjian.ready)throw Error('角色载入失败');
    if(mode==='intro')play();
    else if(mode==='encounter'){reset();weather.reset()}
    else return;
    dist=encounterDistance;launch=launchDuration;dive=touchdown=1;
    y=16.76-routeHeight(dist)+.34;
    for(const gate of gates)gate.visible=false;
    stop('encounter');
    stepFrame(1/60,false);
    yangjian.land(hero.position);
    yangjian.combat.actor.position.z=hero.position.z-(close?2.65:5.75);
    yangjian.combat.actor.position.x=hero.position.x;
    groundFight.beginBoss(yangjian.combat,true);
    yangjian.engage();
    document.body.classList.add('clean-view');
    syncFightUI(true);
    showcaseTime=0;
    previous=performance.now();
  }catch(error){
    console.error(error);
    el('message').textContent='演出载入失败，请重试。';
  }finally{
    showcaseButton.textContent='观看南天门决战';
    start.disabled=showcaseButton.disabled=exchangeButton.disabled=false;
  }
}
function updateShowcase(dt){
  const before=showcaseTime;
  showcaseTime+=dt;
  const crosses=t=>before<t&&showcaseTime>=t;
  if(closeExchange){
    if(crosses(.24))groundFight.startCloseExchange(hero,walk);
    if(crosses(1.10))groundFight.attack(hero,walk,'heavy');
    if(crosses(3.28))groundFight.attack(hero,walk,'light');
    if(crosses(4.71+soloDuration))groundFight.attack(hero,walk,'ultimate');
    if(showcaseTime>=6.53+soloDuration)finishShowcase();
    return;
  }
  if(crosses(.46))groundFight.startShowcaseSpell();
  if(crosses(2.82))groundFight.evade(hero,walk,0,1,true);
  if(crosses(5.62))groundFight.attack(hero,walk,'ultimate');
  if(showcaseTime>=7.62)finishShowcase();
}
function finishShowcase(){
  showcaseTime=null;
  groundFight.reset();yangjian.reset();clearControls();
  syncFightUI(true);
  el('title').textContent='南天门决战';
  showcaseButton.style.display=exchangeButton.style.display='inline-block';
}

function attack(kind='light'){
  if(showcaseTime!==null)return;
  if(mode==='play'&&kind==='light'&&dive<.245)airCombat.attack()&&sound('swing');
  if(mode==='encounter'){
    if(groundFight.phase==='waiting')muster.click();
    groundFight.attack(hero,walk,kind);
  }
}
const sprintHoldSeconds=1;
const input={right:0,forward:0,sprint:false,held:0};
const landscapeNotice=el('landscape-notice'),touchStick=el('touch-stick');
function resetTouchStick(){
  touchStick.style.removeProperty('--stick-x');
  touchStick.style.removeProperty('--stick-y');
}
function clearControls(){
  keys.clear();drag=null;
  input.held=0;input.sprint=false;
  resetTouchStick();
}
document.addEventListener('fullscreenchange',clearControls);
document.addEventListener('webkitfullscreenchange',clearControls);
new MutationObserver(()=>{if(landscapeNotice.open)clearControls()})
  .observe(landscapeNotice,{attributes:true,attributeFilter:['open']});
function readGroundInput(elapsed=0){
  if(showcaseTime!==null){input.right=input.forward=0;input.sprint=false;return}
  const right=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));
  const forward=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));
  input.right=right+(drag?.wx||0);
  input.forward=forward+(drag?.wf||0);
  const magnitude=Math.hypot(input.right,input.forward);
  const moving=magnitude>.1&&mode==='encounter'&&groundFight.phase==='active';
  input.held=moving?Math.min(sprintHoldSeconds,input.held+elapsed):0;
  input.sprint=keys.has('shift')||Math.hypot(drag?.wx||0,drag?.wf||0)>1.42||input.held>=sprintHoldSeconds-1e-8;
  if(moving&&input.sprint&&magnitude<1){
    input.right/=magnitude;input.forward/=magnitude;
  }
}
function dodge(){
  if(showcaseTime!==null)return;
  readGroundInput();
  groundFight.evade(hero,walk,input.right,input.forward,input.sprint);
}
function bindSkillButton(id,useSkill){
  const button=el(id);
  // Respond on press so a second touch works while the first steers the hero.
  button.onpointerdown=e=>{
    if(e.button!==0||button.disabled)return;
    e.preventDefault();
    useSkill();
  };
  // Keyboard and assistive clicks have no preceding pointer press.
  button.onclick=e=>{if(e.detail===0&&!button.disabled)useSkill()};
  button.oncontextmenu=e=>e.preventDefault();
}
bindSkillButton('block',()=>attack('block'));
bindSkillButton('evade',dodge);
bindSkillButton('army-sweep',()=>attack('ultimate'));
bindSkillButton('great-sage',()=>attack('sage'));
bindSkillButton('return-staff',()=>attack('recall'));
bindSkillButton('starfall',()=>attack('starfall'));
bindSkillButton('heavy-strike',()=>attack('heavy'));
bindSkillButton('dragon-form',()=>attack('dragon'));
bindSkillButton('touch-strike',()=>attack());
strikeButton.onclick=()=>attack();
settingsToggle.addEventListener('click',()=>{if(!battleSettings.open)clearControls()});
document.addEventListener('pointerdown',event=>{
  if(battleSettings.open&&!battleSettings.contains(event.target))battleSettings.open=false;
});
canvas.addEventListener('contextmenu',e=>{if(mode==='encounter'&&groundFight.phase==='active')e.preventDefault()});
onkeydown=e=>{
  if(showcaseTime!==null){
    if(e.key==='Escape')finishShowcase();
    return;
  }
  if(battleSettings.open){
    if(actionControls.capture(e))return;
    if(e.key==='Escape'){
      e.preventDefault();battleSettings.open=false;settingsToggle.focus();
    }
    return;
  }
  const k=e.key.toLowerCase();
  if(e.target===cloudSelect||(e.target===settingsToggle&&(k===' '||k==='enter')))return;
  if(mode==='yangjian'){
    if(k==='escape')finishBossEntrance();
    return;
  }
  if(mode==='encounter'&&groundFight.phase==='active'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing){
    const action=actionControls.actionFor(k);
    if(action){
      if(k===' '&&e.target instanceof HTMLButtonElement&&e.target.closest('#skill-buttons,#touch-actions'))return;
      e.preventDefault();
      if(!e.repeat){
        if(action==='evade')dodge();
        else attack(action);
      }
      return;
    }
  }
  if(k==='h'&&mode==='encounter'&&groundFight.phase==='active'){
    if(!e.repeat)groundFight.cleanView=document.body.classList.toggle('clean-view');
    return;
  }
  if(k==='r'&&mode==='encounter'){if(!e.repeat)attack('ultimate');return;}
  if(k==='g'&&mode==='encounter'){if(!e.repeat)attack('sage');return;}
  if(k==='q'&&mode==='encounter'){if(!e.repeat)attack('starfall');return;}
  if(k==='f'&&mode==='encounter'){if(!e.repeat)attack('dragon');return;}
  if(k==='j'){
    if(!e.repeat)attack();
    return;
  }
  if(k.startsWith('arrow'))e.preventDefault();
  keys.add(k);
  if(!e.repeat&&k==='escape'){if(mode==='play')stop('paused');else if(mode==='paused')play();}
};
onkeyup=e=>{
  keys.delete(e.key.toLowerCase());
  if(mode==='encounter')readGroundInput();
};
canvas.onpointerdown=e=>{
  if(battleSettings.open){battleSettings.open=false;return}
  if((mode!=='play'&&mode!=='encounter')||drag||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,a:e.clientX,b:e.clientY,x,y,tx:x,ty:y,moved:false};
};
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.a,dy=e.clientY-drag.b;
  drag.moved ||= Math.hypot(dx,dy)>6;
  if(mode==='encounter'){
    const moving=Math.hypot(dx,dy)>6;
    drag.wx=moving?dx/52:0;drag.wf=moving?-dy/52:0;
    if(e.pointerType==='touch'){
      const scale=moving?Math.min(1,23/Math.hypot(dx,dy)):0;
      touchStick.style.setProperty('--stick-x',dx*scale+'px');
      touchStick.style.setProperty('--stick-y',dy*scale+'px');
    }
    readGroundInput();
    return;
  }
  if(drag.moved){drag.tx=drag.x+dx*28/innerWidth;drag.ty=drag.y-dy*18/innerHeight;}
};
canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  const tap=!drag.moved&&Math.hypot(e.clientX-drag.a,e.clientY-drag.b)<=6;
  const combatTap=mode==='encounter'&&groundFight.phase==='active'&&e.pointerType==='touch';
  if(tap&&(e.pointerType==='mouse'||combatTap))attack();
  endDrag(e);
};
function endDrag(e){
  if(drag?.id!==e.pointerId)return;
  drag=null;
  resetTouchStick();
  if(mode==='encounter')readGroundInput();
}
canvas.onpointercancel=canvas.onlostpointercapture=endDrag;
function signal(msg){msgTime=1;el('feedback').textContent=msg}
function update(dt){
  const right=Number(keys.has('arrowright')||keys.has('d'))-Number(keys.has('arrowleft')||keys.has('a'));
  const up=Number(keys.has('arrowup')||keys.has('w'))-Number(keys.has('arrowdown')||keys.has('s'));
  const settle=smootherstep(dist,54,encounterDistance-1);
  const steerX=drag?.moved?clamp((drag.tx-x)*6,-16,16):right*12;
  const steerY=drag?.moved?clamp((drag.ty-y)*6,-12,12):up*9;
  vx=T.MathUtils.damp(vx,T.MathUtils.lerp(steerX,-3.6*x,settle),8,dt);
  vy=T.MathUtils.damp(vy,T.MathUtils.lerp(steerY,3.6*(3-y),settle),8,dt);
  x=clamp(x+vx*dt,-13,13);y=clamp(y+vy*dt,-3,10);
  launch+=dt;
  const remaining=clamp((encounterDistance-dist)/brakingDistance,0,1);
  // The braking curve joins cruise smoothly and reaches zero speed at the gate.
  const braking=Math.sqrt(remaining)*(1.5-.5*remaining);
  const speed=cruiseSpeed*smootherstep(launch,.39,launchDuration)*braking;
  if(descentStart<0){
    dist+=speed*dt;
    if(dist>=65)descentStart=launch-(dist-65)/speed;
  }
  if(descentStart>=0){
    const elapsed=launch-descentStart;
    dive=Math.min(1,elapsed/dropSeconds);
    dist=encounterDistance-(encounterDistance-65)*(1-dive)**1.42;
    afterLanding=Math.max(0,elapsed-dropSeconds);
    if(!touchdown&&afterLanding>1.08){flightWind(false);sound('hit')}
    touchdown=clamp((afterLanding-1.08)/.86,0,1);
  }
  strikeButton.hidden=dive>=.245;
  for(const p of gates){
    const old=p.position.z;
    p.position.z=dist-(p.userData.id+1)*32;
    if(p.visible&&old<0&&p.position.z>=0){
      const altitude=y+routeHeight(dist);
      if(Math.hypot(x-p.position.x,altitude-p.position.y)<2.5){score++;sound('ring');signal('穿环 +1')}
      else if(Math.hypot(x-p.position.x-5,altitude-p.position.y+.5)<2.35){lives--;sound('thunder');signal('撞上雷云');if(!lives)stop('over')}
    }
    const presence=smootherstep(p.position.z,-29,-21)*(1-smootherstep(p.position.z,.5,4));
    // Keep the ring's crossing tests live outside its visible interval.
    p.userData.storm.visible=p.userData.hoop.visible=presence>0;
    p.userData.hoop.position.copy(p.position);
    const ring=p.userData.hoop.material.uniforms;
    ring.clock.value=launch;
    ring.visibility.value=presence*(p.userData.id===0?smootherstep(dist,14,21):1);
    ring.passage.value=smootherstep(p.position.z,-5,1);
    for(const puff of p.userData.storm.children){
      const u=puff.material.uniforms;
      u.clock.value=launch;u.opacity.value=presence;
      u.heat.value=.20*Math.pow(Math.max(0,Math.sin(launch*3.4+p.userData.id)),12);
    }
    if(p.position.z>=10)p.visible=false;
  }
}
function resize(){
  frozenFrame=false;
  const pixelRatio=Math.min(devicePixelRatio,2,Math.max(1,Math.sqrt(4400000/(innerWidth*innerHeight))));
  if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  const staffWidth=1+.60*T.MathUtils.smoothstep(camera.aspect,.60,1.65);
  staff.scale.set(staffWidth,1.82,staffWidth);staff.position.y=2.61*(1-staff.scale.y);
  opening.resize();
}
onresize=resize;resize();reset();
document.addEventListener('visibilitychange',()=>{previous=performance.now()});
function frame(now){
  const elapsed=Math.max(0,(now-previous)/1000);
  previous=now;
  // A missed refresh used to drop everything beyond 50 ms, slowing the
  // flight, hits and input response. Bound accumulated work after a stall,
  // keep the old maximum physics step and submit just one GPU frame.
  const frozen=mode==='paused'||mode==='over';
  if(!document.hidden&&!landscapeNotice.open&&!(frozen&&frozenFrame)){
    frozenFrame=frozen;
    // Time the hold once per real frame, even when physics needs substeps.
    if(mode==='encounter')readGroundInput(elapsed);
    const duration=Math.min(elapsed,(mode==='intro'||frozen) ? .05 : .10);
    const count=showcaseTime!==null&&closeExchange?Math.max(1,Math.ceil(duration*60)):duration>.05?2:1;
    for(let i=0;i<count;i++)stepFrame(duration/count,i===count-1);
  }
  requestAnimationFrame(frame);
}
function stepFrame(dt,draw){
  if(showcaseTime!==null){
    if(closeExchange){
      const t=showcaseTime;
      if((t>.48&&t<.92)||(t>1.5&&t<1.84)||(t>5.18+soloDuration&&t<5.51+soloDuration))dt*=.52;
    }else if(showcaseTime>6.12&&showcaseTime<6.53)dt*=.48;
    updateShowcase(dt);
  }
if(mode==='yangjian'||mode==='battle'){
  weather.reset();
  windTime+=dt;
  if(mode==='yangjian'&&yangjian.update(dt,camera))finishBossEntrance();
  if(draw){
    opening.update(windTime,dist,false,false);
    descent.backdrop(windTime,dist,mode==='yangjian'||!!groundFight.bossEffect);
    atmosphere.render(scene,camera,dist,windTime);
  }
  return;
}
if(mode==='intro'||mode==='play')age+=dt;if(mode==='play'){update(dt);if(mode==='play')airCombat.advance(dt);if(msgTime>0&&(msgTime-=dt)<=0)el('feedback').textContent=''}
const intro=mode==='intro';
const walking=mode==='encounter';
if(walking){
  const planting=groundFight.attacking;
  const dueling=groundFight.phase==='active';
  const chase=groundFight.recallPursuit(hero,input);
  walk.running=groundFight.recallActive?Boolean(chase):dueling&&input.sprint&&Math.hypot(input.right,input.forward)>.1;
  walk.accel=clamp(walk.accel+(walk.running?dt:-dt)/.17,0,1);
  const blend=T.MathUtils.smoothstep(walk.accel,0,1);
  const speed=T.MathUtils.lerp(gateWalkSpeed,gateRunSpeed,blend);
  const stride=T.MathUtils.lerp(gateWalkStride,gateRunStride,blend);
  walk.move(chase?chase.x:planting?0:input.right,chase?-chase.z:planting?0:input.forward,
    dt,dueling?speed:undefined,dueling?stride:undefined,groundFight.arena);
}
const approach=confrontation(dist);
const departure=smootherstep(launch,0,launchDuration);
const landing=walking?1:smootherstep(dive,.12,.9);
// Rise from the stationary pillar into the flight path before accelerating forward.
const climbRemaining=climbHeight*(1-smootherstep(launch,.33,1.69));
const diveLift=10.4*(1-(1-smootherstep(dive,0,.57))**2)*(1-clamp((dive-.57)/.43,0,1)**2);
const altitude=y+routeHeight(dist)-climbRemaining+diveLift-.34*approach;
sunLight.intensity=T.MathUtils.lerp(1.55,1.02,approach);
sunLight.color.setRGB(1-.36*approach,.76+.035*approach,.53+.47*approach);
faceLight.intensity=T.MathUtils.lerp(1.22,1.56,approach);
const silhouette=walking?0:departure*(1-smootherstep(touchdown,.15,.93));
skylight.intensity=T.MathUtils.lerp(1.14,.89,approach)*(1-.49*silhouette);
faceLight.intensity*=1-.28*silhouette;
const lift=Math.sin(age*1.45)*.024*departure*(1-landing);
hero.position.set(x+(walking?walk.x:0),altitude+lift,walking?walk.z:0);
hero.rotation.set(-vy*.015,walking?walk.yaw:.04*(1-departure)-vx*.025,-vx*.023);
rider.visible=!(walking&&groundFight.phase==='active');
if(rider.visible)updateFlightPose?.(intro,departure,landing,age,walking?null:airCombat.swingTime);
if(walking){
  if(rider.visible)updateWalkPose?.(walk);
  const wasFighting=groundFight.phase==='active';
  if(wasFighting){
    faceLight.target.position.copy(hero.position);
    faceLight.position.copy(hero.position).add(keyDirection);
    faceLight.shadow.needsUpdate=true;
  }
  groundFight.tick(dt,hero,walk,staffTip,staffHeel,camera,input);
  const opacity=String(+groundFight.hurtFlash.toFixed(3));
  if(hurtVignette.style.opacity!==opacity)hurtVignette.style.opacity=opacity;
  if(wasFighting&&groundFight.phase!=='active'){
    input.held=0;walk.accel=0;
    document.body.classList.remove('clean-view');
    groundFight.cleanView=false;
    if(groundFight.phase==='cleared')summonBoss();
  }
  yangjian.update(dt,camera,groundFight.bossLift);
  syncFightUI();
  if(msgTime>0&&(msgTime-=dt)<=0)el('feedback').textContent='';
}
if(mode==='play'){
  const {crushed:broken,hits,warning}=airCombat.step(dt,dist,bodyCenter,staffTip,staffHeel);
  descent.update(dt,camera,hero,staffTip,staffHeel,dist,launch,dive,afterLanding,airCombat.swingTime,broken,airCombat.contact);
  crushed+=broken;
  if(broken)sound('rock');
  if(hits)sound('hit');
  if(hits){lives=Math.max(0,lives-hits);signal('被飞石击中');if(!lives)stop('over');}
  else if(broken)signal(broken===1?'击碎飞石！':'击碎飞石 ×'+broken);
  else if(warning)signal('飞石靠近 · 准备挥棍');
}
if(walking||mode==='play'||intro){
  const life=groundFight.opponent?.life;
  if(groundFight.phase!=='boss-lost')weather.update(dt,groundFight.phase==='won'?0:life??null);
  else weather.air.y=0;
}
const sky=weather.sky,air=weather.air;
sunLight.intensity*=1+.33*sky.x-.38*sky.y-.34*sky.z+.56*air.x;
sunLight.color.r+=.36*sky.x;
sunLight.color.b-=.44*sky.x;
skylight.intensity*=1-.15*sky.y-.30*sky.z-.14*sky.w+.74*air.y;
faceLight.intensity*=1-.15*sky.y-.12*sky.z+1.18*air.y;
faceLight.color.setHex(0xf6d3a3);
faceLight.color.r*=1-.47*sky.z+.42*air.x;
faceLight.color.b+=.59*sky.z-.54*air.x;
if(!intro)hud();
if(intro||mode==='play'||mode==='encounter')windTime+=dt;
if(capeCloth){
  crosswind.value=T.MathUtils.damp(crosswind.value,Math.max(approach,.25*departure),2.8,(mode==='paused'||mode==='over')?0:dt);capeClock.value=windTime;
  const airflow=departure*(1-landing);
  // The cape lags behind takeoff, then whips up as the descent deepens.
  airstream.value.set(smootherstep(launch,.39,1.07)*(1-smootherstep(touchdown,.08,.94)),
    smootherstep(dive,.06,.53)*(1-smootherstep(touchdown,.05,.79)),
    clamp(vx/12,-1,1),rider.rotation.x);
  const strength=(.39+.12*airflow)*(1-.84*landing);
  const gust=.67*Math.sin(windTime*.96)+.23*Math.sin(windTime*1.86+.8)+.10*Math.sin(windTime*.38);
  const trailing=.72*Math.sin(windTime*.86-.69)+.28*Math.sin(windTime*1.63-1.56);
  capeCloth.morphTargetInfluences[0]=.12+strength*gust;
  capeCloth.morphTargetInfluences[1]=.07+strength*trailing;
}
if(intro||mode==='play'||mode==='encounter')plumeTime.value=windTime;
if(mode==='play')atmosphere.emit(dist,feetWorld);
staff.visible=intro||dist<28;staff.position.z=dist;
staff.position.y=2.61*(1-staff.scale.y)-14*smootherstep(dist,3,12);
for(const gate of gates) if(intro) gate.visible=false;
if(!intro&&!walking){
  flightShot(camera,chaseLook,hero,launch,dist,dive,afterLanding,vx);
}else if(walking){
  const blend=1-Math.exp(-3.7*dt);
  const offsetZ=9.9;
  chasePosition.set(x*.72,altitude+T.MathUtils.lerp(2.6,.83,approach),offsetZ);
  const dueling=walking&&groundFight.phase==='active';
  const dragonFraming=dueling?groundFight.dragonFraming:0;
  const boss=dueling&&groundFight.bossPosition;
  const wave=groundFight.sweepEffect.wave;
  const overhead=dueling&&!boss?groundFight.overhead:0;
  const turn=dueling?groundFight.sweepTurn:0;
  const counterShot=dueling&&!boss&&!dragonFraming&&(wave.w<.185||(turn>.24&&wave.w>=1));
  const cut=counterShot||overhead===1;
  if(walking){chasePosition.x+=walk.x*.85;chasePosition.z+=walk.z;}
  if(dueling){
    const sweep=Math.max(groundFight.burst,groundFight.sweepEffect.framing);
    const close=groundFight.attackCloseup;
    const formation=groundFight.formationFraming;
    // Rise over the back rank as the slam lands, keeping its path in view.
    const landing=groundFight.heavyStrike?close*groundFight.crowd:0;
    chasePosition.x+=2.46*close+2.04*groundFight.strikeFraming+1.98*landing;
    chasePosition.y+=1.54*landing;
    chasePosition.z-=1.69*landing;
    const revealFormation=formation*(1-.67*Math.max(close,groundFight.strikeFraming));
    chasePosition.y+=2.7*revealFormation+groundFight.crowd*(1.52-.69*close);
    chasePosition.z+=5.1*revealFormation;
    chasePosition.y+=1.54+.21*sweep-1.1*groundFight.strikeFraming-1.34*close-.48*groundFight.liftFraming;
    chasePosition.z+=-2.25+.84*sweep-1.95*groundFight.strikeFraming-4.57*close+.29*groundFight.liftFraming;
    if(counterShot){
      const progress=wave.w<.185?1+wave.w*2.8:turn;
      const radius=5.15+progress*2.18+(wave.w<.185?wave.w*15:0);
      const azimuth=.54-.51*progress;
      const pivot=wave.w<.185?wave:groundFight.spinCentre;
      chasePosition.set(pivot.x+Math.sin(azimuth)*radius,pivot.y+1.15+.28*progress+(wave.w<.185?wave.w*4.3:0),
        pivot.z-Math.cos(azimuth)*radius);
    }else if(overhead>0){
      const widen=T.MathUtils.smoothstep(wave.w,.185,.56);
      chasePosition.x=T.MathUtils.lerp(chasePosition.x,wave.x+2.7+2*widen,overhead);
      chasePosition.y=T.MathUtils.lerp(chasePosition.y,wave.y+10+4.6*widen,overhead);
      chasePosition.z=T.MathUtils.lerp(chasePosition.z,wave.z+8+3.5*widen,overhead);
    }
  }
  // Keep world-space controls stable through crossovers. Fit both heads
  // and the ground contact instead of pivoting through the player's back.
  const eclipseTime=groundFight.eclipseTime;
  const eclipseView=T.MathUtils.smoothstep(eclipseTime,0,.94)*(1-T.MathUtils.smoothstep(eclipseTime,4.56,5.51));
  const eclipseDive=eclipseView*T.MathUtils.smoothstep(eclipseTime,2.22,3.27);
  const axeRise=groundFight.axeRiseFraming,axeImpact=groundFight.axeImpactFraming;
  if(boss){
    const h=hero.position,lift=groundFight.bossLift;
    const across=Math.abs(boss.x-h.x),depth=Math.abs(boss.z-h.z);
    const back=Math.max(0,across/(Math.max(.45,camera.aspect)*.65)-5,depth*.54-2.3);
    const close=groundFight.attackCloseup;
    const side=3.15-.85*close+6.25*groundFight.axeFraming+6.15*axeRise;
    const zOffset=depth*.5+6.15+back+lift*.75-.78*close-1.25*groundFight.axeFraming-2.55*axeRise;
    const overlap=Math.abs((boss.x-h.x)*zOffset-(boss.z-h.z)*side)/Math.hypot(side,zOffset);
    const raise=1-T.MathUtils.smoothstep(overlap,.12,1.32);
    chasePosition.set((h.x+boss.x)*.5+side,
      h.y+T.MathUtils.lerp(3.35+.72*lift+.31*back+.16*depth+2.3*raise,1.42,groundFight.axeFraming)+groundFight.bossShake+axeImpact*3.55,
      (h.z+boss.z)*.5+zOffset+axeImpact*2.65);
    chasePosition.x+=eclipseView*1.18;
    chasePosition.y+=eclipseDive*2.85;
    chasePosition.z+=eclipseView*(3.35+Math.max(0,1/camera.aspect-1)*4);
  }
  groundFight.frameClinch(chasePosition,camera.aspect);
  const starLift=groundFight.starLift;
  if(dragonFraming){
    // Frame the long body from a fixed side, including the locked target.
    const tailX=Math.sin(walk.yaw),tailZ=Math.cos(walk.yaw);
    const distance=Math.max(13.2,21.4/Math.max(.40,camera.aspect));
    dragonLook.copy(hero.position);
    dragonLook.x+=tailX*2.22;
    dragonLook.y+=1.9;
    dragonLook.z+=tailZ*2.22;
    if(groundFight.dragonLocked&&boss)dragonLook.lerp(boss,.27);
    dragonCamera.copy(dragonLook);
    dragonCamera.x+=distance*.76;
    dragonCamera.y+=4.8;
    dragonCamera.z+=distance*.65;
    chasePosition.lerp(dragonCamera,dragonFraming);
  }
  chasePosition.y+=starLift*.66;
  chasePosition.z+=starLift*.91;
  const cameraBlend=cut?1:dueling?1-Math.exp(-(8.6+10*dragonFraming+8*groundFight.axeFraming)*dt):blend;
  camera.position.lerp(chasePosition,cameraBlend);
  const lens=dueling?46+12*eclipseView+20*groundFight.axeFraming-12*axeRise+9*axeImpact+10*groundFight.judgmentFraming+11*overhead+5*groundFight.formationFraming+groundFight.burst*sweepingStrike.fov
    -3.8*groundFight.contactZoom*(1-dragonFraming)+4*dragonFraming+(counterShot&&wave.w<.185?wave.w*48:0):55;
  const fov=cut?lens:T.MathUtils.damp(camera.fov,lens,15,dt);
  if(Math.abs(fov-camera.fov)>.0001){camera.fov=fov;camera.updateProjectionMatrix()}
  chaseLook.set(x*.66,altitude+T.MathUtils.lerp(1.15,.83+(offsetZ+12)*.284,approach),-12);
  // Lift the sight line during the approach so the guardians' faces stay
  // visible above Wukong. Return to the existing framing before the cutscene.
  chaseLook.y+=3.75*T.MathUtils.smoothstep(dist,12,29)*(1-T.MathUtils.smoothstep(dist,51,69));
  if(walking){chaseLook.x+=walk.x*.88;chaseLook.z+=walk.z;}
  if(dueling){
    const close=Math.max(groundFight.attackCloseup,.84*groundFight.strikeFraming);
    chaseLook.y=altitude+.94+.37*close-groundFight.crowd*.12+groundFight.liftFraming*.61;
    chaseLook.y=T.MathUtils.lerp(chaseLook.y,hero.position.y+.32,groundFight.overhead);
    chaseLook.z=hero.position.z-.80+.62*groundFight.crowd;
    chaseLook.x=T.MathUtils.lerp(chaseLook.x,hero.position.x,close);
    chaseLook.z=T.MathUtils.lerp(chaseLook.z,hero.position.z-1+.76*groundFight.crowd,close);
    chaseLook.z=T.MathUtils.lerp(chaseLook.z,hero.position.z,Math.max(groundFight.overhead,.70*groundFight.formationFraming));
    if(boss){
      chaseLook.set((hero.position.x+boss.x)*.5,hero.position.y+1.28+.57*groundFight.bossLift+2.57*groundFight.axeFraming+.54*groundFight.judgmentFraming,
        (hero.position.z+boss.z)*.5);
      chaseLook.y+=1.19*eclipseView-.52*eclipseDive-.76*axeImpact;
      chaseLook.x=T.MathUtils.lerp(chaseLook.x,boss.x,.55*axeRise);
      chaseLook.z=T.MathUtils.lerp(chaseLook.z,boss.z,.55*axeRise);
      chaseLook.y+=.72*axeRise;
    }
  }
  if(counterShot){
    chaseLook.copy(groundFight.spinCentre);
    if(wave.w<.185)chaseLook.lerp(wave,.56);
    chaseLook.y=hero.position.y+1.19+(wave.w<.185?wave.w*3.2:0);
  }
  chaseLook.y+=starLift*.75;
  if(dragonFraming)chaseLook.lerp(dragonLook,dragonFraming);
  if(dueling){
    const recording=groundFight.cleanView;
    const kick=groundFight.shake*(recording?.90:1.6);
    cameraRight.set(1,0,0).applyQuaternion(camera.quaternion);
    chaseLook.addScaledVector(cameraRight,kick);
    chaseLook.y-=groundFight.impactDip*(recording?.64:1);
  }
  chaseCamera.position.copy(camera.position);
  chaseCamera.lookAt(chaseLook);
  if(counterShot)chaseCamera.rotateZ(.105*(1-turn)-.035);
  else if(overhead>0)chaseCamera.rotateZ(.071*overhead);
  camera.quaternion.slerp(chaseCamera.quaternion,cameraBlend);
  if(dueling)groundFight.sageCamera(camera,hero);
  if(showcaseTime!==null&&boss){
    if(closeExchange)frameExchange(camera,hero.position,boss,showcaseTime);
    else frameShowcase(camera,hero,boss,showcaseTime);
  }
}
comet(camera,hero,launch,dist);
if(!draw&&!(mode==='play'&&afterLanding>=arrivalHold))return;
opening.update(windTime,dist,intro,true,weather);
descent.backdrop(windTime+.61*air.z,dist,!!groundFight.bossEffect);
if(mode==='play'&&afterLanding>=arrivalHold){
  groundFight.sweepEffect.reset();descent.reset();reachGate();
}
if(draw)atmosphere.render(scene,camera,dist,windTime,!intro?groundFight.sweepEffect:undefined,
  walking?groundFight.bossEffect:undefined,walking&&groundFight.phase==='waiting',intro);
}
requestAnimationFrame(frame);
