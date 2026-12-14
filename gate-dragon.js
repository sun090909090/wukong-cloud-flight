import * as T from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {loadGpuTextures} from './gpu-textures.js';
import {createDragonAura} from './gate-dragon-aura.js?v=long-scales';
import {createDragonFire} from './gate-dragon-fire.js?v=auto-lock';

export const dragonForm={
  label:'七十二变·白龙吐焰',
  duration:3.45,
  change:.19,
  restore:3.19,
  charge:[.52,1.92],
  distance:7.2,
  flightSpeed:5.8,
  turnSpeed:6.2,
  lockTurn:10,
  pursuitSpeed:14.2,
  breathDistance:3.7,
  breathInterval:.54,
  breathDamage:2,
  cooldown:16,
  hits:[],
  damage:5,
  guardDamage:28,
  radius:1.12
};

const assetUrl='./assets/long.glb';
const ease=T.MathUtils.smoothstep;
const bodyLength=10.9;
const muzzle=new T.Vector3(0,-.245,-1.09);
// Center between the jaws, measured in the downloaded GLB's coordinates.
const modelMuzzle=new T.Vector3(.304,-.019,.901);
const modelYaw=Math.PI-.24;

export function createGateDragon(scene,layer,densityMap,useEtc2){
  const root=new T.Group();
  root.name='白龙化身';
  root.visible=false;
  scene.add(root);
  const nose=new T.Vector3();
  const aura=createDragonAura(bodyLength),fire=createDragonFire(layer,densityMap);
  let load,ready=false,failed=false;
  let contactAt=-Infinity;

  function prepare(){
    if(load)return load;
    const loader=new GLTFLoader();
    if(useEtc2)loader.register(loadGpuTextures);
    load=loader.loadAsync(assetUrl).then(({scene:model})=>{
      // Align the head with the skill heading and preserve the established
      // mouth location relative to the player and the ranged hit capsule.
      model.rotateY(modelYaw);
      model.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(model,true);
      const length=bounds.max.z-bounds.min.z;
      const scale=bodyLength/length;
      const sourceMuzzle=model.localToWorld(modelMuzzle.clone()).multiplyScalar(scale);
      const offset=muzzle.clone().sub(sourceMuzzle);
      const frontZ=bounds.min.z*scale+offset.z;
      const mesh=model.getObjectByProperty('isMesh',true);
      // Bake the static alignment once. The shader and halo share the same rest pose.
      mesh.geometry.applyMatrix4(mesh.matrixWorld);
      mesh.geometry.scale(scale,scale,scale);
      mesh.geometry.translate(offset.x,offset.y,offset.z);
      mesh.matrix.identity().decompose(mesh.position,mesh.quaternion,mesh.scale);
      mesh.frustumCulled=false;
      mesh.material.emissive.set(0xf0f3ff);
      mesh.material.emissiveMap=mesh.material.map;
      mesh.material.emissiveIntensity=.10;
      aura.attach(mesh,frontZ);
      root.add(mesh);
      ready=true;
    }).catch(error=>{
      failed=true;
      console.error('白龙模型加载失败',error);
    });
    return load;
  }

  function pose(hero,yaw,time,target=null,breathe=true){
    if(time===0)contactAt=-Infinity;
    const lift=ease(time,.25,.69)*(1-ease(time,2.75,dragonForm.restore));
    root.position.copy(hero.position);
    root.position.y+=2.32+(.44+.14*Math.sin(time*5.4))*lift;
    root.rotation.set(.035*Math.sin((time-.29)*9)*lift,yaw,0,'YXZ');
    root.scale.setScalar((.76+.24*ease(time,.14,.34))*
      (1-.32*ease(time,dragonForm.restore-.19,dragonForm.restore)));
    root.localToWorld(nose.copy(muzzle));
    const pitch=target?T.MathUtils.clamp(Math.atan2(target.y-nose.y,
      Math.hypot(target.x-nose.x,target.z-nose.z)),-.68,.52):undefined;
    fire.pose(nose,yaw,time,pitch,breathe);
  }

  function animate(time){
    const [start,finish]=dragonForm.charge;
    const charge=ease(time,start,start+.22)*(1-ease(time,finish-.26,finish));
    const arrival=1-ease(time,dragonForm.change,dragonForm.change+.32);
    const launch=ease(time,start-.10,start+.04)*(1-ease(time,start+.04,start+.31));
    const contact=1-ease(time-contactAt,0,.33);
    const fade=1-ease(time,dragonForm.restore-.25,dragonForm.restore);
    const flare=Math.max(1.36*arrival,.93*launch,1.42*contact);
    const intensity=(.88+.52*charge+flare)*fade;
    aura.animate(time,intensity,charge,ease(time,start,finish));
    return intensity;
  }
  function flash(time){if(time-contactAt>.24)contactAt=time}
  return {root,nose,fire,prepare,pose,animate,flash,get ready(){return ready},get failed(){return failed}};
}
