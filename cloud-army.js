import * as T from 'three';
import {buildArmyGround,shadeFooting,uploadFooting} from './army-terraces.js';
import {placeArmyDetachments} from './army-formation.js';

const maxSoldiers=4800;
const assets=[
  {role:'soldier',file:'heaven-soldier.glb',capacity:maxSoldiers},
  {role:'general',file:'heaven-general.glb',capacity:16},
  {role:'banner',file:'heaven-banner.glb',capacity:44}
];

// Sway the upper body around the planted feet, with a stable phase per soldier.
function fadeAtCloudline(shader,clock,role){
  shader.uniforms.armyClock=clock;
  shader.vertexShader='uniform float armyClock;\nvarying vec3 foothold;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 origin=instanceMatrix[3].xyz;
    foothold=vec3(origin.x,position.y,origin.z);
    ${role==='soldier' ? `float seed=fract(sin(dot(origin.xz,vec2(12.9898,78.233)))*43758.55);
    float sway=sin(armyClock*(.44+.43*seed)+seed*26.);
    transformed.x+=sway*pow(max(0.,position.y),2.)*.011;
    transformed.z+=cos(armyClock*(.51+.22*seed)+seed*21.)*position.y*position.y*.008;` : ''}
  `);
  shader.fragmentShader='varying vec3 foothold;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`
    #include <alphamap_fragment>
    float billow=.085*sin(foothold.x*.49+foothold.z*.37)+.042*sin(foothold.x*1.29-foothold.z*.78);
    float mist=${role==='soldier'?'.33':'.16'}+billow;
    if(foothold.y<-.018+mist*.15)discard;
    diffuseColor.rgb*=mix(vec3(.40,.47,.58),vec3(1.),smoothstep(.02,.67,foothold.y));
  `);
  if(role==='soldier')shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
    float sunward=.28+.72*max(dot(normal,normalize(vec3(-sign(foothold.x)*.60,.72,.12))),0.);
    outgoingLight=mix(outgoingLight,vec3(.028,.038,.058),.30)
      +vec3(.28,.155,.063)*rim*sunward*smoothstep(.22,.70,foothold.y);
    #include <opaque_fragment>
  `);
}

