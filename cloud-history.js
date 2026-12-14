import * as T from 'three';

// Pack each interleaved offset into a separate rectangle. GPU lanes
// then march neighbouring rays together. The first rectangle is always fresh.
// Trace the remaining offsets too on depth breaks, cuts and the first frame.
export const rayGridGLSL=`
  uniform vec2 targetSize,nearFar;
  uniform ivec2 phase;
  uniform int stride;
  uniform bool traceAll;
  layout(location=1) out vec2 rayData;
  bool matchingSurface(ivec2 p,float invZ){
    float z=texture2D(depthMap,(vec2(p)+.5)/targetSize).r;
    float other=nearFar.y-z*(nearFar.y-nearFar.x);
    // Geometry beyond the ray limit cannot clip the volume.
    #if defined(LAUNCH)
      float limit=nearFar.x*nearFar.y/65.;
    #elif defined(FLYING)
      float limit=nearFar.x*nearFar.y/(travel>=24.?65.:123.);
    #else
      float limit=nearFar.x*nearFar.y/123.;
    #endif
    return abs(other-invZ)<.015*invZ||max(invZ,other)<limit;
  }
  vec2 rayUV(){
    ivec2 cell=ivec2(gl_FragCoord.xy),size=ivec2(targetSize);
    ivec2 grid=(size+stride-1)/stride;
    ivec2 quadrant=cell/grid;
    ivec2 base=stride*(cell-quadrant*grid);
    ivec2 pixel=min(size-1,base+(quadrant+phase)%stride);
    vec2 uv=(vec2(pixel)+.5)/targetSize;
    float z=texture2D(depthMap,uv).r;
    float invZ=nearFar.y-z*(nearFar.y-nearFar.x);
    if(!traceAll && any(notEqual(quadrant,ivec2(0)))){
      // Along a silhouette, another nearby sample may be on
      // our side of the edge. If none match, trace even a one-pixel banner.
      ivec2 a=min(size-1,base+phase),b=a+sign(pixel-a)*stride;
      if(matchingSurface(a,invZ))discard;
      if(b.x>=0&&b.x<size.x&&a.x!=b.x&&matchingSurface(ivec2(b.x,a.y),invZ))discard;
      if(b.y>=0&&b.y<size.y&&a.y!=b.y&&matchingSurface(ivec2(a.x,b.y),invZ))discard;
      if(all(greaterThanEqual(b,ivec2(0)))&&all(lessThan(b,size))&&matchingSurface(b,invZ))discard;
    }
    rayData=vec2(nearFar.x*nearFar.y/invZ,0.);
    return uv;
  }
`;

// Only scattered light goes into history. Never blend scene colour, outlines,
// weapon trails or UI. The second channel of the ray data is the integral of
// distance times opacity, so parallax follows the cloud rather than the sky.
const resolve=`
  varying vec2 coord;
  uniform sampler2D rays,rayInfo,history,previousInfo,depthMap;
  uniform vec2 targetSize,nearFar;
  uniform ivec2 phase;
  uniform int stride;
  uniform mat4 invProj,previousFromView;
  uniform float persistence,travel;
  layout(location=1) out vec2 nextInfo;

  void main(){
    ivec2 pixel=ivec2(gl_FragCoord.xy);
    ivec2 grid=(ivec2(targetSize)+stride-1)/stride;
    ivec2 offset=(pixel%stride+stride-phase)%stride;
    ivec2 own=pixel/stride+offset*grid;
    ivec2 cell=stride==2?pixel/2:(pixel+1-phase)/stride;
    vec2 info=texelFetch(rayInfo,own,0).rg;
    float z=texture2D(depthMap,coord).r;
    float surface=nearFar.x*nearFar.y/(nearFar.y-z*(nearFar.y-nearFar.x));
    float limit=(travel<=4.||(travel>=24.&&travel<=52.))?65.:123.;
    vec4 sum=vec4(0.),lo=vec4(65504.),hi=vec4(0.);
    float moment=0.,weight=0.;
    vec2 delta=vec2(pixel-stride*cell-phase);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      ivec2 tap=clamp(cell+ivec2(i,j),ivec2(0),grid-1);
      vec2 meta=texelFetch(rayInfo,tap,0).rg;
      float gap=abs(min(limit,meta.x)-min(limit,surface))/max(.5,surface);
      vec2 d=delta-vec2(i,j)*float(stride);
      float w=exp2((stride==2?-.39:-.35)*dot(d,d))*(1.-smoothstep(.015,.095,gap));
      vec4 c=texelFetch(rays,tap,0);
      sum+=c*w;
      moment+=meta.y*w;
      weight+=w;
      if(w>.025){lo=min(lo,c);hi=max(hi,c);}
    }
    // The neighbouring tile may contain a different surface entirely.
    if(info.x>0.&&any(notEqual(offset,ivec2(0)))){
      vec4 c=texelFetch(rays,own,0);
      sum+=c;moment+=info.y;weight+=1.;
      lo=min(lo,c);hi=max(hi,c);
    }
    vec4 cloud=sum/max(weight,.00001);
    float dist=moment/max(sum.a,.0001);
    nextInfo=vec2(surface,dist);
    if(persistence>0.&&dist>.01&&cloud.a>.002){
      vec3 ray=normalize((invProj*vec4(coord*2.-1.,1.,1.)).xyz);
      vec4 clip=previousFromView*vec4(ray*dist,1.);
      vec2 uv=clip.xy/max(.001,clip.w)*.5+.5;
      if(clip.w>0.&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))){
        vec2 before=texture2D(previousInfo,uv).rg;
        float depthError=abs(min(limit,before.x)-min(limit,surface))/max(surface,.5);
        float parallax=abs(before.y-dist)/max(1.,dist);
        float confidence=1.-smoothstep(.035,.16,max(depthError,parallax));
        vec4 old=texture2D(history,uv);
        float change=abs(old.a-cloud.a)+length(old.rgb-cloud.rgb);
        confidence*=1.-smoothstep(.075,.34,change);
        cloud=mix(cloud,clamp(old,lo,hi),persistence*confidence);
      }
    }
    gl_FragColor=cloud;
  }`;

