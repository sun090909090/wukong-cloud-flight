import * as T from 'three';

const historySize=48;
// Energy from one stroke may overlap the next, the actual staff, and the
// release arc. Keep the hottest filament without adding its radiance twice.
// Depth comes from the opaque scene in the shader, alpha still carries range.
const hotLayer={
  depthWrite:false,depthTest:false,blending:T.CustomBlending,
  blendEquation:T.MaxEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,
  blendEquationAlpha:T.AddEquation,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor
};
const settings={
  width:[1.18,.55,1.75,.01,'光带宽度'],
  core:[1.70,.4,2.6,.05,'亮芯强度'],
  lifetime:[.205,.12,.26,.005,'拖尾寿命'],
  bloom:[.66,0,1,.02,'Bloom 强度'],
  sparks:[28,20,40,1,'命中火星'],
  flash:[.87,0,1.6,.03,'命中闪光']
};

function addControls(tuning){
  if(new URLSearchParams(location.search).get('slashDebug')!=='1')return;
  const panel=document.createElement('details'),title=document.createElement('summary');
  panel.className='opening-debug';title.textContent='金箍棒光带';panel.append(title);
  for(const [key,[value,min,max,step,name]] of Object.entries(settings)){
    const row=document.createElement('label'),input=document.createElement('input'),output=document.createElement('output');
    input.type='range';input.min=min;input.max=max;input.step=step;input.value=value;output.value=value;
    input.oninput=()=>{tuning[key]=input.valueAsNumber;output.value=input.value};
    row.append(name,input,output);panel.append(row);
  }
  document.body.append(panel);
}

const vertex=`
  attribute float birth;
  varying float born,eyeDepth;
  varying vec2 strip;
  void main(){
    strip=uv;born=birth;
    vec4 view=modelViewMatrix*vec4(position,1.);
    eyeDepth=-view.z;
    gl_Position=projectionMatrix*view;
  }`;

const fragment=`
  uniform sampler2D ribbonMap,sceneDepth;
  uniform vec2 emissionSize;
  uniform float clock,lifetime,headBirth,historySpan,coreStrength,emissionPass,cool;
  varying float born,eyeDepth;
  varying vec2 strip;
  void main(){
    float age=clock-born;
    float u=1.-clamp((headBirth-born)/historySpan,0.,1.);
    vec4 texel=texture2D(ribbonMap,vec2(mix(.015,.947,u),mix(.23,.76,strip.y)));
    float across=smoothstep(0.,.18,strip.y)*(1.-smoothstep(.82,1.,strip.y));
    float fade=(1.-smoothstep(.016,lifetime,age))*smoothstep(0.,.23,u);
    float alpha=pow(texel.a,.70)*fade*across;
    if(cool>.5){
      // Feather the advancing edge as well as the tail. The cap narrows
      // toward the centre filament as the slash comes to rest.
      float cap=.09+.48*abs(strip.y-.5);
      alpha*=1.-smoothstep(1.-cap,1.,u);
      if(alpha<.009)discard;
    }
    float luminance=dot(texel.rgb,vec3(.2126,.7152,.0722));
    float core=smoothstep(.60,.97,luminance);
    // The cool boss pass keeps its original palette. In the gold pass the
    // narrow white filament sits inside amber falloff and broken satellite threads.
    if(cool<.5){
      // Age in seconds advects the fire instead of stretching its pattern
      // from zero to the whole slash every time the history grows.
      float t=clamp(age/lifetime,0.,1.);
      float q=born*36.+1.7*t;
      float v=strip.y-.50;
      float flutter=.013*sin(q)+.008*cos(q*2.17);
      float seam=v+flutter*(.28+t);
      float spread=.017+.017*u;
      float aa=clamp(fwidth(v),.001,.10);
      float white=exp(-seam*seam/(spread*spread+aa*aa))*(spread/(spread+.55*aa));
      float amber=exp(-abs(seam)*17.);
      float flare=exp(-abs(seam)*5.)*(.36+.64*texel.a);
      float grain=.65+.35*sin(q*5.3+v*121.+sin(q+v*12.));
      float flow=v+.027*sin(4.*v+q*1.24)+.13*t*v;
      float thread=pow(.5+.5*cos(flow*99.+q*1.7),9.)*(1.-smoothstep(.022,.074,aa));
      float split=abs(abs(flow)-.115-.033*sin(q+v*11.));
      float strand=exp(-split*53.)*(.4+.6*grain);
      float fringe=thread*(.23+texel.a)*smoothstep(.04,.12,abs(v))*exp(-abs(v)*3.5);
      vec3 fire=vec3(1.38,.065,.003)*(.65*flare+.20*alpha)
               +vec3(3.7,.84,.025)*(amber+strand*1.32+fringe*1.55)
               +vec3(5.1,3.75,1.17)*coreStrength*(white+.33*core*texel.a);
      float endCap=1.-smoothstep(.98-.55*abs(v),1.01,u);
      float taper=smoothstep(0.,.32,u)*(1.-smoothstep(.08,1.,t))*across;
      // Cool the tail from gold to copper as the outer threads break up.
      float cooling=smoothstep(.1,.87,t);
      fire*=mix(vec3(1.),vec3(.82,.32,.095),cooling);
      float breakup=mix(1.,.25+.75*grain,cooling*smoothstep(.04,.17,abs(v)));
      vec3 radiance=fire*taper*endCap*(.77+.36*u)*breakup;
      if(radiance.r<.014)discard;
      if(gl_FragCoord.z>texture2D(sceneDepth,gl_FragCoord.xy/emissionSize).r+.00001)discard;
      gl_FragColor=vec4(radiance,min(1.,eyeDepth/32.));
      return;
    }
    vec3 gold=vec3(.12,.54,1.)*pow(luminance,.6)+vec3(.55,.66,.71)*core;
    vec3 linear=gold*(.60+coreStrength*.56*core);
    vec3 color=1.-exp(-linear*1.55);
    float opacity=alpha*(.36+.47*core);
    if(emissionPass>.5){
      float opaque=texture2D(sceneDepth,gl_FragCoord.xy/emissionSize).r;
      if(gl_FragCoord.z>opaque+.00003)discard;
      vec3 bright=color*opacity+gold*coreStrength*core*core*alpha*.40;
      if(max(bright.r,max(bright.g,bright.b))<.012)discard;
      gl_FragColor=vec4(bright,min(1.,eyeDepth/32.));
      return;
    }
    gl_FragColor=vec4(color,opacity);
    #include <colorspace_fragment>
  }`;

