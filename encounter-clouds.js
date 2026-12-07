// Camera rays stop at the actual mesh depth, including boots and armor.
// The scattering integral is evaluated at reduced resolution. Four depth-aware
// taps prevent the low-resolution fog from leaking across the figure outlines.
import * as T from 'three';
import {shelfMap,sampleShelfGLSL} from './army-terraces.js';

function noiseVolume(){
  const n=64, values=new Uint8Array(n*n*n*2);
  let seed=31241;
  const fade=x=>x*x*(3-2*x);
  const sum=new Float32Array(n*n*n);
  for(const [cells,weight] of [[4,.52],[8,.27],[16,.14],[32,.07]]){
    const grid=Float32Array.from({length:cells**3},()=>{
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;
    });
    const sample=(x,y,z)=>grid[(x%cells)+cells*((y%cells)+cells*(z%cells))];
    for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const q=[x*cells/n,y*cells/n,z*cells/n], [i,j,k]=q.map(Math.floor);
      const [a,b,c]=q.map(v=>fade(v%1));
      let value=0;
      for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)
        value+=sample(i+dx,j+dy,k+dz)*(dx?a:1-a)*(dy?b:1-b)*(dz?c:1-c);
      sum[x+n*(y+n*z)]+=weight*value;
    }
  }
  // A periodic cellular field erodes gaps between lobes. It stays independent
  // of the smoother advection field in R, including across tile boundaries.
  const cell=8, points=new Float32Array(cell**3*3);
  for(let i=0;i<points.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;points[i]=.1+.8*seed/4294967296;}
  for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const fx=x*cell/n,fy=y*cell/n,fz=z*cell/n;
    let shortest=2;
    for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++)for(let h=-1;h<=1;h++){
      const a=(fx|0)+h,b=(fy|0)+j,c=(fz|0)+k;
      const id=3*((a&7)+8*((b&7)+8*(c&7)));
      const dx=fx-a-points[id],dy=fy-b-points[id+1],dz=fz-c-points[id+2];
      shortest=Math.min(shortest,dx*dx+dy*dy+dz*dz);
    }
    const i=x+n*(y+n*z);values[2*i]=Math.round(255*sum[i]);
    values[2*i+1]=Math.round(255*Math.max(0,1-Math.sqrt(shortest)));
  }
  const tex=new T.Data3DTexture(values,n,n,n);
  tex.format=T.RGFormat;tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;tex.needsUpdate=true;
  return tex;
}
const vertexShader='varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}';
export function createEncounterClouds(renderer,cloudLight){
  const depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  const beauty=new T.WebGLRenderTarget(1,1,{depthTexture:depth,samples:Math.min(4,renderer.capabilities.maxSamples)});
  beauty.texture.colorSpace=T.SRGBColorSpace;
  const vapor=new T.WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const viewport=new T.Vector2(),view=new T.Camera(),screen=new T.Scene();
  const trailData=new Uint8Array(96*4),trail=new T.DataTexture(trailData,96,1);
  trail.minFilter=trail.magFilter=T.LinearFilter;trail.needsUpdate=true;
  let lastDistance=-1,lastX=0,lastY=0;
  function emit(distance,feet){
    if(!feet || distance<lastDistance){lastDistance=-1;}
    if(!feet)return;
    const start=Math.max(0,Math.ceil(lastDistance)),end=Math.min(95,Math.floor(distance));
    for(let i=start;i<=end;i++){
      const t=lastDistance<0?1:T.MathUtils.clamp((i-lastDistance)/Math.max(.001,distance-lastDistance),0,1);
      trailData[i*4]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(lastX,feet.x,t)+24)/48,0,1)*255);
      trailData[i*4+1]=Math.round(T.MathUtils.clamp((T.MathUtils.lerp(lastY,feet.y,t)+8)/48,0,1)*255);
      trailData[i*4+3]=255;
    }
    if(start<=end)trail.needsUpdate=true;
    lastDistance=distance;lastX=feet.x;lastY=feet.y;
  }
  const uniforms={ armyShelves:{value:shelfMap},wakeMap:{value:trail},illuminationMap:cloudLight, depthMap:{value:depth}, noiseMap:{value:noiseVolume()},invProj:{value:new T.Matrix4()},
    camWorld:{value:new T.Matrix4()}, wind:{value:0}, travel:{value:0} };
  const clouds=new T.ShaderMaterial({vertexShader,depthTest:false,depthWrite:false,uniforms,
    fragmentShader:`precision highp sampler3D;
    varying vec2 coord;uniform sampler3D noiseMap;uniform sampler2D depthMap,illuminationMap,wakeMap,armyShelves;
    ${sampleShelfGLSL}
    uniform mat4 invProj,camWorld;uniform float wind,travel;
    float density(vec3 p){
      float along=78.-p.z;
      float close=smoothstep(53.,81.,along), farBank=smoothstep(10.,110.,-p.z);
      float flank=smoothstep(8.,35.,abs(p.x));
      // Fixed folds in the cloud sea: a low flight lane, raised shelves under
      // each army wing, a bank behind the hero, and an opening below the kings.
      float ground=-6.+.17*along+flank*(2.9+2.1*sin(along*.156+p.x*.052));
      float arena=16.25+farBank*17.5-4.*exp(-pow((p.z+22.)/16.,2.));
      arena+=1.18*exp(-pow((p.z-1.8)/4.2,2.));
      float base=mix(ground,arena,close);
      float size=mix(2.1,1.,close)+3.4*farBank;
      float shear=.11+.09*smoothstep(-2.,3.,(p.y-base)/size);
      vec3 q=(p+vec3(-wind*shear,-wind*.026,wind*.043))*vec3(.020,.034,.020);
      // Deep banks have broad folds; small eddies are concentrated near the viewer.
      q.x*=mix(1.,.48,farBank);q.z=p.z<0.?q.z*.49:q.z;
      vec2 large=texture(noiseMap,q*.54).rg;
      vec3 warp=vec3(large.x,large.y,large.x-large.y)*.16;
      vec2 n=texture(noiseMap,q+warp).rg;
      vec2 edge=texture(noiseMap,q*3.18+warp*2.+vec3(.17,-wind*.0007,.63)).rg;
      float crest=(large.x-.5)*6.+(n.x-.5)*4.8+(n.y-.42)*2.35+(edge.y-.42)*.64;
      float crown=base+size*crest;
      // A low lip ahead of the landing and a wisp curling past the boots.
      float lip=exp(-pow((p.z-1.25)/2.65,2.)-pow((p.x+1.2)/8.4,2.));
      crown=mix(crown,17.52+.50*(n.y-.4)+.68*(edge.x-.5),lip*.95);
      vec3 shelf=shelfAt(p.x,along);
      float formation=1.-smoothstep(34.,70.,travel);
      float wing=shelf.y*formation;
      float billow=(n.x-.5)*3.15+(n.y-.41)*1.82+(edge.y-.40)*.81;
      billow=mix(billow,.54+billow*.65,smoothstep(.09,.65,shelf.z));
      crown=mix(crown,shelf.x+.37+billow*1.04,wing);
      size=mix(size,1.28,wing);
      float h=(crown-p.y)/size;
      float rho=smoothstep(-.64,1.52,h+edge.x-.5)*(.60+.60*n.x);
      float age=travel-along;
      if(age>.05 && age<10. && along>=0. && travel<77.8){
        vec2 feet=texture2D(wakeMap,vec2((along+.5)/96.,.5)).rg*48.-vec2(24.,8.);
        vec2 offset=p.xy-feet;
        float spread=.33+age*.11;
        offset.x+=.12*sin(age*.82)+age*.027;
        offset.y+=.26+.019*age*age;
        float band=exp(-pow((abs(offset.x)-spread*.80)/spread,2.)-pow(offset.y/(.34+age*.047),2.));
        float wake=smoothstep(0.,1.1,age)*(1.-smoothstep(3.,10.,age))*(1.-smoothstep(61.,76.,travel));
        rho+=band*wake*(.27+.65*edge.y);
      }
      return rho;
    }
    void main(){
      vec2 ndc=coord*2.-1.;
      vec4 endpoint=invProj*vec4(ndc,texture2D(depthMap,coord).r*2.-1.,1.);
      float hit=min(length(endpoint.xyz/endpoint.w),210.);
      vec3 dir=mat3(camWorld)*normalize(endpoint.xyz/endpoint.w);
      vec3 eye=camWorld[3].xyz;eye.z+=78.-travel;
      float t=.10,tr=1.;vec3 lit=vec3(0.);
      float formation=1.-smoothstep(34.,70.,travel);
      for(int i=0;i<64;i++){
        float ds=min(.51+t*mix(.069,.055,formation),hit-t);
        if(ds<.001||tr<.013)break;
        vec3 p=eye+dir*(t+.5*ds);t+=ds;
        if(p.y>65.&&dir.y>=0.)break;
        float rho=density(p);
        if(rho<.008)continue;
        float farBank=smoothstep(8.,118.,-p.z),arrival=smoothstep(41.,85.,78.-p.z);
        float scale=mix(2.1,1.,arrival)+3.4*farBank;
        vec3 sun=vec3(-.47,.45,-.76)*scale;
        float occlusion=density(p+sun*1.25)*1.28+density(p+sun*3.85)*1.49+density(p+sun*8.4)*.90;
        float light=exp(-occlusion);
        vec3 shade=mix(vec3(.052,.079,.127),vec3(.080,.121,.190),arrival);
        vec3 daylight=mix(vec3(.95,.72,.53),vec3(.63,.67,.80),arrival);
        // The distant shelf lies in cloud shadow; the foreground catches open
        // skylight. This separates banks even while both are optically thick.
        float pocket=smoothstep(6.,40.,-p.z)*(1.-smoothstep(65.,137.,-p.z));
        float illumination=mix(1.,.52,arrival*pocket);
        vec3 scatter=illumination*(shade+daylight*(.09+.91*light));
        // Bake the supplied daylight reference into the illuminated banks in
        // world space. It travels with the gas and does not slide with the view.
        float projectedDepth=max(12.,100.8-p.z);
        vec2 cloudUV=vec2(.5+(p.x-wind*.17)/projectedDepth*.48,
          clamp(.35+(p.y-4.4)/projectedDepth*.73,.018,.46));
        cloudUV.x=1.-abs(mod(cloudUV.x,2.)-1.);
        vec3 radiance=texture2D(illuminationMap,cloudUV).rgb;
        scatter=mix(scatter,radiance*(.79+.35*light),.82*(1.-smoothstep(46.,87.,78.-p.z)));
        vec3 footing=shelfAt(p.x,78.-p.z);
        float wing=footing.y*(1.-smoothstep(34.,70.,travel));
        float contact=footing.z*exp(-.66*pow(p.y-footing.x+.35,2.));
        vec3 softLight=mix(vec3(.046,.076,.128),vec3(.48,.51,.61),pow(light,.75));
        // Preserve the directional illumination and fine cloud texture
        // from the horizon, at a different projection from the sky itself.
        softLight*=mix(vec3(.72,.83,.99),vec3(1.30,1.14,.98),clamp(radiance.r*2.8,0.,1.));
        scatter=mix(scatter,softLight*(1.-.52*contact),wing*.65);
        float extinction=mix(.55,.22,farBank)/mix(1.6,1.,arrival);
        float alpha=1.-exp(-rho*ds*mix(extinction,.58,wing));
        lit+=tr*alpha*scatter;tr*=1.-alpha;
      }
      gl_FragColor=vec4(lit,1.-tr);
    }`});
  const merge=new T.ShaderMaterial({vertexShader,depthTest:false,depthWrite:false,
    uniforms:{sceneMap:{value:beauty.texture},cloudMap:{value:vapor.texture},depthMap:{value:depth},size:{value:new T.Vector2()},amount:{value:0}},
    fragmentShader:`varying vec2 coord;uniform sampler2D sceneMap,cloudMap,depthMap;uniform vec2 size;uniform float amount;
      float depthAt(vec2 uv){float v=texture2D(depthMap,uv).r;return .1/(1.-v*(1.-.1/720.));}
      void main(){
        float d=depthAt(coord);
        vec2 ij=coord*size-.5,f=fract(ij),base=floor(ij);vec4 mist=vec4(0.);float total=0.;
        for(int y=0;y<2;y++)for(int x=0;x<2;x++){
          vec2 offset=vec2(x,y),uv=(base+offset+.5)/size;
          vec2 w=mix(1.-f,f,offset);
          float weight=w.x*w.y/(1.+120.*abs(depthAt(uv)-d)/max(1.,d));
          mist+=texture2D(cloudMap,uv)*weight;total+=weight;
        }
        float againstScene=1.-smoothstep(460.,710.,d);
        mist*=mix(amount,min(1.,amount+.48),againstScene)/max(total,.00001);
        gl_FragColor=vec4(texture2D(sceneMap,coord).rgb*(1.-mist.a)+mist.rgb,1.);
        #include <colorspace_fragment>
      }`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),clouds);quad.frustumCulled=false;screen.add(quad);
  function render(scene,camera,distance,time){
    const w=T.MathUtils.lerp(.33,1,T.MathUtils.smoothstep(distance,23,61));
    renderer.getDrawingBufferSize(viewport);
    if(beauty.width!==viewport.x||beauty.height!==viewport.y || vapor.width===1){
      beauty.setSize(viewport.x,viewport.y);
      const scale=Math.min(.57,800/Math.max(viewport.x,viewport.y));
      vapor.setSize(Math.max(2,Math.round(viewport.x*scale)),Math.max(2,Math.round(viewport.y*scale)));
      merge.uniforms.size.value.set(vapor.width,vapor.height);
    }
    renderer.setRenderTarget(beauty);renderer.render(scene,camera);
    uniforms.invProj.value.copy(camera.projectionMatrixInverse);uniforms.camWorld.value.copy(camera.matrixWorld);
    uniforms.travel.value=distance;uniforms.wind.value=time;
    quad.material=clouds;renderer.setRenderTarget(vapor);renderer.render(screen,view);
    merge.uniforms.amount.value=w;quad.material=merge;renderer.setRenderTarget(null);renderer.render(screen,view);
  }
  return {render,emit};
}
