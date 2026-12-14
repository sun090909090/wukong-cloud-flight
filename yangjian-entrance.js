import {duelArena} from './gate-arena.js';
import {yangjianSize} from './yangjian-moves.js?v=clinch1';
import {createBossMotion,cloneSkinnedFighter} from './gate-enemy-motion.js?v=eclipse';
import {makeYangjianWalkSource} from './yangjian-locomotion.js?v=footwork2';
import * as T from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {fetchGlbBuffer,loadGpuTextures} from './gpu-textures.js';

const liftoffTime=.76, impactTime=3.43, shotLength=5.68;
const assets=new URL('./assets/',import.meta.url);
const {smoothstep:smooth,smootherstep,lerp}=T.MathUtils;

export function createYangjianEntrance(scene,renderer,reflection,caption){
  const actor=new T.Group();
  actor.name='杨戬';
  actor.position.set(3.5,16.76,-14);
  actor.rotation.y=-.16;
  actor.visible=false;
  scene.add(actor);

  const key=new T.PointLight(0xffe7bb,30,12,2);
  key.position.set(-2.5,4.8,4);
  actor.add(key);

  const wave=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{strength:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float strength;
      void main(){
        float radius=length(coord);
        float ring=exp(-pow((radius-.79)*16.,2.));
        float glow=exp(-radius*radius*5.)*(1.-smoothstep(.78,1.,radius));
        gl_FragColor=vec4(1.,.85,.57,strength*(ring*.62+glow*.45));
        #include <colorspace_fragment>
      }`,
    depthWrite:false,transparent:true,blending:T.AdditiveBlending
  }));
  wave.rotation.x=-Math.PI/2;
  wave.position.copy(actor.position);wave.position.y+=.12;
  wave.visible=false;scene.add(wave);

  const shadow=new T.Mesh(wave.geometry,new T.ShaderMaterial({
    uniforms:{opacity:{value:0}},
    vertexShader:wave.material.vertexShader,
    fragmentShader:`
      varying vec2 coord;
      uniform float opacity;
      void main(){
        float fade=exp(-dot(coord,coord)*5.)*(1.-smoothstep(.65,1.,length(coord)));
        gl_FragColor=vec4(.14,.16,.23,fade*opacity);
        #include <colorspace_fragment>
      }`,
    depthWrite:false,transparent:true
  }));
  shadow.rotation.copy(wave.rotation);
  shadow.position.copy(actor.position);shadow.position.y+=.09;
  shadow.scale.set(1.25*yangjianSize,.8*yangjianSize,1);shadow.visible=false;scene.add(shadow);

  const floor=actor.position.clone();
  const wake=createFlightWake(scene);
  const savedPosition=new T.Vector3(),savedRotation=new T.Quaternion();
  const focus=new T.Vector3();
  const flightPath=new T.CubicBezierCurve3();
  const direction=new T.Vector3();
  let pending,character,shoulder,walking,failed=false,playing=false,fighting=false,elapsed=0,idleClock=0;

  function placeFloor(origin){
    // When retrying at the far edge, land alongside the player instead
    // of clamping both characters to the same corner.
    const lateral=origin.z-7.4<duelArena.minZ+2?5.6:1.4;
    floor.x=origin.x+lateral>duelArena.halfWidth?origin.x-lateral:origin.x+lateral;
    floor.z=duelArena.z(origin.z-7.4);
    wave.position.copy(floor);wave.position.y+=.12;
    shadow.position.copy(floor);shadow.position.y+=.09;
  }

  function plotFlight(){
    const {v0,v1,v2,v3}=flightPath;
    v3.copy(floor);
    shoulder.getWorldPosition(v0);
    v0.y+=.035;
    direction.subVectors(v3,v0);
    direction.y=0;
    v1.copy(v0).addScaledVector(direction,.25);
    v1.x+=Math.min(direction.length()*.092,7.5);
    v1.y+=Math.min(direction.length()*.06,4.6);
    v2.copy(v3).addScaledVector(direction,-.23);
    v2.x+=2.5;
    v2.y+=Math.min((v0.y-v3.y)*.16,9);
  }

  function stageCamera(camera,after){
    const narrow=1-smooth(camera.aspect,.46,1.10);
    const widen=smootherstep(elapsed,liftoffTime+.10,liftoffTime+1.35);
    const land=smootherstep(elapsed,impactTime-.82,impactTime+.05);
    const push=smooth(elapsed,impactTime+.16,impactTime+1.33);
    const shake=after>=0?.075*Math.exp(-after*14)*Math.sin(after*66):0;
    // Start at the shoulder with Yang Jian centered. Pull back as he dives
    // and close the gap again before his feet touch down.
    const back=lerp(6.45+1.65*narrow,12.25+2.75*narrow,widen);
    const landingBack=(6.75-2.8*push)*(1+lerp(.35,.12,push)*narrow);
    camera.position.set(
      actor.position.x+lerp(lerp(.85,3.65,widen),2.28-2.95*push,land),
      actor.position.y+lerp(lerp(2.15,3.9,widen),1.1+.73*push+shake,land),
      actor.position.z+lerp(back,landingBack,land)
    );
    focus.copy(actor.position);
    focus.x-=lerp(lerp(.2,.46,widen),(.18+.19*push)*narrow,land);
    focus.y+=lerp(lerp(1.48,3.05,widen),1.46+.62*push,land)*yangjianSize;
    camera.lookAt(focus);
  }

  async function load(){
    const network=new AbortController();
    const networkTimeout=setTimeout(()=>network.abort(),25000);
    const loader=new GLTFLoader();
    const useGpuTextures=renderer.extensions.has('WEBGL_compressed_texture_etc');
    if(useGpuTextures)loader.register(loadGpuTextures);
    let models,donor;
    try{
      donor=await loader.loadAsync('./combat/yangjian-animations.glb');
      models=await parseModels(loader,['yangjian.glb.gz','yangjian-spear.glb.gz'],network.signal,useGpuTextures);
    } finally {
      clearTimeout(networkTimeout);
      network.abort();
    }

    const [body,weapon]=models;
    let animation;
    try{
      animation=assemble(body,weapon.scene,reflection,donor,walking);
    }catch(error){
      disposeModel(body.scene);
      if(!weapon.scene.parent)disposeModel(weapon.scene);
      throw error;
    }
    actor.add(body.scene);
    warmEntrance(renderer,scene,actor);
    character=animation;
  }

  return {
    bindWalk(asset){walking=makeYangjianWalkSource(asset)},
    prepare(){
      failed=false;
      pending??=load().then(()=>true).catch(error=>{
        failed=true;
        pending=null;
        console.warn('杨戬出场资源加载失败',error);
        return false;
      });
      return pending;
    },
    get ready(){return !!character},
    get failed(){return failed},
    get combat(){return character&&{actor,model:character.model,motion:character.motion,height:2.65*yangjianSize,
      weapon:character.weapon,tip:character.tip,makeDouble:character.makeDouble}},
    engage(){fighting=true},
    land(origin){
      placeFloor(origin);
      actor.position.copy(floor);actor.rotation.set(0,0,0);
      character.pose(0,0,0);actor.visible=true;
      shadow.visible=true;shadow.material.uniforms.opacity.value=.37;
    },
    reset(){
      actor.visible=wave.visible=shadow.visible=playing=fighting=false;
      character?.restoreEntrance();
      wake.hide();
      caption.hidden=true;
      elapsed=idleClock=0;
    },
    start(camera,launchPoint,origin){
      if(!character||!launchPoint)return false;
      shoulder=launchPoint;placeFloor(origin);
      plotFlight();
      elapsed=idleClock=0;
      playing=actor.visible=shadow.visible=true;
      savedPosition.copy(camera.position);
      savedRotation.copy(camera.quaternion);
      return true;
    },
    update(dt,camera,lift=0){
      if(fighting){
        shadow.visible=actor.visible;
        shadow.position.copy(actor.position);shadow.position.y+=.09;
        shadow.material.uniforms.opacity.value=.37*(1-.74*smooth(lift,0,1.45));
        return false;
      }
      if(!actor.visible)return false;
      if(!playing){
        character.pose(0,idleClock+=dt,0);
        return false;
      }
      elapsed+=dt;
      if(elapsed<liftoffTime)plotFlight();
      const airTime=Math.max(0,elapsed-liftoffTime);
      const drop=Math.min(1,airTime/(impactTime-liftoffTime));
      flightPath.getPoint(flightProgress(drop),actor.position);
      const settle=smooth(drop,.76,1);
      actor.rotation.x=.53*Math.sin(Math.PI*drop);
      actor.rotation.y=T.MathUtils.lerp(Math.atan2(direction.x,direction.z),-.16,settle);
      character.pose(Math.min(.74,.74*drop),Math.max(0,elapsed-impactTime),
        smooth(elapsed,liftoffTime-.08,liftoffTime+.21)*(1-settle));
      const height=actor.position.y-floor.y;
      shadow.material.uniforms.opacity.value=.37*(1-smooth(height,0,2.1));

      const after=elapsed-impactTime;
      wave.visible=after>=0&&after<.88;
      if(wave.visible){
        const spread=smooth(after,0,.88);
        wave.scale.setScalar(.65+spread*4.9);
        wave.material.uniforms.strength.value=.67*(1-spread);
      }
      key.intensity=30+38*(1-smooth(Math.abs(after),0,.22));

      stageCamera(camera,after);
      // Carry the chase view into the shoulder shot and ease back before handing
      // the camera to the player. A manual skip still restores the saved view.
      const bridge=1-smootherstep(elapsed,0,liftoffTime)+smootherstep(elapsed,shotLength-.85,shotLength);
      camera.position.lerp(savedPosition,bridge);
      camera.quaternion.slerp(savedRotation,bridge);
      wake.update(flightPath,camera,airTime);
      caption.hidden=elapsed<impactTime+.57;
      return elapsed>=shotLength;
    },
    finish(camera){
      if(!playing)return;
      playing=wave.visible=false;
      wake.hide();
      caption.hidden=true;
      actor.position.copy(floor);
      actor.rotation.set(0,-.16,0);
      idleClock=Math.max(0,elapsed-impactTime);
      character.pose(0,idleClock,0);
      shadow.material.uniforms.opacity.value=.37;
      camera.position.copy(savedPosition);
      camera.quaternion.copy(savedRotation);
      key.intensity=30;
    }
  };
}

function flightProgress(t){return t*t*(2-t)}

async function parseModels(loader,files,signal,useGpuTextures){
  const results=await Promise.allSettled(files.map(async name=>{
    const buffer=await fetchGlbBuffer(new URL(name,assets),signal);
    try{
      return await parseTexturedModel(loader,buffer);
    }catch(error){
      if(!useGpuTextures)throw error;
      return parseTexturedModel(new GLTFLoader(),buffer);
    }
  }));
  const models=results.filter(result=>result.status==='fulfilled').map(result=>result.value);
  const failed=results.find(result=>result.status==='rejected');
  if(!failed)return models;
  for(const {scene:model} of models)disposeModel(model);
  throw failed.reason;
}

async function parseTexturedModel(loader,buffer){
  const asset=await loader.parseAsync(buffer,assets.href);
  try{
    asset.scene.traverse(part=>{
      if(!part.isMesh)return;
      const {map,normalMap,metalnessMap}=part.material;
      if(!map||!normalMap||!metalnessMap){
        throw new Error('杨戬材质未完整解码');
      }
    });
    return asset;
  }catch(error){
    disposeModel(asset.scene);
    throw error;
  }
}

function warmEntrance(renderer,scene,actor){
  // Use the same lighting and color space as the cloud scene render pass.
  // The draw uploads the full geometry and textures before the camera cuts.
  const stage=new T.Scene();
  stage.fog=scene.fog;
  scene.traverseVisible(light=>{
    if(!light.isLight)return;
    const copy=light.clone();
    // A cloned manual shadow has no map. Allocate a comparison texture
    // for this 1x1 warm-up draw without touching the live fighter shadow.
    if(copy.castShadow){
      copy.shadow.mapSize.set(4,4);
      copy.shadow.needsUpdate=true;
    }
    stage.add(copy);
  });
  const target=new T.WebGLRenderTarget(1,1);
  target.texture.colorSpace=T.SRGBColorSpace;
  const previousTarget=renderer.getRenderTarget();
  const camera=new T.PerspectiveCamera(55,1,.1,720);
  camera.position.copy(actor.position).add(new T.Vector3(0,2,5));
  camera.lookAt(actor.position.x,actor.position.y+1.4,actor.position.z);
  stage.add(actor);
  actor.visible=true;
  try{
    renderer.setRenderTarget(target);
    renderer.render(stage,camera);
  }catch(error){
    console.warn('杨戬渲染预热失败',error);
  }finally{
    renderer.setRenderTarget(previousTarget);
    target.dispose();
    for(const light of stage.children)if(light.isLight&&light.castShadow)light.shadow.dispose();
    actor.visible=false;
    scene.add(actor);
  }
}

function createFlightWake(scene){
  const segments=20,positions=new Float32Array((segments+1)*6),uv=[],indices=[];
  for(let i=0;i<=segments;i++){
    uv.push(0,i/segments,1,i/segments);
    const j=i*2;
    if(i<segments)indices.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  const geometry=new T.BufferGeometry();
  const attribute=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',attribute);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    uniforms:{strength:{value:0}},
    side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform float strength;
      varying vec2 coord;
      void main(){
        float core=exp(-pow((coord.x-.5)*5.,2.));
        float taper=1.-smoothstep(.06,1.,coord.y);
        gl_FragColor=vec4(mix(vec3(.38,.70,1.),vec3(.95,.98,1.),core),strength*core*taper);
        #include <colorspace_fragment>
      }
    `
  });
  const ribbon=new T.Mesh(geometry,material);
  ribbon.name='杨戬俯冲尾迹';ribbon.visible=false;ribbon.frustumCulled=false;
  scene.add(ribbon);
  const point=new T.Vector3(),next=new T.Vector3(),side=new T.Vector3(),edge=new T.Vector3();
  const fallLength=impactTime-liftoffTime,life=.46;
  function sample(path,time,target){
    const t=T.MathUtils.clamp(time/fallLength,0,1);
    path.getPoint(flightProgress(t),target);
  }
  return {
    hide(){ribbon.visible=false},
    update(path,camera,airTime){
      ribbon.visible=airTime>.13&&airTime<fallLength+life;
      if(!ribbon.visible)return;
      material.uniforms.strength.value=.72*smooth(airTime,.13,.45)*(1-smooth(airTime,fallLength,fallLength+life));
      const tip=Math.min(airTime,fallLength);
      const tail=Math.max(0,airTime-life);
      for(let i=0;i<=segments;i++){
        const ratio=i/segments,time=T.MathUtils.lerp(tip,tail,ratio);
        sample(path,time,point);
        sample(path,Math.max(0,time-.022),next);
        side.subVectors(point,next).cross(next.subVectors(camera.position,point)).normalize();
        side.multiplyScalar(T.MathUtils.lerp(.49,1.34,ratio));
        point.y+=1.32;
        edge.copy(point).add(side).toArray(positions,i*6);
        edge.copy(point).sub(side).toArray(positions,i*6+3);
      }
      attribute.needsUpdate=true;
    }
  };
}