export function createStaffSlash(scene,{cool=false}={}){
  const tune=Object.fromEntries(Object.entries(settings).map(([key,[value]])=>[key,value]));
  if(cool)Object.assign(tune,{width:.90,core:1.08,lifetime:.17,bloom:.35});
  else addControls(tune);
  const texture=new T.TextureLoader().load(new URL('./assets/textures/fx/wukong-slash.png',import.meta.url).href);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const clock={value:0},lifetime={value:tune.lifetime},coreStrength={value:tune.core};
  const emissionScene=new T.Scene(),sceneDepth={value:null},emissionSize={value:new T.Vector2()};
  const strips=Array.from({length:2},()=>{
    const geometry=new T.BufferGeometry(),positions=new Float32Array(historySize*6),
      births=new Float32Array(historySize*2),uv=[],indices=[];
    for(let i=0;i<historySize;i++){
      uv.push(0,0,0,1);
      if(i<historySize-1){const j=i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2)}
    }
    const position=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
    const birth=new T.BufferAttribute(births,1).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position',position);geometry.setAttribute('birth',birth);
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
    geometry.setDrawRange(0,0);
    const headBirth={value:0},historySpan={value:1};
    const uniforms={clock,lifetime,coreStrength,headBirth,historySpan,ribbonMap:{value:texture},cool:{value:Number(cool)}};
    // The blue trail also contributes to the original beauty pass. Gold
    // is composited once, after cloud scattering, from the HDR pass alone.
    const mesh=cool?new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...uniforms,sceneDepth:{value:null},emissionSize,emissionPass:{value:0}},vertexShader:vertex,fragmentShader:fragment,
      transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:true,side:T.DoubleSide
    })):null;
    const emission=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...uniforms,sceneDepth,emissionSize,emissionPass:{value:1}},vertexShader:vertex,fragmentShader:fragment,
      side:T.DoubleSide,...(cool?{}:hotLayer)
    }));
    emission.name=cool?'三尖两刃刀光带':'金箍棒纹理光带';
    emission.visible=emission.frustumCulled=false;
    emissionScene.add(emission);
    if(mesh){
      mesh.name=emission.name;
      mesh.visible=mesh.frustumCulled=false;
      mesh.material.forceSinglePass=true;
      scene.add(mesh);
    }
    return {mesh,emission,geometry,positions,births,position,birth,headBirth,historySpan,size:0};
  });
  const oldAxis=new T.Vector3(),newAxis=new T.Vector3(),axis=new T.Vector3();
  const turn=new T.Quaternion(),rotation=new T.Quaternion(),grip=new T.Vector3(),edge=new T.Vector3();
  let active=0,lastStep=0;
  function refresh(strip){
    const {size,births,headBirth,historySpan,mesh,emission,geometry}=strip;
    headBirth.value=births[0];
    historySpan.value=Math.max(.01,size>1?births[0]-births[(size-1)*2]:0);
    if(mesh)mesh.visible=size>1;
    emission.visible=size>1;
    geometry.setDrawRange(0,Math.max(0,size-1)*6);
  }
  function append(strip,pivot,direction,length,at,width){
    const radius=length*(cool?.56:.42)*tune.width*width;
    // Put the texture's white filament at the outer part of the weapon arc.
    const center=length*(cool?1.12:.96);
    const outer=center+radius,inner=Math.max(.02,center-radius);
    if(strip.size){
      edge.fromArray(strip.positions,3).sub(pivot).addScaledVector(direction,-outer);
      if(edge.lengthSq()<.00028&&at-strip.births[0]<.027)return;
    }
    strip.positions.copyWithin(6,0,(historySize-1)*6);
    strip.births.copyWithin(2,0,(historySize-1)*2);
    strip.births[0]=strip.births[1]=at;
    edge.copy(pivot).addScaledVector(direction,inner).toArray(strip.positions);
    edge.copy(pivot).addScaledVector(direction,outer).toArray(strip.positions,3);
    strip.size=Math.min(historySize,strip.size+1);
  }
  // Auxiliary effects share the selective HDR target and the scene depth
  // test. They never feed scenery or character highlights into the bloom.
  const accents=[];
  function accent(name,geometry,uniforms,vertexShader,body){
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{...uniforms,sceneDepth,emissionSize},vertexShader,
      ...hotLayer,side:T.DoubleSide,
      fragmentShader:`
        varying vec2 p;
        varying float eyeDepth;
        uniform sampler2D sceneDepth;
        uniform vec2 emissionSize;
        void emitGold(vec3 light){
          if(light.r<.012||gl_FragCoord.z>texture2D(sceneDepth,gl_FragCoord.xy/emissionSize).r+.00001)discard;
          gl_FragColor=vec4(light,min(1.,eyeDepth/32.));
        }
        ${body}`
    }));
    mesh.name=name;mesh.visible=false;mesh.frustumCulled=false;
    emissionScene.add(mesh);accents.push(mesh);
    return mesh;
  }
  const spindrift=cool?null:createHotSparks(accent,clock);
  return {
    tune,accent,
    emissionScene,
    warm(renderer,camera){
      if(texture.image)renderer.initTexture(texture);
      if(cool)renderer.compile(strips[0].mesh,camera,scene);
      renderer.compile(emissionScene,camera);
    },
    get tracing(){return strips[active].size>0},
    get visible(){return strips.some(s=>s.emission.visible)||accents.some(m=>m.visible)},
    trackDepth(depth,w,h){sceneDepth.value=depth;emissionSize.value.set(w,h)},
    cut(){if(strips[active].size)active=(active+1)%strips.length;strips[active].size=0;refresh(strips[active])},
    step(dt){
      lastStep=dt;clock.value+=dt;spindrift?.step();lifetime.value=tune.lifetime;coreStrength.value=tune.core;
      for(const strip of strips){
        while(strip.size&&clock.value-strip.births[(strip.size-1)*2]>=tune.lifetime)strip.size--;
        refresh(strip);
      }
    },
    trace(tip,hand,previousTip,previousHand,from,to,width=1){
      const strip=strips[active];
      const length0=oldAxis.subVectors(previousTip,previousHand).length();
      const length1=newAxis.subVectors(tip,hand).length();
      if(Math.min(length0,length1)<.01)return;
      oldAxis.divideScalar(length0);newAxis.divideScalar(length1);
      turn.setFromUnitVectors(oldAxis,newAxis);
      const travel=Math.max(tip.distanceTo(previousTip),hand.distanceTo(previousHand))*(to-from);
      spindrift?.shed(previousTip,tip,from,to,lastStep,travel);
      const subdivisions=Math.min(8,Math.max(1,Math.ceil(travel/(cool?.155:.21)),
        Math.ceil(oldAxis.angleTo(newAxis)*(to-from)/.10)));
      for(let i=strip.size?1:0;i<=subdivisions;i++){
        const t=T.MathUtils.lerp(from,to,i/subdivisions);
        grip.lerpVectors(previousHand,hand,t);
        axis.copy(oldAxis).applyQuaternion(rotation.identity().slerp(turn,t));
        append(strip,grip,axis,T.MathUtils.lerp(length0,length1,t),clock.value-lastStep*(1-t),width);
      }
      strip.position.needsUpdate=strip.birth.needsUpdate=true;
      refresh(strip);
    },
    reset(){
      active=0;clock.value=0;spindrift?.reset();
      for(const mesh of accents)mesh.visible=false;
      for(const strip of strips){strip.size=0;refresh(strip)}
    }
  };
}

