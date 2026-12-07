import * as T from 'three';
import {shelfMap,sampleShelfGLSL} from './army-terraces.js';
import {makeCloudDensityTexture} from './cloud-density.js';
import {makeMidCloudParticles} from './mid-cloud-particles.js';
import {foregroundCloudGLSL,loadForegroundCloud} from './foreground-clouds.js';

export const cloudQuality=Object.freeze({
  low:Object.freeze({scale:.25,steps:32,particles:36,maxPixels:210000}),
  medium:Object.freeze({scale:.60,steps:54,particles:76,maxPixels:530000}),
  high:Object.freeze({scale:.67,steps:72,particles:96,maxPixels:760000})
});

const screenVertex=`varying vec2 coord;
  void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const volumeFragment=`
  precision highp sampler3D;
  varying vec2 coord;
  uniform sampler3D densityMap;
  uniform sampler2D depthMap,armyShelves,wakeMap;
  uniform mat4 invProj,camWorld;
  uniform float travel,wind,stepCount;
  uniform vec3 sunDirection;
  uniform bool highQuality,terrainReady;
  ${sampleShelfGLSL}
  ${foregroundCloudGLSL}

  vec2 intersectBox(vec3 eye,vec3 dir) {
    vec3 safeDir=mix(vec3(-1.),vec3(1.),step(vec3(0.),dir))*max(abs(dir),vec3(.00004));
    vec3 a=(vec3(-115.,-20.,-204.)-eye)/safeDir;
    vec3 b=(vec3(115.,34.,29.)-eye)/safeDir;
    vec3 lo=min(a,b),hi=max(a,b);
    return vec2(max(max(lo.x,lo.y),lo.z),min(min(hi.x,hi.y),hi.z));
  }

  float bank(vec3 p,vec3 center,vec3 radii) {
    vec3 q=(p-center)/radii;
    return max(0.,1.-dot(q,q));
  }

  vec3 cloudFooting(vec3 p) {
    return terrainReady?shelfAt(p.x,-p.z):vec3(0.);
  }

  float foregroundReplacement(vec3 p) {
    float along=-p.z;
    float width=1.-smoothstep(27.,58.,abs(p.x));
    return foregroundStrength*width*smoothstep(-30.,-11.,along)*(1.-smoothstep(19.,47.,along));
  }

  float sampleDensity(vec3 p, vec3 footing, bool viewRay, bool detailShadow) {
    float along=-p.z;
    float encounter=smoothstep(55.,77.,along);
    float wings=smoothstep(9.,27.,abs(p.x));
    float floorHeight=-6.9+along*.105+wings*2.6;
    float arrivalOffset=(along-77.)/7.;
    floorHeight=mix(floorHeight,15.05+2.0*exp(-arrivalOffset*arrivalOffset)+wings*7.,encounter);
    float footprint=footing.y*(1.-smoothstep(46.,77.,along));
    floorHeight=mix(floorHeight,footing.x-3.8,footprint);
    floorHeight-=5.5*smoothstep(12.,39.,along)*(1.-smoothstep(38.,67.,travel));

    // Broad overlapping shapes constrain the density without imposing a
    // spherical visible edge. The finer Worley field erodes that boundary.
    float crossWind=wind*.27;
    vec3 advected=p-vec3(crossWind,wind*.046,wind*.078);
    vec3 noiseUV=advected*vec3(.021,.036,.023);
    vec2 low=texture(densityMap,noiseUV).rg;
    float landscape=(low.x-.49)*8.8+(low.y-.43)*5.9;
    float top=floorHeight+mix(landscape,clamp(landscape,-1.65,2.45),footprint);
    float clearingOffset=(along-76.)/12.;
    float clearing=encounter*(1.-smoothstep(8.,32.,abs(p.x)))*exp(-clearingOffset*clearingOffset);
    top=mix(top,16.75+(low.x-.50)*2.0,clearing);
    float shelf=(top-p.y)*.23+.12;

    vec3 shaped=p+vec3((low.y-.43)*5.5,(low.x-.50)*3.5,(low.y-.43)*7.6);
    float bankDepth=-shaped.z;
    float m=0.;
    if(bankDepth<41.){
      m=max(m,bank(shaped,vec3(-11.,-3.15,-1.),vec3(20.,5.2,20.)));
      m=max(m,bank(shaped,vec3(15.,-2.5,-12.),vec3(23.,5.8,17.)));
      m=max(m,bank(shaped,vec3(-15.,3.4,-27.),vec3(14.,4.2,14.)));
    }
    if(bankDepth>27.8&&bankDepth<52.4){
      m=max(m,bank(shaped,vec3(-5.,5.8,-36.5),vec3(8.6,4.5,8.7)));
      m=max(m,bank(shaped,vec3(14.,7.4,-43.),vec3(9.5,4.6,9.4)));
    }
    if(bankDepth>44.&&bankDepth<92.){
      m=max(m,bank(shaped,vec3(20.,14.,-59.),vec3(16.,6.1,15.)));
      m=max(m,bank(shaped,vec3(-21.,15.,-70.),vec3(16.,7.5,16.)));
      m=max(m,bank(shaped,vec3(-4.5,14.8,-76.),vec3(14.,3.3,13.3)));
      m=max(m,bank(shaped,vec3(12.8,15.0,-81.),vec3(16.,3.5,11.)));
    }
    float wake=0.;
    float since=travel-along;
    if(viewRay&&since>.08&&since<8.5&&along>=0.&&travel<73.){
      vec4 path=texture2D(wakeMap,vec2((along+.5)/96.,.5));
      vec2 feet=path.rg*48.-vec2(24.,8.);
      vec2 offset=p.xy-feet;
      offset.y+=.18+since*.14;
      offset.x-=.11*since;
      float trailing=exp(-dot(offset,offset)/(.11+since*.14));
      wake=path.a*trailing*smoothstep(.05,.75,since)*(1.-smoothstep(2.8,8.5,since));
    }
    if(m<.006&&shelf<-.33&&wake<.012)return 0.;
    // Ease density over metres of cloud rather than a thin binary shell.
    float largeShape=max(shelf,m*.96-.29);
    float eroded=largeShape+(low.x-.55)*.53+(low.y-.48)*.47;
    // Fine erosion affects the visible surface and nearby shadows. At longer
    // light distances the broader field is enough to estimate occlusion.
    if(viewRay||detailShadow){
      vec2 detail=texture(densityMap,noiseUV*2.85+vec3(low.y*.19,.27,.63)).rg;
      eroded+=(detail.x-.53)*.47+(detail.y-.43)*.37;
    }
    // The eroded surface has a short, soft falloff into a much denser core.
    float envelope=smoothstep(-.10,.88,eroded);
    float density=envelope*(.13+.48*max(0.,eroded))+.17*smoothstep(.9,2.4,shelf);
    // The banks stand to either side of the flight line; keep the centre
    // translucent at the height of the rings.
    float lane=1.-smoothstep(2.5,14.,abs(p.x));
    float flyHeight=3.+14.5*smoothstep(7.,78.,along);
    density*=1.-.73*lane*smoothstep(flyHeight-6.,flyHeight+1.,p.y);
    density*=smoothstep(-20.,-13.,p.y)*(1.-smoothstep(101.,113.,abs(p.x)));
    density*=1.-foregroundReplacement(p);
    return max(density,.37*wake);
  }

  float shadowDensity(vec3 p,bool detail) {
    return sampleDensity(p,cloudFooting(p),false,detail);
  }

  void main(){
    float depth=texture2D(depthMap,coord).r;
    vec4 end=invProj*vec4(coord*2.-1.,depth*2.-1.,1.);
    vec3 viewEnd=end.xyz/end.w;
    vec3 dir=mat3(camWorld)*normalize(viewEnd);
    vec3 eye=camWorld[3].xyz-vec3(0.,0.,travel);
    vec2 interval=intersectBox(eye,dir);
    float start=max(0.,interval.x);
    float rayEnd=min(interval.y,123.);
    float hit=min(length(viewEnd),rayEnd);
    if(hit<=start)discard;
    float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
    float flightDeck=smoothstep(5.,24.,travel)*(1.-smoothstep(56.,78.,travel));
    float extinction=terrainReady?mix(.44,.065,flightDeck)*smoothstep(4.,29.,travel):.65;
    float forwardLight=.60+.40*pow(max(0.,dot(dir,sunDirection)),3.1);
    float daylight=1.-smoothstep(34.,62.,travel);


    ForegroundRay left=foregroundRay(eye,dir,foregroundOrigins[0],vec3(1.47,1.45,1.72),.22,hit);
    ForegroundRay right=foregroundRay(eye,dir,foregroundOrigins[1],vec3(1.78,1.64,1.58),-.36,hit);
    bool foregroundVisible=foregroundStrength>0.&&(left.bounds.y>left.bounds.x||right.bounds.y>right.bounds.x);
    float remain=1.;
    vec3 rgb=vec3(0.);
    for(int i=0;i<72;i++){
      if(float(i)>=stepCount||remain<.025)break;
      float u=float(i)/stepCount,v=(float(i)+1.)/stepCount;
      // Keep the sample lattice fixed when closer opaque geometry clips
      // the ray. This preserves the same cloud density on both sides of its edge.
      float a=mix(start,rayEnd,u*(.24+.76*u));
      if(a>=hit)break;
      float b=min(hit,mix(start,rayEnd,v*(.24+.76*v)));
      if(foregroundVisible){
        marchForeground(a,b,left,right,rgb,remain);
        if(remain<.025)break;
      }
      float sampleDepth=mix(a,b,.48+.04*jitter);
      vec3 p=eye+dir*sampleDepth;
      if(p.y>34.||p.y<-20.)continue;
      vec3 footing=cloudFooting(p);
      float density=sampleDensity(p,footing,true,false)*(1.-smoothstep(63.,123.,sampleDepth));
      // Behind the wisps lies the continuous distant sea. Only integrate
      // local mist here; otherwise the same distant banks become an opaque wall.
      density*=mix(1.,1.-smoothstep(10.,48.,sampleDepth),flightDeck);
      if(density<.012)continue;
      float nearLight=shadowDensity(p+sunDirection*2.4,true);
      float farLight=shadowDensity(p+sunDirection*7.,false);
      float tau=.35*density+2.5*nearLight+3.1*farLight;
      float direct=exp(-tau);
      float scattered=exp(-.28*tau);
      float body=texture(densityMap,p*.037+vec3(.2,.37,.41)).g;
      float slope=clamp(.48+1.4*(density-nearLight),.04,1.);
      vec3 ambient=mix(vec3(.079,.107,.16),vec3(.26,.33,.42),scattered);
      ambient*=.77+.21*slope+.25*body;
      vec3 color=ambient+mix(vec3(.32,.36,.41),vec3(1.05,.77,.50),daylight)
                         *(.15*scattered+.85*direct)*(.36+.64*slope)*forwardLight;
      color*=mix(.76,1.,daylight);
      if(terrainReady){
        float heightAboveFooting=p.y-footing.x+.4;
        float dark=footing.z*exp(-1.1*heightAboveFooting*heightAboveFooting);
        color*=1.-mix(.43,.25,daylight)*dark;
      }
      float local=1.+.24*bank(p,vec3(2.,8.8,-37.),vec3(12.,6.4,13.4));
      float opacity=1.-exp(-density*(b-a)*extinction*local);
      rgb+=color*opacity*remain;
      remain*=1.-opacity;
    }
    if(remain>.997)discard;
    gl_FragColor=vec4(rgb,1.-remain);
  }`;

const compositeFragment=`
  varying vec2 coord;
  uniform sampler2D sceneMap,cloudMap,depthMap;
  uniform vec2 nearFar,targetSize;
  float eyeDepth(vec2 uv){
    float d=texture2D(depthMap,uv).r;
    return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));
  }
  void main(){
    float surface=eyeDepth(coord);
    vec2 pixel=coord*targetSize-.5,base=floor(pixel),frac=fract(pixel);
    vec4 clouds=vec4(0.);
    float mass=0.;
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){
      vec2 corner=vec2(x,y),uv=(base+corner+.5)/targetSize;
      vec2 f=mix(1.-frac,frac,corner);
      float crossEdge=abs(eyeDepth(uv)-surface)/max(surface,.5);
      // Keep some coverage when all four samples miss a thin silhouette.
      float depthWeight=1.+32.*crossEdge;
      float depthWeightSquared=depthWeight*depthWeight;
      float w=f.x*f.y/(depthWeightSquared*depthWeightSquared);
      clouds+=texture2D(cloudMap,uv)*w;
      mass+=w;
    }
    clouds/=mass;
    vec3 background=texture2D(sceneMap,coord).rgb;
    gl_FragColor=vec4(background*(1.-clouds.a)+clouds.rgb,1.);
    #include <colorspace_fragment>
  }`;

export function createCloudRenderer(renderer,{terrain=false,middle=true,foreground=false}={}){
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  depth.minFilter=depth.magFilter=T.NearestFilter;
  const beauty=new T.WebGLRenderTarget(1,1,{depthTexture:depth});
  beauty.texture.name='Opaque Scene and Geometry Depth';
  beauty.texture.colorSpace=T.SRGBColorSpace;
  const clouds=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  clouds.texture.name='Cloud Scattering';
  clouds.texture.minFilter=clouds.texture.magFilter=T.NearestFilter;
  const bufferSize=new T.Vector2();
  const common={
    depthMap:{value:depth},targetSize:{value:new T.Vector2(1,1)},nearFar:{value:new T.Vector2()},
    wind:{value:0},travel:{value:0}
  };
  const wakeBytes=new Uint8Array(96*4);
  const wakeMap=new T.DataTexture(wakeBytes,96,1);
  wakeMap.minFilter=wakeMap.magFilter=T.LinearFilter;
  wakeMap.needsUpdate=true;
  let previousDistance=-1,previousX=0,previousY=0;
  function emit(distance,feet){
    if(!feet||distance<previousDistance){
      wakeBytes.fill(0);
      wakeMap.needsUpdate=true;
      previousDistance=-1;
    }
    if(!feet)return;
    const end=Math.min(95,Math.floor(distance));
    for(let i=Math.max(0,Math.ceil(previousDistance));i<=end;i++){
      const t=previousDistance<0?1:T.MathUtils.clamp((i-previousDistance)/Math.max(.001,distance-previousDistance),0,1);
      wakeBytes[i*4]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(previousX,feet.x,t)+24)/48,0,1)*255);
      wakeBytes[i*4+1]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(previousY,feet.y,t)+8)/48,0,1)*255);
      wakeBytes[i*4+3]=255;
      wakeMap.needsUpdate=true;
    }
    previousDistance=distance;previousX=feet.x;previousY=feet.y;
  }
  const uniforms={
    ...common,wakeMap:{value:wakeMap},densityMap:{value:makeCloudDensityTexture()},armyShelves:{value:shelfMap},
    invProj:{value:new T.Matrix4()},camWorld:{value:new T.Matrix4()},stepCount:{value:cloudQuality.medium.steps},
    highQuality:{value:false},terrainReady:{value:false},
    foregroundMap:{value:null},foregroundStrength:{value:0},foregroundStep:{value:.28},
    foregroundOrigins:{value:[new T.Vector3(),new T.Vector3()]},
    sunDirection:{value:new T.Vector3(.13,.55,-.83).normalize()}
  };
  if(foreground){
    loadForegroundCloud().then(texture=>{uniforms.foregroundMap.value=texture;})
      .catch(error=>console.warn('近景云加载失败',error));
  }
  const volumeMaterial=new T.ShaderMaterial({
    uniforms,vertexShader:screenVertex,fragmentShader:volumeFragment,depthTest:false,depthWrite:false,
    transparent:true,premultipliedAlpha:true
  });
  const compositeMaterial=new T.ShaderMaterial({
    uniforms:{...common,sceneMap:{value:beauty.texture},cloudMap:{value:clouds.texture}},
    vertexShader:screenVertex,fragmentShader:compositeFragment,depthTest:false,depthWrite:false
  });
  const screen=new T.Scene(),particleScene=new T.Scene(),flatCamera=new T.Camera();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),volumeMaterial);
  quad.frustumCulled=false;
  screen.add(quad);
  const particles=middle?makeMidCloudParticles(common):null;
  if(particles)particleScene.add(particles.mesh);
  const lastClear=new T.Color();
  let qualityName='medium',quality=cloudQuality.medium;
  function setQuality(name){
    if(!Object.hasOwn(cloudQuality,name))return false;
    qualityName=name;quality=cloudQuality[name];
    uniforms.stepCount.value=quality.steps;
    uniforms.highQuality.value=name==='high';
    uniforms.foregroundStep.value={low:.43,medium:.28,high:.22}[name];
    return true;
  }
  function render(scene,camera,distance,time){
    renderer.getDrawingBufferSize(bufferSize);
    if(beauty.width!==bufferSize.x||beauty.height!==bufferSize.y)beauty.setSize(bufferSize.x,bufferSize.y);
    const scale=Math.min(quality.scale,Math.sqrt(quality.maxPixels/(bufferSize.x*bufferSize.y)));
    const w=Math.max(1,Math.floor(scale*bufferSize.x)),h=Math.max(1,Math.floor(scale*bufferSize.y));
    if(clouds.width!==w||clouds.height!==h)clouds.setSize(w,h);
    common.targetSize.value.set(w,h);
    common.nearFar.value.set(camera.near,camera.far);
    common.travel.value=distance;
    common.wind.value=time;
    uniforms.terrainReady.value=terrain;
    uniforms.foregroundStrength.value=uniforms.foregroundMap.value?1-T.MathUtils.smoothstep(distance,24,39):0;
    if(uniforms.foregroundStrength.value>0){
      const fit=T.MathUtils.lerp(.6,1,T.MathUtils.smoothstep(camera.aspect,.55,1.65));
      const drift=.30*Math.sin(time*.10);
      const [left,right]=uniforms.foregroundOrigins.value;
      left.set(-23.5*fit+drift,-9.6,-10.9);
      right.set(25.8*fit+drift,-9.1,-8.3);
    }
    const previousTarget=renderer.getRenderTarget();
    const autoClear=renderer.autoClear;
    const alpha=renderer.getClearAlpha();
    renderer.getClearColor(lastClear);
    renderer.autoClear=true;
    renderer.setRenderTarget(beauty);
    renderer.render(scene,camera);
    uniforms.invProj.value.copy(camera.projectionMatrixInverse);
    uniforms.camWorld.value.copy(camera.matrixWorld);
    renderer.autoClear=false;
    renderer.setRenderTarget(clouds);
    renderer.setClearColor(0,0);
    renderer.clear(true,false,false);
    if(particles){
      particles.update(camera,distance,quality);
      if(particles.mesh.count)renderer.render(particleScene,camera);
    }
    quad.material=volumeMaterial;
    if(!terrain||distance>4.)renderer.render(screen,flatCamera);
    renderer.setRenderTarget(previousTarget);
    quad.material=compositeMaterial;
    renderer.render(screen,flatCamera);
    renderer.setClearColor(lastClear,alpha);
    renderer.autoClear=autoClear;
  }
  function stats(){
    return {quality:qualityName,steps:quality.steps,width:clouds.width,height:clouds.height,
      particles:particles?.mesh.count??0,deviceWidth:beauty.width,deviceHeight:beauty.height};
  }
  return {render,setQuality,stats,emit};
}
