import {splitGuardian} from './guardian-surface.js';
import * as T from 'three';
import {makeOpeningCloudSurface} from './opening-cloud-surface.js?v=intro-clouds';
import {createSashes} from './guardian-sashes.js?v=cloud-fill';
import {OrbitControls} from './vendor/addons/controls/OrbitControls.js';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {fetchGlbBuffer,loadGpuTextures} from './gpu-textures.js?v=fast1';
import {createCloudArmy} from './cloud-army.js';
import {createArmyPicture} from './army-picture.js?v=visibility';
import {createOpeningSky} from './opening-landmarks.js?v=intro-clouds';
import {openingSettings,addOpeningDebug} from './opening-settings.js';
import {confrontation,createHeavenGate,encounterDistance} from './heaven-gate.js';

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

export function createOpening(scene,camera,canvas,reflection,renderer) {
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
  rimLight.position.set(29,24,-39);
  const cloudSurface=makeOpeningCloudSurface(backdrop.plate);
  scene.add(backdrop.sky,rimLight,cloudSurface.mesh);
  const route=new T.Group();
  scene.add(route);
  const {gate,fade:fadeGate}=createHeavenGate();
  const gateOrigin=gate.position.clone();
  const stormFog=new T.Color(0x768492), closeFog=new T.Color(0x485a73);
  const guardians=new T.Group();
  route.add(guardians,gate);
  const openingPresence={value:1};
  const guardianFlightDetail={value:0};
  const guardianMistApproach={value:0};
  // Keep fine colour and relief at distance. In flight keep the original
  // bias. At rest use a gentler bias on the same anisotropic samplers.
  const sharperColor=T.ShaderChunk.map_fragment.replace(
    'texture2D( map, vMapUv )','texture2D( map, vMapUv, -.20-.28*guardianFlightDetail )'
  );
  const sharperNormal=T.ShaderChunk.normal_fragment_maps.replaceAll(
    'texture2D( normalMap, vNormalMapUv )','texture2D( normalMap, vNormalMapUv, -.12-.16*guardianFlightDetail )'
  );
  // The scans are double sided with many overlapping folds. Fill depth
  // only above the highest possible fade before shading the visible folds.
  // Keep the soft lower edge in its original transparent sorting order.
  function guardianDepth(fade){
    return new T.ShaderMaterial({
      uniforms:{guardianCloudFade:fade,guardianMistApproach},side:T.DoubleSide,transparent:true,
      forceSinglePass:true,colorWrite:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2,
      vertexShader:`
        varying float height;
        void main(){
          vec3 transformed=position;
          #include <project_vertex>
          height=(modelMatrix*vec4(position,1.)).y;
        }`,
      fragmentShader:`
        varying float height;
        uniform vec3 guardianCloudFade;
        uniform float guardianMistApproach;
        void main(){
          float full=guardianCloudFade.x+8.;
          if(guardianMistApproach<1.)full=max(full,guardianCloudFade.y+3.28);
          if(height<full)discard;
          gl_FragColor=vec4(0.);
        }`
    });
  }
  // Don't run the full BRDF for local effects lights out of range.
  const lighting=T.ShaderChunk.lights_fragment_begin.replace(
    'RE_Direct( directLight,', 'if(directLight.visible) RE_Direct( directLight,'
  );
  function fadeGuardianIntoClouds(shader,fade,face){
    shader.uniforms.openingPresence=openingPresence;
    shader.uniforms.guardianCloudFade=fade;
    shader.uniforms.guardianMistApproach=guardianMistApproach;
    shader.uniforms.guardianFlightDetail=guardianFlightDetail;
    shader.uniforms.guardianFaceOrigin={value:face.origin};
    shader.uniforms.guardianFaceYaw={value:face.yaw};
    shader.uniforms.guardianFaceRelief={value:face.relief};
    shader.uniforms.guardianParasol={value:face.parasol};
    shader.vertexShader=`
      varying vec3 guardianWorld;
      varying vec4 guardianFace;
      varying vec3 haloDirection;
      uniform vec3 guardianFaceOrigin;
      uniform vec2 guardianFaceYaw;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      guardianWorld=(modelMatrix*vec4(transformed,1.)).xyz;
      vec3 faceLocal=position-guardianFaceOrigin;
      vec3 faceFront=vec3(guardianFaceYaw.y,0.,guardianFaceYaw.x);
      vec3 faceRight=vec3(guardianFaceYaw.x,0.,-guardianFaceYaw.y);
      haloDirection=mat3(modelViewMatrix)*(vec3(0.,.10,0.)-.18*faceFront-faceLocal);
      guardianFace=vec4(dot(faceLocal,faceRight),faceLocal.y,dot(faceLocal,faceFront),
        dot(normalize(mat3(modelViewMatrix)*faceFront),normalize(-mvPosition.xyz)));
    `);
    shader.fragmentShader=`
      uniform float openingPresence,guardianFlightDetail,guardianFaceRelief,guardianParasol;
      uniform vec3 guardianCloudFade;
      uniform float guardianMistApproach;
      varying vec3 guardianWorld;
      varying vec4 guardianFace;
      varying vec3 haloDirection;
    `+shader.fragmentShader
      .replace('#include <map_fragment>',sharperColor+`
        #if defined(USE_NORMALMAP_TANGENTSPACE) || defined(USE_NORMALMAP_OBJECTSPACE)
          vec2 faceUv=vec2(guardianFace.x+.145,.099-guardianFace.y)/vec2(.29,.32);
          if(guardianFaceRelief>0. && all(greaterThan(faceUv,vec2(.08))) &&
              all(lessThan(faceUv,vec2(.94))) && guardianFace.z>-.104){
            float reliefWeight=smoothstep(.30,.67,guardianFace.w)*
              smoothstep(-.10,-.06,guardianFace.z)*(1.-smoothstep(.068,.11,guardianFace.z));
            // The alpha channel holds a signed luminance residual; normal RGB stays intact.
            float relief=texture2D(normalMap,faceUv).a;
            diffuseColor.rgb*=exp2((relief*255.-128.)/174.*reliefWeight);
          }
        #endif
      `)
      .replace('#include <normal_fragment_maps>',sharperNormal)
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance *= sampledDiffuseColor.rgb;')
      .replace('#include <lights_fragment_begin>',lighting)
      .replace('#include <alphamap_fragment>',`
      #include <alphamap_fragment>
      float openEdge=2.1*sin(guardianWorld.x*.23+guardianWorld.z*.16)+1.17*sin(guardianWorld.x*.57);
      float encounterEdge=.85*sin(guardianWorld.x*.51+guardianWorld.z*.16)+.42*sin(guardianWorld.x*1.19);
      float edge=mix(encounterEdge,openEdge,guardianCloudFade.z);
      float footFade=smoothstep(guardianCloudFade.x,guardianCloudFade.y,guardianWorld.y+edge);
      // At the gate the shared cloud pass supplies the visible occlusion.
      // Keep the lower geometry behind it, fading only the very base.
      float submerged=smoothstep(guardianCloudFade.x-6.,guardianCloudFade.x+8.,guardianWorld.y);
      diffuseColor.a*=mix(footFade,submerged,guardianMistApproach);
      if(diffuseColor.a<.01)discard;
    `).replace('#include <metalnessmap_fragment>',`
      // The GLBs pack roughness and metalness into G and B of the same map.
      float metalnessFactor=metalness*texelRoughness.b;
      float metal=smoothstep(.19,.80,metalnessFactor);
      float pigment=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      // The four scans share a material across face, crown and beard. Work
      // relative to the sculpted eye line, before the gold colour treatment.
      vec2 cheek=(guardianFace.xy+vec2(0.,.011))/vec2(.089,.072);
      float portrait=(1.-smoothstep(.73,1.10,length(cheek)))
        *smoothstep(-.079,-.032,guardianFace.z)*(1.-smoothstep(.045,.085,guardianFace.z))
        *(1.-smoothstep(.032,.056,guardianFace.y))*(1.-smoothstep(.12,.44,metalnessFactor));
      float skin=portrait*smoothstep(.028,.15,pigment)*smoothstep(.02,.14,diffuseColor.r-diffuseColor.b);
      vec3 skinColor=mix(diffuseColor.rgb,pigment*vec3(1.65,.86,.56),.56);
      vec3 richer=max(vec3(0.),mix(vec3(pigment),diffuseColor.rgb,1.28));
      richer*=mix(vec3(1.03,.995,.97),vec3(1.25,1.045,.82),metal);
      diffuseColor.rgb=mix(diffuseColor.rgb,richer,openingPresence);
      roughnessFactor=mix(roughnessFactor,max(.28,roughnessFactor*.86),metal);
    `).replace('#include <opaque_fragment>',`
      // Lift the sun-facing metal contours; keep detail in hair and armour recesses.
      vec3 viewDir=normalize(vViewPosition);
      float facing=clamp(dot(normal,viewDir),0.,1.);
      float warmEdge=pow(1.-facing,2.8)*smoothstep(-.22,.70,
        dot(normal,normalize(mat3(viewMatrix)*vec3(.30,.54,-.78))));
      outgoingLight=mix(outgoingLight,
        max(vec3(0.),(outgoingLight-.125)*1.12+.125)+vec3(.46,.21,.052)*metal*warmEdge,openingPresence);
      vec3 fillDir=normalize(mat3(viewMatrix)*vec3(-.32,.56,.79));
      float wrap=clamp((dot(normal,fillDir)+.55)/1.55,0.,1.);
      if(openingPresence<1.){
        // A broad, warm frontal fill comes up as the gate falls into shade.
        // Keep the colour of the source pigment in skin, robes and metal.
        float arrival=1.-openingPresence;
        vec3 fill=diffuseColor.rgb*(.29+.74*wrap)*vec3(1.06,1.,.92);
        outgoingLight+=arrival*fill/(1.+.45*outgoingLight);
      }
      if(guardianMistApproach>0.){
        // Sharpen reflected sunlight on the rims of the raised gold relief.
        float edgeLight=pow(1.-facing,3.6);
        float glint=pow(max(0.,dot(normal,normalize(mat3(viewMatrix)*vec3(.55,.82,.15)))),34.);
        // Keep the broad light on faces, hands and silk at the gate. Metals
        // reflect the warm front light as well as the cooler cloud deck.
        vec3 gateLight=outgoingLight*mix(.45+.23*wrap,.34,metal);
        gateLight+=metal*vec3(.014,.028,.052)*facing;
        gateLight+=vec3(.045,.107,.20)*edgeLight;
        gateLight+=vec3(1.8,1.15,.64)*metal*(glint+warmEdge);
        gateLight+=vec3(2.46,2.24,2.05)*metal*(glint*glint+edgeLight*warmEdge);
        // A broad reflection and a narrow core follow the sculpted gold as
        // the camera moves. The authored blue enamel and silks keep their hue.
        float gilding=metal*smoothstep(.024,.39,pigment);
        float gold=gilding*smoothstep(.025,.19,diffuseColor.r-diffuseColor.b);
        vec3 reflectionDir=reflect(-viewDir,normal);
        float key=clamp(dot(reflectionDir,normalize(mat3(viewMatrix)*vec3(-.56,.76,.64))),0.,1.);
        float sheen=pow(key,8.);
        gateLight*=mix(vec3(1.),vec3(1.08,.82,.36)*(.48+.62*wrap),gold);
        gateLight+=gold*vec3(1.,.52,.082)*(.035+.40*wrap*wrap*wrap+1.85*sheen);
        gateLight+=gold*vec3(3.2,2.64,1.54)*pow(key,54.);
        // Each halo is a local backlight. Catch it in the relief of the
        // crown and shoulder pieces without washing the whole breastplate.
        vec3 toHalo=normalize(haloDirection);
        float reflectedHalo=max(0.,dot(normal,normalize(toHalo+viewDir)));
        float haloFalloff=1.-smoothstep(.13,.56,length(guardianFace.xy));
        float gleam=pow(reflectedHalo,36.);
        float rim=max(0.,dot(normal,toHalo))*(.25+edgeLight);
        gateLight+=vec3(1.,.61,.29)*haloFalloff*metal*(rim*1.24+gleam*.91);
        gateLight+=vec3(2.32,2.13,1.93)*haloFalloff*metal*gleam*gleam;
        float crown=smoothstep(.02,.10,guardianFace.y);
        gateLight+=vec3(.33,.145,.038)*metal*crown*(.24+wrap*wrap);
        gateLight+=vec3(.34,.14,.035)*haloFalloff*metal*wrap*wrap*smoothstep(.7,.95,reflectedHalo);
        outgoingLight=mix(outgoingLight,gateLight,guardianMistApproach);

        // The warm reflection below the breastplate stays attached to each
        // guardian as it turns, and falls off into the blue vapour underneath.
        vec2 buckle=(guardianFace.xy+vec2(0.,.46))*vec2(7.4,8.6);
        float fire=.36*guardianMistApproach*exp(-dot(buckle,buckle));
        float highlight=pow(max(0.,dot(normal,normalize(mat3(viewMatrix)*vec3(.19,.28,.94)))),24.);
        outgoingLight+=vec3(1.,.239,.074)*fire*(.024+gilding*(.43+2.06*highlight));
        float shadowed=guardianMistApproach*(1.-smoothstep(16.,56.,guardianWorld.y));
        outgoingLight*=mix(vec3(1.),vec3(.78,.83,.91),shadowed);
        outgoingLight+=vec3(.15,.058,.021)*gilding*shadowed*(.025+wrap*wrap);
      }
      // Soft light returned by the clouds reaches under the brows. Roll it
      // off in direct sunlight, and keep the gate's cool atmospheric falloff.
      float faceLight=dot(outgoingLight,vec3(.2126,.7152,.0722));
      float bounce=(.28+.35*facing+.37*wrap)/(1.+2.7*faceLight);
      float faceFill=mix(.48,.62,guardianMistApproach);
      outgoingLight+=skin*skinColor*bounce*faceFill;
      // The parasol shares a mesh with the guardian. Restrict the warm
      // reflected light to the canopy, above and outside his shoulder.
      float canopy=guardianParasol*smoothstep(.23,.29,guardianFace.x)
        *smoothstep(-.081,-.032,guardianFace.y);
      float canopyShade=1.-smoothstep(.08,.43,faceLight);
      vec3 canopyFill=diffuseColor.rgb*(.46+.29*wrap)+vec3(.068,.047,.026);
      outgoingLight+=openingPresence*canopy*canopyShade*canopyFill;
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>',`
      vec3 unfogged=gl_FragColor.rgb;
      #include <fog_fragment>
      float clearAir=smoothstep(guardianCloudFade.x,guardianCloudFade.y+4.,guardianWorld.y);
      float contrast=1.-(1.-.90*openingPresence)*(1.-.62*guardianFlightDetail);
      contrast=mix(contrast,.64,guardianMistApproach);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,unfogged,clearAir*contrast);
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
  const guardianMaterials=[],updateCuts=[];
  const etc2=renderer.extensions.has('WEBGL_compressed_texture_etc');
  const guardianAnisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const detailedGuardians=etc2?new GLTFLoader().register(loadGpuTextures):null;
  const silkTime={value:0};
  const glowGeo=new T.PlaneGeometry(4,4);
  const glowMat=new T.ShaderMaterial({
    uniforms:{arrival:guardianMistApproach},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform float arrival;void main(){
      float d=abs(length(v-.5)*4.-1.);
      if(d>=(arrival>0.?.98:.345))discard;
      float t=atan(v.y-.5,v.x-.5);
      float rays=pow(.5+.5*cos(51.*t+1.42*sin(t*16.)),4.);
      float a=(.27+.35*rays)*exp(-7.*d)+.56*exp(-42.*d);
      float sparks=pow(.5+.5*cos(97.*t+sin(t*43.)*3.),8.);
      float fleck=pow(.5+.5*sin(t*134.+2.*sin(t*61.)+d*27.),14.);
      float corona=(.12+.39*rays+1.23*sparks)*exp(-13.*d)+.42*exp(-66.*d)
        +3.95*fleck*exp(-50.*abs(d-.067-.039*sin(t*33.)));
      a=mix(a,corona,arrival);
      float haze=arrival*.045*exp(-4.2*d*d)*(1.-smoothstep(.61,.98,d));
      gl_FragColor=vec4(2.65,1.06,.43,a*(1.-smoothstep(.19,.345,d))+haze);
      #include <colorspace_fragment>
    }`
  });
  const slots=[
    {file:'heavenly-king.glb',eyes:[-.001,.714,.035],faceYaw:0},
    // Upper surface of the red king's inward pauldron in model coordinates.
    {file:'heavenly-king-2.glb',eyes:[-.007,.734,.076],faceYaw:1,shoulder:[.3133,.5817,.0331]},
    {file:'heavenly-king-3.glb',eyes:[.023,.723,.029],faceYaw:33},
    {file:'heavenly-king-4.glb',eyes:[0,.689,.023],faceYaw:-2}
  ].map(({file,eyes,faceYaw,shoulder},index)=>{
    const slot=new T.Group();
    const gaze=new T.Group();
    const launchPoint=shoulder?new T.Object3D():null;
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
    let pending,failed=false;
    function load(){
      if(pending)return pending;
      failed=false;
      const url=new URL('./assets/'+file,document.baseURI);
      const request=loadGuardianModel(loader,detailedGuardians,url);
      pending=request.then(({scene:model})=>{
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
        if(launchPoint){
          launchPoint.position.fromArray(shoulder);
          model.add(launchPoint);
        }
        const angle=T.MathUtils.degToRad(faceYaw);
        const face={
          origin:new T.Vector3().fromArray(eyes),
          yaw:new T.Vector2(Math.cos(angle),Math.sin(angle)),
          relief:Number(Boolean(model.userData.guardianFaceRelief)),
          parasol:Number(index===3)
        };
        const surfaces=[];
        model.traverse(part=>{
          if(!part.isMesh)return;
          const material=part.material;
          surfaces.push(part);
          guardianMaterials.push(material);
          for(const map of [material.map,material.normalMap]){
            if(map)map.anisotropy=guardianAnisotropy;
          }
          material.envMap=reflection;
          material.envMapIntensity=1.08;
          material.emissive.setHex(0xffeddb);
          material.emissiveIntensity=.074;
          material.transparent=true;
          material.forceSinglePass=true;
          material.onBeforeCompile=shader=>fadeGuardianIntoClouds(shader,fade,face);
        });
        for(const part of surfaces){
          const cut=splitGuardian(part,fade,guardianMistApproach,guardianDepth(fade));
          if(cut)updateCuts.push(cut);
        }
        gaze.add(model);
        slot.add(gaze);
        return true;
      }).catch(error=>{
        failed=true;pending=null;
        console.warn('天王模型载入失败',file,error);
        return false;
      });
      return pending;
    }
    load();
    return {slot,placement,fade,gaze,sashes,launchPoint,load,get failed(){return failed},restYaw:T.MathUtils.degToRad(faceYaw)};
  });
  const launchSlot=slots.find(({launchPoint})=>launchPoint);
  const portraitFade=new T.Vector3();
  const highFlight=distance=>T.MathUtils.smoothstep(distance,.12,5.5)*(1-T.MathUtils.smoothstep(distance,31,62));
  function positionGuardians(approach,distance){
    const flight=highFlight(distance);
    const pocketFit=T.MathUtils.lerp(.79,1,T.MathUtils.smoothstep(camera.aspect,.52,1.36));
    const spacing=Math.min(1,camera.aspect/1.74)*pocketFit;
    const scale=Math.min(1,camera.aspect/1.45);
    const wide=T.MathUtils.smoothstep(camera.aspect,.64,1.56);
    const wideShot=(1-approach)*wide;
    const narrowFlight=(1-T.MathUtils.smoothstep(camera.aspect,.55,1.0))*
      T.MathUtils.smoothstep(distance,10,24);
    for(const [index,{slot,placement:{x,y,z,height},fade,sashes}] of slots.entries()){
      const outer=index===0||index===3;
      const floor=T.MathUtils.lerp(28,y,scale)+wideShot*(outer?30:26)+(1-wide)*(1-approach)*14;
      const stagedScale=scale*T.MathUtils.lerp(1,outer?.69:.66,wideShot);
      const spread=1+wideShot*(outer?.58:.72);
      const footFade=T.MathUtils.lerp(.025,.30,wideShot);
      const kneeFade=T.MathUtils.lerp(.28,.55,wideShot);
      fade.value.set(floor+height*footFade*stagedScale,floor+height*kneeFade*stagedScale,wideShot);
      const portrait=(1-wide)*(1-approach);
      const portraitSpread=portrait*(1-.85*narrowFlight);
      slot.position.set(T.MathUtils.lerp(x*spacing*spread+wideShot*6.,x*1.56+6.,portraitSpread),
        T.MathUtils.lerp(floor,y+(outer?30:26),portrait),z);
      slot.scale.setScalar(T.MathUtils.lerp(stagedScale,outer?.69:.66,portrait));
      if(portrait>0){
        portraitFade.set(slot.position.y+height*.30*slot.scale.x,slot.position.y+height*.55*slot.scale.x,1);
        fade.value.lerp(portraitFade,portrait);
      }
      if(flight>0){
        // Bring the four crowns together on the horizon. Each keeps its
        // native proportions and cloud occlusion at the reduced scale.
        const k=(.24+.0036*distance)*Math.min(1,camera.aspect/.98);
        slot.position.x=T.MathUtils.lerp(slot.position.x,(x-4)*k*.94,flight);
        slot.position.y=T.MathUtils.lerp(slot.position.y,-10.+.18*distance,flight);
        slot.scale.setScalar(T.MathUtils.lerp(slot.scale.x,k,flight));
        portraitFade.set(slot.position.y+height*slot.scale.x*.34,slot.position.y+height*slot.scale.x*.68,1);
        fade.value.lerp(portraitFade,flight);
      }
      const emphasis=1+.055*(1-approach);
      slot.position.y-=height*slot.scale.y*.53*(emphasis-1);
      slot.scale.multiplyScalar(emphasis);
      sashes.scale.setScalar(1-T.MathUtils.smoothstep(approach,.05,.65));
      sashes.visible=sashes.scale.x>.001;
    }
  }
  let guardianDistance=0;
  function resize(){
    backdrop.resize(camera.aspect);
    army.resize(canvas.clientHeight);
    positionGuardians(T.MathUtils.smoothstep(guardianDistance,26,73),guardianDistance);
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
  function update(time,distance,intro,trackGaze=true,weather=null){
    silkTime.value=time;
    const approach=confrontation(distance);
    const flight=highFlight(distance);
    openingPresence.value=(1-approach)*(1.-.46*flight);
    guardianMistApproach.value=T.MathUtils.smoothstep(distance,46,70);
    guardianFlightDetail.value=(1-flight)*T.MathUtils.smoothstep(distance,16,32)*
      (1-T.MathUtils.smoothstep(distance,65,encounterDistance));
    route.position.z=distance;
    if(guardianDistance!==distance){
      guardianDistance=distance;
      positionGuardians(T.MathUtils.smoothstep(distance,26,73),distance);
    }
    const sky=weather?.sky,air=weather?.air;
    // In the duel the guardians occupy the far skyline. Place the arch on
    // the bank in front of them, with its foot below the drifting mist.
    const reveal=sky?sky.w*(.44+.25*Math.sin(.91*time)+.35*air.y):0;
    gate.renderOrder=reveal>.005?2:0;
    if(reveal>.005){
      gate.position.set(13,18,-118);
      gate.scale.setScalar(.31);
    }else{
      gate.position.copy(gateOrigin);
      gate.scale.setScalar(1);
    }
    fadeGate(Math.max(reveal,T.MathUtils.smoothstep(distance,36,65)*(1-approach)));
    // Stop the volume march at the returning arch. Otherwise the distant
    // bank behind the translucent stone is composited over the whole gate.
    if(reveal>.15){
      for(const piece of gate.children)if(piece.material.blending===T.NormalBlending)piece.material.depthWrite=true;
    }
    scene.fog.color.copy(stormFog).lerp(closeFog,approach);
    scene.fog.density=T.MathUtils.lerp(.00265,.0020,approach);
    rimLight.intensity=T.MathUtils.lerp(3.05,4.32,approach);
    if(sky&&sky.x+sky.y>.001){
      rimLight.intensity*=1-.20*sky.y-.26*sky.z+.57*air.x;
      rimLight.color.setRGB(1-.62*sky.z+.62*air.x,.527+.18*sky.z,.188+.81*sky.z-.77*air.x);
    }else rimLight.color.setHex(0xffc078);
    for(const material of guardianMaterials)material.envMapIntensity=T.MathUtils.lerp(1.12,1.03,approach);
    army.update(time,distance);
    army.group.position.y=-40*flight;
    if(intro)controls.update();
    backdrop.update(distance,flight,intro);
    cloudSurface.update(time,distance,intro);
    cloudSurface.mesh.material.uniforms.opacity.value*=1.-flight;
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
    if(updateCuts.length){
      route.updateWorldMatrix(true,true);
      for(const updateCut of updateCuts)updateCut();
    }
  }
  function leave(){
    controls.enabled=false;
    debugPanel?.remove();
    for(const {bone,rest} of joints)bone.rotation.copy(rest);
  }
  return {bind,update,leave,resize,cloudPlate:backdrop.plate,
    get launchPoint(){return launchSlot.launchPoint.parent?launchSlot.launchPoint:null},
    get launchPointFailed(){return launchSlot.failed},
    prepareLaunchPoint(){return launchSlot.load()},
    get opponents(){return slots.map(({slot})=>slot);}
  };
}

async function loadGuardianModel(loader,detailedLoader,url){
  if(detailedLoader){
    try{
      const detailed=await fetchGuardian(detailedLoader,new URL(url.href+'.gz'));
      let valid=true;
      detailed.scene.traverse(part=>{
        if(!part.isMesh)return;
        const {map,normalMap,metalnessMap}=part.material;
        valid&&=[map,normalMap,metalnessMap].every(texture=>texture?.isCompressedTexture);
      });
      if(valid)return detailed;
      disposeOpeningMeshes(detailed.scene);
    }catch(error){
      console.info('天王启用兼容贴图',url.pathname,error);
    }
  }
  return fetchGuardian(loader,url);
}

async function fetchGuardian(loader,url){
  const network=new AbortController();
  const timer=setTimeout(()=>network.abort(),20000);
  let buffer;
  try{
    buffer=await fetchGlbBuffer(url,network.signal);
  }finally{
    clearTimeout(timer);
  }
  return loader.parseAsync(buffer,new URL('.',url).href);
}