// A finite pool in world space: flecks detach with tangential velocity,
// drift past a stopped swing, then curl down as they cool. One instanced draw.
function createHotSparks(accent,clock){
  const count=192,geometry=new T.InstancedBufferGeometry();
  const quad=new T.PlaneGeometry(2,2);
  geometry.setIndex(quad.index);geometry.setAttribute('position',quad.attributes.position);
  geometry.instanceCount=count;
  const stream=()=>new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
  const birth=stream(),motion=stream();
  geometry.setAttribute('launch',birth);geometry.setAttribute('velocity',motion);
  const sparks=accent('棍锋飞金',geometry,{clock},`
    uniform float clock;
    attribute vec4 launch,velocity;
    varying vec2 p;
    varying float eyeDepth,heat;
    void main(){
      float age=clock-launch.w;
      float seed=velocity.w;
      float t=clamp(age/(.12+.24*seed),0.,1.);
      p=position.xy;
      heat=(1.-t*t)*(.7+seed);
      if(heat<=0.){
        gl_Position=vec4(2.,2.,2.,1.);
        eyeDepth=0.;
        return;
      }
      float drag=exp(-age*4.);
      vec3 world=launch.xyz+velocity.xyz*((1.-drag)*.25);
      world.y-=3.9*age*age;
      vec4 view=viewMatrix*vec4(world,1.);
      vec3 direction=mat3(viewMatrix)*(velocity.xyz*drag-vec3(0.,7.8*age,0.));
      vec2 d=direction.xy-view.xy*direction.z/min(-.01,view.z);
      vec2 along=normalize(d+vec2(.0001));
      view.xy+=along*p.x*(.018+.017*length(d))+vec2(-along.y,along.x)*p.y*(.008+.011*seed);
      eyeDepth=-view.z;
      gl_Position=projectionMatrix*view;
    }`,`
    varying float heat;
    void main(){
      float hot=exp(-dot(p-vec2(.21,0.),p-vec2(.21,0.))*5.)+.19*exp(-p.y*p.y*9.)*(1.-abs(p.x));
      emitGold(heat*hot*mix(vec3(2.9,.22,.004),vec3(8.,5.6,1.4),hot));
    }`);
  let next=0,last=-1,distance=0;
  const point=new T.Vector3(),velocity=new T.Vector3();
  function reset(){
    for(let i=0;i<count;i++)birth.setW(i,-1);
    last=-1;next=0;distance=0;sparks.visible=false;birth.needsUpdate=true;
  }
  reset();
  return {
    reset,
    step(){sparks.visible=clock.value-last<.36},
    shed(a,b,from,to,dt,travel){
      if(dt<=0||travel<.001)return;
      const n=Math.min(12,Math.floor(distance+travel*12));
      distance=(distance+travel*12)%1;
      if(!n)return;
      velocity.subVectors(b,a).multiplyScalar(1/dt).clampLength(0,36);
      for(let i=0;i<n;i++){
        const index=next;next=(next+1)%count;
        const t=T.MathUtils.lerp(from,to,(i+.5)/n);
        const seed=index*.618033989%1,phi=index*1.237;
        const factor=.08+seed*.17;
        point.lerpVectors(a,b,t);
        birth.setXYZW(index,point.x,point.y,point.z,clock.value-dt*(1-t));
        motion.setXYZW(index,velocity.x*factor+Math.cos(phi)*2.45,velocity.y*factor+Math.cos(phi*7.17)*2.4+.77,
          velocity.z*factor+Math.sin(phi)*2.45,seed);
      }
      birth.needsUpdate=motion.needsUpdate=true;
      last=clock.value;sparks.visible=true;
    }
  };
}
