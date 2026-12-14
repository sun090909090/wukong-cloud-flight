import * as T from 'three';

// Two emission regions: a turbulent expanding front and the line opened by
// the downward stroke. The static seeds are shared by all casts of a move.
const vertex=`
  attribute float lifeSeed;
  uniform float age,scale,intensity;
  uniform vec3 forward;
  varying float heat,energy;
  void main(){
    vec3 s=position;
    float t,weight;
    vec3 p;
    #ifdef WAVE
      // Wind shears the wave into uneven streams. Crossing a crest
      // scatters one burst immediately, then a slower shower behind it.
      float angle=s.x*6.283185;
      angle+=.044*sin(angle*17.+.76*sin(angle*8.))+.012*sin(angle*35.);
      vec2 dir=vec2(cos(angle),sin(angle));
      float billow=.56*sin(angle*15.+s.z*2.)+.31*sin(angle*27.+s.z*5.);
      float launch=.003+s.y*s.y*.44;
      t=clamp((age-launch)/(.25+s.z*.46),0.,1.);
      float radius=2.5+12.5*(1.-pow(1.-launch,2.2));
      float echo=1.-smoothstep(.22,.29,lifeSeed);
      radius*=1.-.39*echo;
      float inertia=(1.-pow(1.-t,2.5));
      float r=radius+inertia*(1.+6.5*lifeSeed)+billow;
      dir+=vec2(-dir.y,dir.x)*.11*sin(4.*t+angle*9.+s.z);
      p=vec3(dir.x*r,.32+billow*.42+(.48+lifeSeed*2.54)*sin(t*3.14),dir.y*r);
      float jet=smoothstep(-.46,.81,sin(angle*21.+4.*s.y));
      weight=(.82+1.65*pow(lifeSeed,5.))*(.48+1.12*jet);
    #else
      t=clamp((age-s.x*.22-lifeSeed*.045)/(.33+s.z*.39),0.,1.);
      vec3 lateral=vec3(forward.z,0.,-forward.x);
      float lift=(.34+1.43*s.z)*sin(3.14159*t);
      p=forward*(s.x*4.64+t*.95)+lateral*((s.y-.5)*3.8*t);
      p.y=lift+.09;
      weight=.81+lifeSeed;
    #endif
    heat=(.52+.48*lifeSeed)*(1.-.64*t);
    energy=weight*smoothstep(0.,.038,t)*(1.-smoothstep(.18,.99,t))
      *(.74+.26*cos(t*26.+s.x*18.));
    vec4 view=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*view;
    energy*=smoothstep(.5,1.6,-view.z)*intensity;
    #ifdef WAVE
      energy*=mix(.047,1.,smoothstep(.145,.245,age));
    #endif
    gl_PointSize=clamp((2.9+3.4*lifeSeed)*scale*(12./max(2.,-view.z)),1.7,12.);
  }`;

export function createCinders({scene,depth,occlusion},wave){
  const count=wave?17600:880;
  let state=1837;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const seeds=Float32Array.from({length:count*3},random);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(seeds,3));
  geometry.setAttribute('lifeSeed',new T.BufferAttribute(Float32Array.from({length:count},random),1));
  const uniforms={age:{value:1},forward:{value:new T.Vector3()},opaqueDepth:depth,scale:{value:1},intensity:{value:1}};
  const dust=new T.Points(geometry,new T.ShaderMaterial({
    uniforms,defines:wave?{WAVE:1}:{},vertexShader:vertex,
    fragmentShader:`${occlusion}
      varying float heat,energy;
      void main(){
        if(energy<.01)discard;
        clipParticle();
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p);
        float core=exp(-26.*r),flare=exp(-9.*r);
        vec3 gold=mix(vec3(1.,.095,.008),vec3(1.,.73,.31),heat*heat);
        gl_FragColor=vec4(energy*(gold*(5.3*core+.69*flare)+vec3(.82,.32,.07)*core),1.);
      }`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  dust.name=wave?'云浪余烬':'裂隙余烬';
  dust.frustumCulled=false;dust.visible=false;dust.renderOrder=3;
  dust.onBeforeRender=renderer=>{uniforms.scale.value=Math.min(2,renderer.domElement.height/720)};
  scene.add(dust);
  return {
    emit(origin,forward,intensity=1){
      uniforms.intensity.value=intensity;
      dust.position.copy(origin);
      if(forward)uniforms.forward.value.copy(forward);
      uniforms.age.value=0;dust.visible=true;
    },
    advance(age){
      uniforms.age.value=age;
      dust.visible=age<1;
    }
  };
}

// Sparse, wind-driven motes give the camera parallax between the fighters and
// the cloud banks. Wrap a world-aligned volume, fading at the moving edges.
export function makeDriftingAsh({scene,depth,occlusion},centre){
  const count=520;
  const seeds=Float32Array.from({length:count*3},(_,i)=>{
    const n=Math.sin(i*78.23+5.8)*27342.51;
    return n-Math.floor(n);
  });
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(seeds,3));
  const phase={value:0};
  const ash=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{phase,opaqueDepth:depth,centre:{value:centre}},
    vertexShader:`
      uniform vec4 centre;
      uniform float phase;
      varying float heat,alpha;
      void main(){
        vec3 seed=position;
        vec2 uv=seed.xz*21.+vec2(phase*.84+.28*sin(phase*1.3+seed.x*5.),phase*.29);
        vec2 local=mod(uv-centre.xz+10.5,21.)-10.5;
        vec2 xz=centre.xz+local;
        float t=fract(seed.y+phase*(.05+.1*seed.z));
        float elevation=.15+5.*t+.4*sin(phase+seed.x*41.);
        vec4 view=viewMatrix*vec4(xz.x,centre.y+elevation,xz.y,1.);
        gl_Position=projectionMatrix*view;
        heat=smoothstep(.67,.96,seed.x);
        alpha=smoothstep(0.,.24,t)*(1.-smoothstep(.69,1.,t))
          *(1.-smoothstep(7.,10.5,length(local)))*smoothstep(.65,2.,-view.z);
        alpha*=.12+.72*pow(.5+.5*sin(phase*3.2+seed.y*28.),4.);
        gl_PointSize=clamp((1.2+seed.z*3.5)*(5./max(.6,-view.z)),1.,12.);
      }`,
    fragmentShader:`${occlusion}
      varying float heat,alpha;
      void main(){
        clipParticle();
        vec2 p=gl_PointCoord-.5;
        float k=alpha*exp(-dot(p,p)*18.);
        vec3 light=mix(vec3(.27,.42,.63),vec3(2.4,.64,.16),heat);
        gl_FragColor=vec4(light*k,1.);
      }`,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }));
  ash.frustumCulled=false;ash.visible=false;ash.name='风中余烬';
  scene.add(ash);
  return {step(dt,active){phase.value+=dt;ash.visible=active},reset(){ash.visible=false}};
}
