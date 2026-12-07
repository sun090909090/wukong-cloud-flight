import {gateRigAssets,createGateFighter} from './gate-fighter.js';
import {createGateSkirmish} from './gate-skirmish.js';
import {makeArrivalWalk,makeWalkPose} from './arrival-walk.js';
import {brocade} from './opening-silk.js';
import {createCloudRenderer} from './cloud-rendering.js';
import * as T from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { makeReflectionMap,finishCostume,smoothStaffNormals } from './lookdev.js';
import { attachIdleHand } from './grip-fit.js';
import { createOpening } from './opening.js';
import { OBJLoader } from './vendor/addons/loaders/OBJLoader.js';
import { createFlightCombat } from './flight-combat.js';
import { ascent,confrontation,encounterDistance } from './heaven-gate.js';
const el=id=>document.getElementById(id),canvas=document.querySelector('canvas');
let renderer;
try{renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'})}catch(error){el('message').textContent='当前浏览器无法启动 WebGL，请开启硬件加速后重新打开。';el('start').hidden=true;throw error}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.1,720);
scene.fog=new T.FogExp2(0xc8d9e5,.009);
const skylight=new T.HemisphereLight(0xc4d5f7,0x5a5261,1.05);scene.add(skylight);
const sunLight=new T.DirectionalLight(0xffdaaa,1.62);sunLight.position.set(-16,34,15);scene.add(sunLight);
const faceLight=new T.DirectionalLight(0xf6d3a3,1.12);
faceLight.position.set(5,7,-4);scene.add(faceLight);
const reflection=makeReflectionMap(renderer);
const plumeTime={value:0};
const mats=new Map();
function mesh(parent,geometry,color,x,y,z){if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,flatShading:true,roughness:.84}));const m=new T.Mesh(geometry,mats.get(color));parent.add(m);m.position.set(x,y,z);return m}
function group(parent){const p=new T.Group();parent.add(p);return p}
const ball=new T.IcosahedronGeometry(1,1),rod=new T.CylinderGeometry(1,1,1,12);
function shape(p,geo,c,x,y,z,a,b,d){const m=mesh(p,geo,c,x,y,z);m.scale.set(a,b,d);return m}
const egg=(p,c,x,y,z,a,b,d)=>shape(p,ball,c,x,y,z,a,b,d);
function stick(p,c,a,b,r){const start=new T.Vector3(...a),end=new T.Vector3(...b),diff=end.clone().sub(start);const m=shape(p,rod,c,...start.clone().lerp(end,.5).toArray(),r,diff.length(),r);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),diff.normalize());return m}
const hero=group(scene),rider=group(hero);
const airCombat=createFlightCombat(scene);
const strikeButton=el('strike');
const bodyCenter=new T.Vector3(),staffTip=new T.Vector3(),staffHeel=new T.Vector3();
const feetWorld=new T.Vector3();
const opening=createOpening(scene,camera,canvas,reflection);
const atmosphere=createCloudRenderer(renderer,{terrain:true,middle:false});
const cloudSelect=el('cloud-quality');
let savedCloudQuality='medium';
try{savedCloudQuality=localStorage.getItem('cloud-quality')||savedCloudQuality}catch{}
const selectedCloudQuality=new URLSearchParams(location.search).get('cloud')||savedCloudQuality;
if(atmosphere.setQuality(selectedCloudQuality))cloudSelect.value=selectedCloudQuality;
cloudSelect.addEventListener('change',()=>{
  atmosphere.setQuality(cloudSelect.value);
  try{localStorage.setItem('cloud-quality',cloudSelect.value)}catch{}
});
const staff = group(scene);
let capeCloth, updateFlightPose,updateWalkPose;
const walk=makeArrivalWalk();
const groundFight=createGateSkirmish(scene,reflection,signal);
const muster=el('muster');
let prepareGroundFighter;
function warmGroundFighter(){
  if(!prepareGroundFighter)return;
  const setup=prepareGroundFighter;prepareGroundFighter=null;
  Promise.all([groundFight.ready,setup()]).then(([ok,fighter])=>{
    groundFight.bind(fighter);muster.disabled=!ok;muster.textContent=ok?'迎战守军':'守军载入失败';
  }).catch(e=>{console.error('对战角色加载失败',e);muster.textContent='对战角色载入失败'});
}
let lastFightUI='';
function syncFightUI(force=false){
  const state=groundFight.phase;
  const key=mode+'|'+state+'|'+groundFight.status+'|'+muster.disabled;
  if(!force&&lastFightUI===key)return;
  lastFightUI=key;
  document.body.classList.toggle('skirmish',mode==='encounter'&&state==='active');
  if(mode!=='encounter')return;
  strikeButton.hidden=state!=='active';
  if(!muster.disabled)muster.textContent=state==='waiting'?'迎战守军':'重新挑战';
  el('title').textContent=state==='won'?'守军已退':state==='lost'?'败下阵来':'南天门前';
  el('gate-status').textContent=state==='active'?groundFight.status:'';
}
muster.onclick=()=>{if(mode==='encounter'&&groundFight.begin(hero.position)){syncFightUI()}};
el('disengage').onclick=()=>{if(mode==='encounter'){groundFight.reset();keys.clear();drag=null;syncFightUI(true);signal('已退出交战')}};
const crosswind={value:0},capeClock={value:0};
function bendCape(mesh,turn={value:0}){
  const {material,geometry}=mesh,{position,uv}=geometry.attributes;
  const weave=new Float32Array(position.count*2),seams=new Map();
  const key=i=>[position.getX(i),position.getY(i),position.getZ(i)].join('/');
  for(let i=0;i<uv.count;i++){
    const v=uv.getY(i);
    if(v>.945)continue;
    const width=T.MathUtils.clamp(((uv.getX(i)%.5)-.01)/.47,0,1)*2-1;
    const length=T.MathUtils.clamp((.94-v)/.93,0,1);
    seams.set(key(i),[width,length]);
  }
  for(let i=0;i<uv.count;i++)weave.set(seams.get(key(i))||[0,0],2*i);
  geometry.setAttribute('clothCoord',new T.BufferAttribute(weave,2));
  const pattern=brocade();
  material.onBeforeCompile=shader=>{
    shader.uniforms.brocade={value:pattern};shader.uniforms.gateTurn=turn;
    shader.uniforms.crosswind=crosswind;shader.uniforms.capeClock=capeClock;
    shader.fragmentShader='uniform sampler2D brocade;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 clothUV=vec2((mod(vMapUv.x,.5)-.01)/.47,(vMapUv.y-.01)/.93);
      float thread=texture2D(brocade,clamp(clothUV,0.,1.)).a*step(vMapUv.y,.94);
      diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.55,.96,.86),vec3(.68,.32,.077),thread*.92);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(.66,.38,thread);`).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 folded=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));
      normal=normalize(mix(normal,faceforward(folded,-normalize(vViewPosition),folded),.58));
    `);
    shader.vertexShader='attribute vec2 clothCoord;uniform float crosswind,capeClock,gateTurn;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      float tail=smoothstep(.13,1.32,length(position.xz-vec2(0.,-.07)));
      float turn=crosswind*(.11+.09*tail)*smoothstep(.0,.48,tail);
      mat2 twist=mat2(cos(turn),-sin(turn),sin(turn),cos(turn));
      objectNormal.xz=twist*objectNormal.xz;
      #ifdef USE_TANGENT
        objectTangent.xz=twist*objectTangent.xz;
      #endif
    `).replace('#include <morphtarget_vertex>',`
      #include <morphtarget_vertex>
      transformed.xz=vec2(0.,-.07)+twist*(transformed.xz-vec2(0.,-.07));
      transformed.y-=tail*tail*crosswind*(.39+.11*sin(1.72*capeClock-4.5*tail));
      float fly=1.-crosswind;
      float hem=clamp((position.x+.03)/1.82,0.,1.);
      float fan=sin(16.*position.y+5.4*position.x-.45*sin(capeClock*1.7));
      transformed.x+=fly*tail*(.48+.13*fan);
      transformed.y+=fly*tail*(-.32+.13*fan-.13*sin(6.4*hem));
      transformed.z+=fly*tail*(.15*fan+.055*sin(capeClock*2.14-6.*tail));
      float u=clothCoord.x,t=clothCoord.y;
      vec3 hanging=vec3(u*(.17+.20*t)+.09*t,
        1.223+.021*u*u-1.01*t+.035*t*cos(u*5.),
        -.069-.31*t-.10*sin(t*3.14159)+(.013+.032*t)*sin(u*8.+t*2.-.34*sin(capeClock)));
      // Keep the collar pinned while the hem settles behind the back.
      hanging.x+=gateTurn*t*t;
      transformed=mix(transformed,hanging,crosswind*smoothstep(0.,.19,t));

    `);
  };
}
async function loadStaff(){
  const [object,texture]=await Promise.all([
    new OBJLoader().loadAsync('./assets/staff.obj'),
    new T.TextureLoader().loadAsync('./assets/staff-color.webp')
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
      float edge=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.3);
      vec3 gateDir=normalize(mat3(viewMatrix)*vec3(.24,.38,-.89));
      float rim=edge*(.14+.86*max(0.,dot(normal,gateDir)));
      outgoingLight=outgoingLight*vec3(1.18,1.01,.80)+vec3(.81,.32,.055)*rim;
      #include <opaque_fragment>
    `);
  };
  const frieze=await new T.TextureLoader().loadAsync('./assets/pillar-dragon-frieze.webp');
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
async function loadRider() {
  const button = el('start');
  try {
    const loader=new GLTFLoader();
    const [asset,staffSource,cape,handAsset]=await Promise.all([loader.loadAsync('./assets/孙悟空.glb'),loadStaff(),loader.loadAsync('./assets/crimson-cape.glb'),loader.loadAsync('./assets/idle-right-grip.glb')]);
    const model = asset.scene;
    const gateAssets=gateRigAssets(asset,handAsset,cape,staffSource);
    prepareGroundFighter=()=>createGateFighter(renderer,reflection,gateAssets,hero,model,bendCape);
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
    const openingAxis=new T.Vector3(-.92,.82,.24).normalize();
    const grip=attachIdleHand(mesh,bones.RightHand,handAsset.scene,axis,scene);
    weapon.position.copy(grip).addScaledVector(axis,.53);
    weapon.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),axis);
    weapon.scale.set(3.45,2.05,2.05);
    scene.add(weapon);bones.RightHand.attach(weapon);
    const wristBone=bones.RightHand;
    const wristInFlight=wristBone.quaternion.clone();
    const wristAtRest=wristBone.parent.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(new T.Quaternion().setFromUnitVectors(axis,openingAxis))
      .multiply(wristBone.getWorldQuaternion(new T.Quaternion()));
    const flightGrip=weapon.position.clone();
    const openingGrip=wristBone.worldToLocal(grip.clone().addScaledVector(axis,-.37));
    // Record the tucked limbs with the rider upright. The flight lean then
    // carries the whole pose, including the hand, staff and their contact.
    const flightJoints = [];
    for (const [name, child, direction] of [
      ['LeftUpLeg','LeftLeg',[-.16,-1,-.42]],
      ['LeftLeg','LeftFoot',[.10,-1,1.54]],
      ['LeftFoot','LeftToeBase',[.09,-.9,.49]],
      ['RightUpLeg','RightLeg',[.19,-1,.20]],
      ['RightLeg','RightFoot',[.08,-1,.72]],
      ['RightFoot','RightToeBase',[.08,-.95,.36]],
      ['LeftArm','LeftForeArm',[-.47,-1,.68]],
      ['LeftForeArm','LeftHand',[-.32,-1,.28]],
      ['Head','headfront',[0,.38,-1]],
    ]) {
      const bone = bones[name];
      const target = bones[child] ?? model.getObjectByName(child);
      if (!bone || !target) continue;
      bones[child] ??= target;
      const rest = bone.quaternion.clone();
      aim(name,child,new T.Vector3(...direction));
      flightJoints.push({bone,rest,flight:bone.quaternion.clone()});
    }
    for (const {bone,rest} of flightJoints) bone.quaternion.copy(rest);
    const pivot = rider.worldToLocal(bones.Hips.getWorldPosition(new T.Vector3()));
    const pivotOffset = new T.Vector3(), otherFoot = new T.Vector3();
    const {RightArm:upper,RightForeArm:forearm,RightHand:wrist,Spine1:chest,Spine2:shoulders}=bones;
    const rest=[upper,forearm,wrist,chest,shoulders].map(bone=>[bone,bone.quaternion.clone()]);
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
    function poseSwing(time){
      const [x,y,z,sx,sy,sz,weight]=swing.evaluate(time);
      const blend=T.MathUtils.smoothstep(weight,0,1);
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
    let blend = 0;
    updateFlightPose = (airborne,dt,time,swingTime,arrival) => {
      if (!airborne) {
        wristBone.quaternion.copy(wristAtRest);
        weapon.position.copy(openingGrip);
        return;
      }
      blend = T.MathUtils.damp(blend,1,7.2,dt);
      const flying=blend*(1-arrival)*T.MathUtils.smoothstep(launch,0,.95);
      for (const {bone,rest,flight} of flightJoints) bone.quaternion.slerpQuaternions(rest,flight,flying);
      const pitch = -.82 + .012 * Math.sin(time * 2.0);
      rider.rotation.x = pitch*flying;
      pivotOffset.copy(pivot).applyQuaternion(rider.quaternion);
      rider.position.copy(pivot).sub(pivotOffset);
      for(const [bone,rotation] of rest)bone.quaternion.copy(rotation);
      const release=T.MathUtils.smoothstep(launch,0,.82);
      wristBone.quaternion.slerpQuaternions(wristAtRest,wristInFlight,release);
      weapon.position.lerpVectors(openingGrip,flightGrip,release);
      if(swingTime!==null && arrival<.7)poseSwing(swingTime);
      chest.getWorldPosition(bodyCenter);
      weapon.localToWorld(staffTip.set(.5,0,0));
      weapon.localToWorld(staffHeel.set(-.5,0,0));
      bones.RightFoot.getWorldPosition(feetWorld);
      bones.LeftFoot.getWorldPosition(otherFoot);
      feetWorld.lerp(otherFoot,.5);
    };
    // Enlarge the opening pose around the soles resting on the staff cap.
    rider.scale.setScalar(1.42);
    rider.position.y=.39*(rider.scale.y-1);
    opening.bind(model);
    button.disabled = false;
    button.textContent = '跃入云海　→';
  } catch (error) {
    console.error(error);
    el('message').textContent = '角色模型载入失败，请刷新页面重试。';
    button.textContent = '载入失败';
  }
}
loadRider();
const ringCount=2;
const hoopGeo=new T.TorusGeometry(2.55,.057,9,56),gates=[];
const hoopMaterial=new T.MeshBasicMaterial({color:0xffca77,transparent:true,opacity:.68,depthWrite:false});
for(let i=0;i<ringCount;i++){
  const ring=group(scene);
  ring.add(new T.Mesh(hoopGeo,hoopMaterial));
  const storm=group(ring);
  storm.position.set(5,-.5,0);
  for(let j=0;j<4;j++)egg(storm,0x505969,(j-1.5)*.72,Math.sin(j),0,1.2,.94,1);
  stick(storm,0xf3bc45,[0,-.4,0],[-.46,-1.5,0],.13);
  gates.push(ring);
}
const chasePosition=new T.Vector3(),chaseLook=new T.Vector3(),chaseCamera=new T.PerspectiveCamera();
const clamp=T.MathUtils.clamp,keys=new Set();let mode='intro',dist=0,x=0,y=3,vx=0,vy=0,score=0,crushed=0,lives=3,age=0,windTime=0,msgTime=0,drag=null,launch=0,dwell=0,previous=performance.now();
function placeGate(p,id){
  const along=(id+1)*32;
  p.userData.id=id;
  p.position.set(Math.sin(id*1.58)*7,3+ascent(along)+Math.sin(id*1.13)*3,dist-along);
  p.visible=id<ringCount;
}
function reset(){
  dist=score=crushed=vx=vy=x=launch=dwell=0;
  y=lives=3;walk.reset();groundFight.reset();document.body.classList.remove('skirmish');
  atmosphere.emit(0,null);airCombat.reset();gates.forEach(placeGate);el('feedback').textContent='';msgTime=0;
}
function hud(){el('hud').textContent=mode==='encounter'?'南天门前　/　四大天王':'金环 '+score+' / '+ringCount+'　碎石 '+crushed+'　'+Math.floor(dist)+' / '+encounterDistance+' 丈　'+'♥'.repeat(lives)}
function play(){
  if(mode==='intro'){
    warmGroundFighter();opening.leave();
    rider.scale.setScalar(1);
    rider.position.set(0,0,0);
  }
  if(mode!=='paused'){
    if(mode!=='intro')camera.position.set(0,5.2,22.8);
    reset();
  }
  document.body.classList.remove('encounter');
  mode='play';document.body.classList.add('flying');el('panel').hidden=true;el('pause').hidden=strikeButton.hidden=false;hud()
}
function stop(next){
  mode=next;keys.clear();drag=null;
  document.body.classList.toggle('encounter',next==='encounter');
  el('panel').hidden=false;el('pause').hidden=strikeButton.hidden=true;
  el('title').textContent={paused:'云间小憩',encounter:'南天门前',over:'跌落云端'}[next];
  el('message').textContent='飞行 '+Math.floor(dist)+' 丈　·　穿过 '+score+' 道金环　·　击碎 '+crushed+' 块飞石';
  el('start').textContent=next==='paused'?'继续飞行　→':'再飞一次　→';
  if(next==='encounter'){airCombat.reset();syncFightUI(true)}
}
el('start').onclick=play;el('pause').onclick=()=>stop('paused');onblur=()=>{keys.clear();drag=null;if(mode==='play')stop('paused')};
function attack(kind='light'){
  if(mode==='play'&&kind==='light')airCombat.attack();
  if(mode==='encounter'){
    if(groundFight.phase==='waiting')muster.click();
    groundFight.attack(hero,walk,kind);
  }
}
strikeButton.onclick=()=>attack();
el('heavy-strike').onclick=()=>attack('heavy');
canvas.addEventListener('contextmenu',e=>{if(mode==='encounter'&&groundFight.phase==='active')e.preventDefault()});
onkeydown=e=>{
  if(e.target===cloudSelect)return;
  const k=e.key.toLowerCase();
  if(k==='j'||(k==='k'&&mode==='encounter')){
    if(!e.repeat)attack(k==='k'?'heavy':'light');
    return;
  }
  if(k.startsWith('arrow'))e.preventDefault();
  keys.add(k);
  if(!e.repeat&&k==='escape'){if(mode==='play')stop('paused');else if(mode==='paused')play();}
};
onkeyup=e=>keys.delete(e.key.toLowerCase());
canvas.onpointerdown=e=>{
  if(e.button===2&&mode==='encounter'&&groundFight.phase==='active'){attack('heavy');return}
  if((mode!=='play'&&mode!=='encounter')||drag||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,a:e.clientX,b:e.clientY,x,y,tx:x,ty:y,moved:false};
};
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const dx=e.clientX-drag.a,dy=e.clientY-drag.b;
  drag.moved ||= Math.hypot(dx,dy)>6;
  if(mode==='encounter'){drag.wx=dx/52;drag.wf=-dy/52;return;}
  if(drag.moved){drag.tx=drag.x+dx*28/innerWidth;drag.ty=drag.y-dy*18/innerHeight;}
};
canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return;
  if(!drag.moved&&e.pointerType==='mouse')attack();
  drag=null;
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null;};
function signal(msg){msgTime=1;el('feedback').textContent=msg}
function update(dt){
  const right=Number(keys.has('arrowright')||keys.has('d'))-Number(keys.has('arrowleft')||keys.has('a'));
  const up=Number(keys.has('arrowup')||keys.has('w'))-Number(keys.has('arrowdown')||keys.has('s'));
  const settle=T.MathUtils.smoothstep(dist,54,encounterDistance-1);
  const steerX=drag?.moved?clamp((drag.tx-x)*6,-16,16):right*12;
  const steerY=drag?.moved?clamp((drag.ty-y)*6,-12,12):up*9;
  vx=T.MathUtils.damp(vx,T.MathUtils.lerp(steerX,-3.6*x,settle),8,dt);
  vy=T.MathUtils.damp(vy,T.MathUtils.lerp(steerY,3.6*(3-y),settle),8,dt);
  x=clamp(x+vx*dt,-13,13);y=clamp(y+vy*dt,-3,10);
  launch+=dt;
  const speed=T.MathUtils.lerp(19,5.5,settle)*T.MathUtils.smoothstep(launch,0,1.32);
  dist=Math.min(encounterDistance,dist+speed*dt);
  for(const p of gates){
    const old=p.position.z;
    p.position.z=dist-(p.userData.id+1)*32;
    if(p.visible&&old<0&&p.position.z>=0){
      const altitude=y+ascent(dist);
      if(Math.hypot(x-p.position.x,altitude-p.position.y)<2.5){score++;signal('穿环 +1')}
      else if(Math.hypot(x-p.position.x-5,altitude-p.position.y+.5)<2.35){lives--;signal('撞上雷云');if(!lives)stop('over')}
    }
    if(p.position.z>.75)p.visible=false;
  }
  if(dist>=encounterDistance)dwell+=dt;
}
function resize(){
  renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  const staffWidth=1+.60*T.MathUtils.smoothstep(camera.aspect,.60,1.65);
  staff.scale.set(staffWidth,1.82,staffWidth);staff.position.y=2.61*(1-staff.scale.y);
  opening.resize();
}
onresize=resize;resize();reset();
function frame(now){const dt=Math.max(0,Math.min((now-previous)/1000,.05));previous=now;
if(mode==='battle'){
  windTime+=dt;
  opening.update(windTime,dist,false,false);
  atmosphere.render(scene,camera,dist,windTime);
  requestAnimationFrame(frame);
  return;
}
if(mode==='intro'||mode==='play')age+=dt;if(mode==='play'){update(dt);if(mode==='play')airCombat.advance(dt);if((msgTime-=dt)<=0)el('feedback').textContent=''}
const intro=mode==='intro';
const walking=mode==='encounter';
if(walking){
  const right=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));
  const forward=Number(keys.has('w')||keys.has('arrowup'))-Number(keys.has('s')||keys.has('arrowdown'));
  const planting=groundFight.attacking;
  walk.move(planting?0:right+(drag?.moved?drag.wx||0:0),planting?0:forward+(drag?.moved?drag.wf||0:0),dt);
}
const approach=confrontation(dist);
const altitude=y+ascent(dist)-.34*approach;
sunLight.intensity=T.MathUtils.lerp(1.62,.32,approach);
faceLight.intensity=T.MathUtils.lerp(1.12,.56,approach);
skylight.intensity=T.MathUtils.lerp(1.05,.46,approach);
const lift=mode==='play'?Math.sin(age*1.45)*.024*(1-approach):0;
hero.position.set(x+(walking?walk.x:0),altitude+lift,walking?walk.z:0);
hero.rotation.set(-vy*.015,walking?walk.yaw:intro?.04:-vx*.025,-vx*.023);
rider.visible=!(walking&&groundFight.phase==='active');
if(rider.visible)updateFlightPose?.(!intro,mode==='play'?dt:0,age,walking?null:airCombat.swingTime,approach);
if(walking){
  if(rider.visible)updateWalkPose?.(walk);
  groundFight.tick(dt,hero,walk,staffTip,staffHeel,camera);
  syncFightUI();
  if((msgTime-=dt)<=0)el('feedback').textContent='';
}
if(mode==='play' && dist<encounterDistance-4){
  const {crushed:broken,hits,warning}=airCombat.step(dt,dist,bodyCenter,staffTip,staffHeel);
  crushed+=broken;
  if(hits){lives=Math.max(0,lives-hits);signal('被飞石击中');if(!lives)stop('over');}
  else if(broken)signal(broken===1?'击碎飞石！':'击碎飞石 ×'+broken);
  else if(warning)signal('飞石靠近 · 准备挥棍');
}
if(!intro)hud();
if(intro||mode==='play'||mode==='encounter')windTime+=dt;
if(capeCloth){
  crosswind.value=T.MathUtils.damp(crosswind.value,Math.max(approach,.25*T.MathUtils.smoothstep(launch,0,1.6)),2.8,(mode==='paused'||mode==='over')?0:dt);capeClock.value=windTime;
  const airflow=(1-approach)*T.MathUtils.smoothstep(launch,0,1.6);
  const strength=(.39+.12*airflow)*(1-.84*approach);
  const gust=.67*Math.sin(windTime*.96)+.23*Math.sin(windTime*1.86+.8)+.10*Math.sin(windTime*.38);
  const trailing=.72*Math.sin(windTime*.86-.69)+.28*Math.sin(windTime*1.63-1.56);
  capeCloth.morphTargetInfluences[0]=.12+strength*gust;
  capeCloth.morphTargetInfluences[1]=.07+strength*trailing;
}
if(intro||mode==='play'||mode==='encounter')plumeTime.value=windTime;
if(mode==='play')atmosphere.emit(dist,feetWorld);
staff.visible=intro||dist<28;staff.position.z=dist;
for(const gate of gates) if(intro) gate.visible=false;
if(!intro){
  const blend=1-Math.exp(-3.7*dt);
  const pullback=1-T.MathUtils.smoothstep(launch,0,1.5);
  const offsetZ=T.MathUtils.lerp(13.8+8.7*pullback,9.9,approach);
  chasePosition.set(x*.72,altitude+T.MathUtils.lerp(2.6,.83,approach),offsetZ);
  const dueling=walking&&groundFight.phase==='active';
  if(walking){chasePosition.x+=walk.x*.85;chasePosition.z+=walk.z;}
  if(dueling){chasePosition.y+=2.5;chasePosition.z-=1.3;}
  camera.position.lerp(chasePosition,blend);
  chaseLook.set(x*.66,altitude+T.MathUtils.lerp(1.15,.83+(offsetZ+12)*.284,approach),-12);
  if(walking){chaseLook.x+=walk.x*.88;chaseLook.z+=walk.z;}
  if(dueling)chaseLook.y=altitude+.8;
  chaseCamera.position.copy(camera.position);
  chaseCamera.lookAt(chaseLook);
  camera.quaternion.slerp(chaseCamera.quaternion,blend);
}
opening.update(windTime,dist,intro);
if(mode==='play'&&dwell>.40){
  stop('encounter');
  const ready=new CustomEvent('wukong:encounter-ready',{
    cancelable:true,detail:{scene,camera,hero,opponents:opening.opponents}
  });
  if(!window.dispatchEvent(ready)){
    mode='battle';
    el('panel').hidden=true;
  }
}
atmosphere.render(scene,camera,dist,windTime);requestAnimationFrame(frame)}requestAnimationFrame(frame)
