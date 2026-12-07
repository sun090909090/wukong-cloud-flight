import * as T from 'three';
import {makeOpeningCloudSurface} from './opening-cloud-surface.js';
import {createSashes} from './guardian-sashes.js';
import {OrbitControls} from './vendor/addons/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {createCloudArmy} from './cloud-army.js';
import {createArmyPicture} from './army-picture.js';
import {createOpeningSky} from './opening-landmarks.js';
import {openingSettings,addOpeningDebug} from './opening-settings.js';
import {confrontation,createHeavenGate} from './heaven-gate.js';

function disposeOpeningMeshes(model) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  model.traverse(part=>{
    if(!part.isMesh)return;
    if(part.isInstancedMesh)part.dispose();
    geometries.add(part.geometry);
    materials.add(part.material);
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials){
    const {map,normalMap,metalnessMap,roughnessMap}=material;
    for(const texture of [map,normalMap,metalnessMap,roughnessMap])if(texture)textures.add(texture);
    material.dispose();
  }
  for(const texture of textures){
    texture.dispose();
    texture.source.data?.close?.();
  }
}

export function createOpening(scene,camera,canvas,reflection) {
  const settings=structuredClone(openingSettings);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=true;
  controls.screenSpacePanning=true;
  controls.enableDamping=false;
  controls.rotateSpeed=.72;
  controls.minDistance=.34;
  controls.maxDistance=35;
  controls.minPolarAngle=.015;
  controls.maxPolarAngle=Math.PI-.015;
  controls.mouseButtons.MIDDLE=T.MOUSE.PAN;
  controls.mouseButtons.RIGHT=T.MOUSE.PAN;
  function applyCamera(){
    camera.position.set(-.64,settings.cameraHeight,settings.cameraDistance);
    controls.target.set(-.64,settings.cameraHeight-settings.cameraDistance*Math.tan(T.MathUtils.degToRad(settings.cameraPitch)),0);
    controls.update();
  }
  applyCamera();
  canvas.addEventListener('dblclick',()=>{if(controls.enabled)controls.reset()});
  scene.background=new T.Color(0x253444);
  const backdrop=createOpeningSky(camera);
  scene.fog.color.setHex(0x828797);
  scene.fog.density=.0032;
  const rimLight=new T.DirectionalLight(0xffc078,3.15);
  rimLight.position.set(8,23,-45);
  const cloudSurface=makeOpeningCloudSurface(backdrop.plate);
  scene.add(backdrop.sky,rimLight,cloudSurface.mesh);
  const route=new T.Group();
  scene.add(route);
  const {gate,fade:fadeGate}=createHeavenGate();
  const stormFog=new T.Color(0x768492), closeFog=new T.Color(0x485a73);
  const guardians=new T.Group();
  route.add(guardians,gate);
  const openingPresence={value:1};
  function fadeGuardianIntoClouds(shader,fade){
    shader.uniforms.openingPresence=openingPresence;
    shader.uniforms.guardianCloudFade=fade;
    shader.vertexShader='varying vec3 guardianWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nguardianWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='uniform float openingPresence;uniform vec3 guardianCloudFade;\nvarying vec3 guardianWorld;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>',`
      #include <alphamap_fragment>
      float openEdge=2.1*sin(guardianWorld.x*.23+guardianWorld.z*.16)+1.17*sin(guardianWorld.x*.57);
      float encounterEdge=.85*sin(guardianWorld.x*.51+guardianWorld.z*.16)+.42*sin(guardianWorld.x*1.19);
      float edge=mix(encounterEdge,openEdge,guardianCloudFade.z);
      diffuseColor.a*=smoothstep(guardianCloudFade.x,guardianCloudFade.y,guardianWorld.y+edge);
      if(diffuseColor.a<.01)discard;
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      float metal=smoothstep(.19,.80,metalnessFactor);
      float pigment=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      vec3 richer=max(vec3(0.),mix(vec3(pigment),diffuseColor.rgb,1.28));
      richer*=mix(vec3(1.03,.995,.97),vec3(1.25,1.045,.82),metal);
      diffuseColor.rgb=mix(diffuseColor.rgb,richer,openingPresence);
      roughnessFactor=mix(roughnessFactor,max(.28,roughnessFactor*.86),metal*openingPresence);
    `).replace('#include <opaque_fragment>',`
      // Lift the sun-facing metal contours; keep detail in hair and armour recesses.
      float facing=max(0.,dot(normal,normalize(vViewPosition)));
      float warmEdge=pow(1.-facing,2.8)*smoothstep(-.22,.70,
        dot(normal,normalize(mat3(viewMatrix)*vec3(.30,.54,-.78))));
      outgoingLight=mix(outgoingLight,
        max(vec3(0.),(outgoingLight-.125)*1.12+.125)+vec3(.46,.21,.052)*metal*warmEdge,openingPresence);
      // A broad, warm frontal fill comes up as the gate falls into shade.
      // Keep the colour of the source pigment in skin, robes and metal.
      float arrival=1.-openingPresence;
      vec3 fillDir=normalize(mat3(viewMatrix)*vec3(-.32,.56,.79));
      float wrap=clamp((dot(normal,fillDir)+.55)/1.55,0.,1.);
      vec3 fill=diffuseColor.rgb*(.29+.74*wrap)*vec3(1.06,1.,.92);
      outgoingLight+=arrival*fill/(1.+.45*outgoingLight);
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>',`
      vec3 unfogged=gl_FragColor.rgb;
      #include <fog_fragment>
      float clearAir=smoothstep(guardianCloudFade.x,guardianCloudFade.y+4.,guardianWorld.y);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,unfogged,.90*clearAir*openingPresence);
    `);
  }
  const loader=new GLTFLoader();
  const modelArmy=()=>createCloudArmy(loader,reflection,disposeOpeningMeshes,camera,settings);
  let army=new URLSearchParams(location.search).get('army')==='models'
    ?modelArmy():createArmyPicture(camera,settings,()=>{
      route.remove(army.group);
      disposeOpeningMeshes(army.group);
      army=modelArmy();
      route.add(army.group);
      army.resize(canvas.clientHeight);
    });
  route.add(army.group);
  const haloGeometry=new T.TorusGeometry(1,.024,8,112);
  const haloMaterial=new T.MeshBasicMaterial({color:0xe3a766,transparent:true,opacity:.92,depthWrite:false,blending:T.AdditiveBlending});
  const rays=[];
  for(let i=0;i<92;i++){
    const angle=i*Math.PI*2/92;
    const reach=1.12+.26*(.5+.5*Math.sin(i*23.71));
    const x=Math.cos(angle),y=Math.sin(angle);
    rays.push(x*1.04,y*1.04,0,x*reach,y*reach,0);
  }
  const rayGeometry=new T.BufferGeometry();
  rayGeometry.setAttribute('position',new T.Float32BufferAttribute(rays,3));
  const rayMaterial=new T.LineBasicMaterial({color:0xffc681,transparent:true,opacity:.88,depthWrite:false,blending:T.AdditiveBlending});
  let wukongFace;
  const gazeTarget=new T.Vector3(),eyeWorld=new T.Vector3(),gazeFocus=new T.Vector3();
  // Eye midpoints in each GLB's coordinates and the face yaw in its sculpted pose.
  const guardianMaterials=[];
  const silkTime={value:0};
  const glowGeo=new T.PlaneGeometry(2.7,2.7);
  const glowMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;void main(){
      float d=abs(length(v-.5)*2.7-1.);
      float a=.52*exp(-16.*d)+.34*exp(-65.*d);
      gl_FragColor=vec4(1.,.52,.13,a);
      #include <colorspace_fragment>
    }`
  });
  const slots=[
    {file:'heavenly-king.glb',eyes:[-.001,.714,.035],faceYaw:0},
    {file:'heavenly-king-2.glb',eyes:[-.007,.734,.076],faceYaw:1},
    {file:'heavenly-king-3.glb',eyes:[.023,.723,.029],faceYaw:33},
    {file:'heavenly-king-4.glb',eyes:[0,.689,.023],faceYaw:-2}
  ].map(({file,eyes,faceYaw},index)=>{
    const slot=new T.Group();
    const gaze=new T.Group();
    const halo=new T.Mesh(haloGeometry,haloMaterial);
    halo.add(new T.LineSegments(rayGeometry,rayMaterial));
    const fade={value:new T.Vector3()};
    const placement=settings.kings[index];
    const sashes=createSashes(index,placement.height,silkTime);
    slot.add(sashes);
    halo.add(new T.Mesh(glowGeo,glowMat));
    guardians.add(slot);
    halo.position.set(0,placement.height*.83,-4.9);
    halo.scale.setScalar(placement.height*.137);
    slot.add(halo);
    loader.loadAsync('./assets/'+file).then(({scene:model})=>{
      const bounds=new T.Box3().setFromObject(model);
      model.scale.setScalar(placement.height/(bounds.max.y-bounds.min.y));
      bounds.setFromObject(model);
      const center=bounds.getCenter(new T.Vector3());
      model.position.set(-center.x,-bounds.min.y,-center.z);
      gaze.position.fromArray(eyes).multiplyScalar(model.scale.x).add(model.position);
      halo.position.copy(gaze.position);
      halo.position.y+=placement.height*.04;
      halo.position.z-=placement.height*.095;
      model.position.sub(gaze.position);
      model.traverse(part=>{
        if(!part.isMesh)return;
        const material=part.material;
        guardianMaterials.push(material);
        material.envMap=reflection;
        material.envMapIntensity=1.08;
        material.emissiveMap=material.map;
        material.emissive.setHex(0xffeddb);
        material.emissiveIntensity=.074;
        material.transparent=true;
        material.forceSinglePass=true;
        material.onBeforeCompile=shader=>fadeGuardianIntoClouds(shader,fade);
      });
      gaze.add(model);
      slot.add(gaze);
    }).catch(error=>console.warn('天王模型载入失败',file,error));
    return {slot,placement,fade,gaze,sashes,restYaw:T.MathUtils.degToRad(faceYaw)};
  });
  function positionGuardians(approach){
    const pocketFit=T.MathUtils.lerp(.79,1,T.MathUtils.smoothstep(camera.aspect,.52,1.36));
    const spacing=Math.min(1,camera.aspect/1.74)*pocketFit;
    const scale=Math.min(1,camera.aspect/1.45);
    const wide=T.MathUtils.smoothstep(camera.aspect,.64,1.56);
    const wideShot=(1-approach)*wide;
    for(const [index,{slot,placement:{x,y,z,height},fade,sashes}] of slots.entries()){
      const outer=index===0||index===3;
      const floor=T.MathUtils.lerp(28,y,scale)+wideShot*(outer?30:26)+(1-wide)*(1-approach)*14;
      const stagedScale=scale*T.MathUtils.lerp(1,outer?.69:.66,wideShot);
      const spread=1+wideShot*(outer?.58:.72);
      const footFade=T.MathUtils.lerp(.025,.30,wideShot);
      const kneeFade=T.MathUtils.lerp(.28,.55,wideShot);
      fade.value.set(floor+height*footFade*stagedScale,floor+height*kneeFade*stagedScale,wideShot);
      const portrait=(1-wide)*(1-approach);
      slot.position.set(T.MathUtils.lerp(x*spacing*spread+wideShot*6.,x*1.56+6.,portrait),
        T.MathUtils.lerp(floor,y+(outer?30:26),portrait),z);
      slot.scale.setScalar(T.MathUtils.lerp(stagedScale,outer?.69:.66,portrait));
      if(portrait>0)fade.value.lerp(new T.Vector3(slot.position.y+height*.30*slot.scale.x,slot.position.y+height*.55*slot.scale.x,1),portrait);
      const emphasis=1+.055*(1-approach);
      slot.position.y-=height*slot.scale.y*.53*(emphasis-1);
      slot.scale.multiplyScalar(emphasis);
      sashes.scale.setScalar(1-T.MathUtils.smoothstep(approach,.05,.65));
      sashes.visible=sashes.scale.x>.001;
    }
  }
  let guardianApproach=0;
  function resize(){
    backdrop.resize(camera.aspect);
    army.resize(canvas.clientHeight);
    positionGuardians(guardianApproach);
  }
  const debugPanel=addOpeningDebug(settings,applyCamera,resize);
  const joints=[];
  function bind(model){
    const head=model.getObjectByProperty('name','mixamorigHead');
    const face=model.getObjectByName('headfront');
    wukongFace=face ?? head;
    if(head && face){
      const widePosition=camera.position.clone(),wideTarget=controls.target.clone();
      const focus=head.getWorldPosition(new T.Vector3());
      const forward=face.getWorldPosition(new T.Vector3()).sub(focus);
      forward.y=0;forward.normalize().applyAxisAngle(new T.Vector3(0,1,0),.17);
      controls.target.copy(focus);controls.target.y-=.36;
      camera.position.copy(controls.target).addScaledVector(forward,2.16);
      camera.position.y+=.02;
      controls.update();controls.saveState();
      camera.position.copy(widePosition);
      controls.target.copy(wideTarget);
      controls.update();
    }
    model.traverse(b=>{
      if(!b.isBone)return;
      const head=b.name.endsWith('Head'), chest=b.name.endsWith('Spine2');
      if(head||chest)joints.push({bone:b,rest:b.rotation.clone(),head});
    });
  }
  function update(time,distance,intro,trackGaze=true){
    silkTime.value=time;
    const approach=confrontation(distance);
    openingPresence.value=1-approach;
    route.position.z=distance;
    const placementBlend=T.MathUtils.smoothstep(distance,26,73);
    if(guardianApproach!==placementBlend){
      guardianApproach=placementBlend;
      positionGuardians(guardianApproach);
    }
    fadeGate(T.MathUtils.smoothstep(distance,36,65)*(1-approach));
    scene.fog.color.copy(stormFog).lerp(closeFog,approach);
    scene.fog.density=T.MathUtils.lerp(.00265,.0020,approach);
    rimLight.intensity=T.MathUtils.lerp(3.15,2.95,approach);
    for(const material of guardianMaterials)material.envMapIntensity=T.MathUtils.lerp(1.12,.82,approach);
    army.update(time,distance);
    if(intro)controls.update();
    backdrop.update(distance);
    cloudSurface.update(time,distance);
    if(intro)for(const {bone,rest,head} of joints){
      bone.rotation.copy(rest);
      bone.rotation.y+=head?.038*Math.sin(time*.31):.012*Math.sin(time*.53);
      bone.rotation.x+=head?.011*Math.sin(time*.73):.014*Math.sin(time*.74);
    }
    if(wukongFace && trackGaze){
      wukongFace.getWorldPosition(gazeTarget);
      for(const {gaze,restYaw} of slots){
        if(!gaze.parent)continue;
        // Keep weight on the feet. The scanned figures include the whole body in one mesh.
        const eye=gaze.getWorldPosition(eyeWorld);
        gazeFocus.copy(gazeTarget);
        gazeFocus.y=Math.max(gazeFocus.y,eye.y-.10*Math.hypot(eye.x-gazeFocus.x,eye.z-gazeFocus.z));
        gaze.lookAt(gazeFocus);
        gaze.rotateY(-restYaw);
      }
    }
  }
  function leave(){
    controls.enabled=false;
    debugPanel?.remove();
    for(const {bone,rest} of joints)bone.rotation.copy(rest);
  }
  return {bind,update,leave,resize,cloudPlate:backdrop.plate,get opponents(){return slots.map(({slot})=>slot);}};
}