export function createCloudArmy(loader,reflection,disposeModel,camera,settings){
  const group=new T.Group();
  group.name='Cloud Army';
  const clock={value:0};
  const pose=new T.Object3D(), previousCamera=new T.Vector3(Infinity,Infinity,Infinity);
  const relativeCamera=new T.Vector3();
  const batches=new Map();
  const placements={soldier:[],general:[],banner:[]};
  let lowGeometry, soldierBounds, viewportHeight=1;

  function makeBatch(geometry,material,capacity,role){
    const batch=new T.InstancedMesh(geometry,material,capacity);
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.count=0;
    batch.name=role;
    batch.renderOrder=2.45;
    group.add(batch);
    batches.set(role,batch);
    return batch;
  }

  function updateSoldierBatches(){
    const high=batches.get('soldier');
    if(!high)return;
    const low=batches.get('soldier-low');
    let highCount=0, lowCount=0;
    relativeCamera.copy(camera.position);
    group.worldToLocal(relativeCamera);
    const focalLength=viewportHeight/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)));
    for(const soldier of placements.soldier){
      const pixels=soldier.height*focalLength/soldier.position.distanceTo(relativeCamera)*camera.zoom;
      if(low && pixels<28)low.setMatrixAt(lowCount++,soldier.matrix);
      else high.setMatrixAt(highCount++,soldier.matrix);
    }
    updateBatch(high,highCount);
    if(low)updateBatch(low,lowCount);
    previousCamera.copy(relativeCamera);
  }

  function updateBatch(batch,count){
    batch.count=count;
    batch.instanceMatrix.needsUpdate=true;
    batch.computeBoundingSphere();
  }

  function placeAssets(){
    updateSoldierBatches();
    for(const role of ['general','banner']){
      const batch=batches.get(role);
      if(!batch)continue;
      for(const [i,item] of placements[role].entries())batch.setMatrixAt(i,item.matrix);
      updateBatch(batch,placements[role].length);
    }
  }

  function resize(height){
    if(!group.visible)return;
    viewportHeight=height;
    const aspect=camera.aspect;
    const ground=buildArmyGround(aspect,settings);
    placements.soldier.length=placements.general.length=placements.banner.length=0;
    const sizeFit=T.MathUtils.lerp(.80,1,T.MathUtils.smoothstep(aspect,.55,1.45));
    placeArmyDetachments(ground,settings,sizeFit,(role,p,height,variation,side)=>{
      const baseHeight=height*sizeFit*(.92+.16*variation);
      pose.position.copy(p);
      pose.position.y-=role==='soldier'?.30:.25;
      const yaw=role==='banner'?side*.22:Math.atan2(-p.x,-p.z);
      pose.rotation.set(0,yaw+(variation-.5)*(role==='soldier'?.36:.19),0);
      if(role==='soldier')pose.scale.set(baseHeight*.79,baseHeight,baseHeight*.85);
      else pose.scale.setScalar(baseHeight);
      pose.updateMatrix();
      placements[role].push({position:p,height:baseHeight,matrix:pose.matrix.clone()});
      shadeFooting(p,role==='soldier'?.39:.56);
    });
    uploadFooting();
    placeAssets();
  }

  function normalize(geometry,box){
    const {x,z}=box.getCenter(new T.Vector3());
    const unit=1/(box.max.y-box.min.y);
    geometry.translate(-x,-box.min.y,-z);
    geometry.scale(unit,unit,unit);
  }
  function addLowBatch(){
    const high=batches.get('soldier');
    if(!high || !lowGeometry)return;
    normalize(lowGeometry,soldierBounds);
    makeBatch(lowGeometry,high.material,assets[0].capacity,'soldier-low');
    lowGeometry=null;
    updateSoldierBatches();
  }

  for(const {role,file,capacity} of assets){
    loader.loadAsync('./assets/'+file).then(({scene:model})=>{
      if(!group.visible){disposeModel(model);return;}
      const {geometry,material}=model.getObjectByProperty('isMesh',true);
      geometry.computeBoundingBox();
      const bounds=geometry.boundingBox.clone();
      normalize(geometry,bounds);
      material.envMap=reflection;
      material.envMapIntensity=.41;
      if(role==='soldier')material.color.multiply(new T.Color(.14,.19,.28));
      if(role==='banner')material.color.multiply(new T.Color(.67,.33,.30));
      material.transparent=false;
      material.onBeforeCompile=shader=>fadeAtCloudline(shader,clock,role);
      material.customProgramCacheKey=()=>role;
      makeBatch(geometry,material,capacity,role);
      if(role==='soldier'){
        soldierBounds=bounds;
        addLowBatch();
      }
      placeAssets();
    }).catch(error=>console.warn('云海军阵模型载入失败',file,error));
  }
  loader.loadAsync('./assets/heaven-soldier-low.glb').then(({scene:model})=>{
    if(!group.visible){disposeModel(model);return;}
    const {geometry,material}=model.getObjectByProperty('isMesh',true);
    material.dispose();
    lowGeometry=geometry;
    addLowBatch();
  }).catch(error=>console.warn('远景天兵模型载入失败',error));

  function update(time,distance){
    clock.value=time;
    relativeCamera.copy(camera.position);
    relativeCamera.z-=distance;
    if(previousCamera.distanceToSquared(relativeCamera)>2.25)updateSoldierBatches();
  }
  function leave(){
    group.visible=false;
    lowGeometry?.dispose();
    lowGeometry=null;
    disposeModel(group);
    group.clear();
    batches.clear();
  }
  return {group,resize,update,leave};
}