function target(){
  const rt=new T.WebGLRenderTarget(1,1,{depthBuffer:false,count:2,type:T.HalfFloatType});
  rt.textures[1].format=T.RGFormat;
  return rt;
}

export function createCloudHistory(renderer,vertexShader,uniforms){
  const rays=target();
  let read=target(),write=target();
  const {targetSize,nearFar,depthMap,invProj}=uniforms;
  const phase={value:new T.Vector2()},traceAll={value:true};
  const stride={value:2};
  Object.assign(uniforms,{phase,traceAll,stride});
  const previousFromView={value:new T.Matrix4()};
  const persistence={value:0};
  const history={value:null},previousInfo={value:null};
  const filter=new T.ShaderMaterial({
    vertexShader,fragmentShader:resolve,depthTest:false,depthWrite:false,
    uniforms:{travel:uniforms.travel,targetSize,nearFar,depthMap,invProj,phase,stride,previousFromView,persistence,
      rays:{value:rays.texture},rayInfo:{value:rays.textures[1]},history,previousInfo}
  });
  const previous=new T.Matrix4(),position=new T.Vector3(),rotation=new T.Quaternion();
  let lastTime=-1,lastDistance=0,fov=0,index=0,light=0,duel=0;
  return {
    reset(){lastTime=-1},
    begin(camera,time,distance){
      const {x:w,y:h}=targetSize.value;
      const dt=time-lastTime;
      // Judge a camera cut in world space, including forward travel.
      // A slow frame alone must not force four times the work next frame.
      const translation=position.distanceToSquared(camera.position);
      const turn=1-Math.abs(rotation.dot(camera.quaternion));
      const lens=Math.abs(camera.fov-fov);
      const cut=lastTime<0||dt<0||dt>.11||read.width!==w||read.height!==h||
        Math.abs(distance-lastDistance)>1.15||translation>9||turn>.015||lens>10;
      const motion=Math.max(translation/9,turn/.015,lens/10);
      traceAll.value=cut;
      const change=Math.max(Math.abs(light-uniforms.gateLight.value),Math.abs(duel-uniforms.duel.value));
      light=uniforms.gateLight.value;duel=uniforms.duel.value;
      const weight=uniforms.sweepWave.value.w<1?.32:.82;
      persistence.value=cut?0:weight*(1-motion)/(1+12*change);
      // Only the high-resolution dual-deck crossfade uses a longer
      // cycle. Keep the dense lattice for small displays and shock waves.
      const overlap=!cut&&distance>52&&distance<66&&w*h>=1000000&&
        uniforms.highQuality.value&&uniforms.sweepWave.value.w>=1;
      const next=overlap?3:2;
      if(cut||stride.value!==next)index=0;
      stride.value=next;
      if(overlap)phase.value.set(index%3,(2*index+Math.floor(index/3))%3);
      else phase.value.set((index^(index>>1))&1,index>>1);
      index=(index+1)%(next*next);
      // The track moves in +Z, the billows drift in world XZ.
      const gate=T.MathUtils.smoothstep(distance,52,66);
      previousFromView.value.makeTranslation(-dt*(.49-.23*gate),-.016*dt*(1-gate),
        lastDistance-distance-dt*(.075-.014*gate)).multiply(camera.matrixWorld).premultiply(previous);
      previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      position.copy(camera.position);rotation.copy(camera.quaternion);fov=camera.fov;
      lastTime=time;lastDistance=distance;
      // Both cycles share one allocation, even at odd resolutions.
      rays.setSize(Math.ceil(w/6)*6,Math.ceil(h/6)*6);
      rays.viewport.set(0,0,Math.ceil(w/next)*next,Math.ceil(h/next)*next);
      write.setSize(w,h);
      renderer.setRenderTarget(rays);
    },
    resolve(screen,quad,flatCamera){
      history.value=read.texture;previousInfo.value=read.textures[1];
      quad.material=filter;
      renderer.setRenderTarget(write);
      renderer.render(screen,flatCamera);
      const tmp=read;read=write;write=tmp;
      return read.texture;
    }
  };
}