function disposeModel(model){
  const materials=new Set(),textures=new Set();
  model.traverse(node=>{
    if(!node.isMesh)return;
    node.geometry.dispose();
    node.skeleton?.dispose();
    materials.add(node.material);
    for(const texture of [node.material.map,node.material.normalMap,node.material.metalnessMap]){
      if(texture)textures.add(texture);
    }
  });
  for(const material of materials)material.dispose();
  for(const texture of textures)texture.dispose();
}

function assemble({scene:model,animations},spear,reflection,donor,walking){
  const bones=new Map();
  model.traverse(node=>{if(node.isBone)bones.set(node.name.replace(/^mixamorig:?/,''),node)});
  const hand=bones.get('RightHand'),hips=bones.get('Hips');
  const mixer=new T.AnimationMixer(model);
  const idle=animations.find(clip=>clip.name==='Idle_5');
  const dive=animations.find(clip=>clip.name==='Dive_Down_and_Land');
  const rootTrack=hips.name+'.position';

  // The source dive moves forward and tumbles after the approach. Its first
  // beat supplies the airborne pose while the scene controls the descent.
  let idleAction=mixer.clipAction(idle).setLoop(T.LoopRepeat,Infinity).play();
  const divePose=new T.AnimationClip(dive.name,dive.duration,dive.tracks.filter(track=>track.name!==rootTrack));
  const diveAction=mixer.clipAction(divePose).play();
  idleAction.paused=diveAction.paused=true;
  function pose(airTime,standingTime,airWeight){
    idleAction.time=standingTime%idle.duration;
    diveAction.time=airTime;
    idleAction.setEffectiveWeight(1-airWeight);
    diveAction.setEffectiveWeight(airWeight);
    // Keep the hips at the idle height even when the dive has full weight.
    mixer.update(0);
    hips.position.fromArray(idleHips.evaluate(idleAction.time));
  }
  let idleHips=idle.tracks.find(track=>track.name===rootTrack).createInterpolant();
  pose(0,0,0);

  for(const part of [model,spear])part.traverse(node=>{
    if(!node.isMesh)return;
    // Bounds authored for the rest mesh omit its lifted dive pose.
    if(node.isSkinnedMesh)node.frustumCulled=false;
    node.material.envMap=reflection;
    node.material.envMapIntensity=1.07;
  });

  const mount=new T.Group();
  mount.name='三尖两刃刀握点';
  // The spear is authored with the blade on +X. Calibrate its display angle
  // in the standing pose once, then let the right wrist drive the weapon.
  const axis=new T.Vector3(-.31,.94,.14).normalize();
  const front=new T.Vector3(0,0,1).addScaledVector(axis,-axis.z).normalize();
  const up=front.clone().cross(axis);
  mount.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(axis,up,front));
  mount.quaternion.premultiply(hand.getWorldQuaternion(new T.Quaternion()).invert());
  // Square the shaft across the palm at the grip centre. The original
  // display angle pitched it into the wrist on extended poses.
  const palm=bones.get('RightHandMiddle1').position.clone().normalize();
  const bore=new T.Vector3(1,0,0).applyQuaternion(mount.quaternion);
  const across=bore.clone().projectOnPlane(palm).normalize();
  const alignment=new T.Quaternion().setFromUnitVectors(bore,across);
  mount.quaternion.premultiply(new T.Quaternion().slerp(alignment,.78));
  mount.position.set(-.013,.091,.009);
  spear.position.x=.15;
  const tip=new T.Object3D();
  tip.name='杨戬刀尖';tip.position.x=.95;spear.add(tip);
  mount.add(spear);hand.add(mount);
  mixer.stopAllAction();
  const double=cloneSkinnedFighter(model);
  const scale=1.55*yangjianSize;
  const motion=createBossMotion(model,donor,bones,mixer,idle,mount,walking,scale);
  // Share the combat stance through the landing and camera hand-off.
  idleAction=mixer.clipAction(motion.idle);
  idleHips=motion.idle.tracks.find(track=>track.name===rootTrack).createInterpolant();
  model.scale.setScalar(scale);
  const rig={model,motion,pose,weapon:mount,tip,makeDouble(){
    const actor=new T.Group();
    actor.name='七十二变·杨戬化身';
    actor.visible=false;
    actor.add(double);
    const weapon=double.getObjectByName(mount.name);
    return {actor,model:double,weapon,tip:double.getObjectByName(tip.name),motion:motion.forDouble(double,weapon)};
  },restoreEntrance(){
    motion.resetWind();
    mixer.stopAllAction();
    model.position.set(0,0,0);model.rotation.set(0,0,0);
    idleAction.reset().play();diveAction.reset().play();
    idleAction.paused=diveAction.paused=true;
  }};
  rig.restoreEntrance();
  pose(0,0,0);
  return rig;
}
