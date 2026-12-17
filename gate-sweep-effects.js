import {createStaffSlash} from './staff-slash.js?v=sigil-light';
import {createWukongAccents} from './wukong-accents.js?v=star';
import * as T from 'three';
import {createCinders,makeDriftingAsh} from './gate-cinders.js?v=fall';

const impactLife=.54,shockLife=2.05;
export const axeWaveDuration=2.75;
const impacts={
  clash:{size:1.15,flash:1.04,sparks:6.3,life:.46,cold:1,arc:1,pressure:1},
  counter:{size:1.04,flash:.94,sparks:5.2,life:.43,cold:0,arc:.83,pressure:.54},
  default:{size:1,flash:1,sparks:4,life:impactLife,cold:0},
  light:{size:.56,flash:.65,sparks:2.45,life:.36,cold:0},
  guard:{size:.72,flash:.94,sparks:3.55,life:.31,cold:1},
  heavy:{size:.86,flash:1,sparks:4.5,life:.57,cold:0,pressure:.63},
  break:{size:1.04,flash:1.15,sparks:5.6,life:.68,cold:0,pressure:1.1},
  thunder:{size:.76,flash:1,sparks:3,life:.42,cold:1}
};

const planeVertex=`varying vec2 coord;
  void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

export function createGateSweepEffects(scene,floor){
  const slash=createStaffSlash(scene);
  const actors=Array.from({length:9},()=>new T.Vector4(0,0,0,0));
  const impactGlow=new T.Vector4(0,0,0,0);
  const dragonGlow=new T.Vector4();
  const dragonAxis=new T.Vector2(0,1);
  // Near particles must not be buried by the volume marched to a distant
  // background. Composite them after clouds, still testing opaque depth.
  const particles=new T.Scene();
  const depth={value:null};
  const occlusion=`
    uniform sampler2D opaqueDepth;
    void clipParticle(){
      vec2 uv=gl_FragCoord.xy/vec2(textureSize(opaqueDepth,0));
      if(gl_FragCoord.z>texture2D(opaqueDepth,uv).r+.000005)discard;
    }`;
  const layer={scene:particles,depth,occlusion};
  const contactWake=createContactWake(layer,floor);
  const ash=makeDriftingAsh(layer,actors[0]);
  const firelight=new T.PointLight(0xff9b48,0,14,2);
  firelight.name='棍风反光';scene.add(firelight);
  const wave=new T.Vector4(0,0,0,1);
  const axeWave=new T.Vector4(0,0,0,1);
  const accents=createWukongAccents(slash,wave);
  const gathering=new T.Vector4();
  const embers=createEmbers(layer,1240,1);
  const shockDust=createCinders(layer,true),faultDust=createCinders(layer,false);
  const shell=createPressureFront(layer);
  const spray=createEmbers(layer,248,2);
  let sprayTime=1;
  const impactLight=new T.PointLight(0xffbd78,0,5.4,2);
  impactLight.name='命中暖光';scene.add(impactLight);

  const flashGeometry=new T.PlaneGeometry(2.5,2.5);
  const flashes=Array.from({length:8},()=>{
    const age={value:1},power={value:1},cold={value:0},arc={value:0};
    const mesh=new T.Mesh(flashGeometry,new T.ShaderMaterial({
      uniforms:{age,power,cold,arc,opaqueDepth:depth},transparent:true,depthTest:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
      vertexShader:planeVertex,
      fragmentShader:`${occlusion}
        uniform float age,power,cold,arc; varying vec2 coord;
        void main(){
          clipParticle();
          float r=length(coord);
          float peak=(1.-smoothstep(.038,.27,age))*(1.-smoothstep(.63,1.,r));
          float hot=exp(-r*r*142.);
          float angle=atan(coord.y,coord.x+.000001);
          float flareRays=pow(.5+.5*cos(21.*angle+4.*sin(8.*angle)),7.);
          flareRays*=exp(-r*7.)*(1.-smoothstep(.045,.17,age));
          float flare=exp(-abs(coord.y)*86.-abs(coord.x)*4.4);
          float penumbra=exp(-r*5.5);
          vec3 light=vec3(1.,.28,.025)*penumbra*.84+
                     vec3(1.,.72,.24)*(flare+1.9*flareRays)+vec3(1.,.96,.72)*hot*2.1;
          // The initial pinprick gives way to a broken pressure front.
          float front=.07+.75*(1.-exp(-age*8.));
          float ripple=r-front*(1.+.048*sin(7.*angle)+.022*cos(13.*angle));
          float shock=exp(-abs(ripple)*48.)*smoothstep(.01,.055,age);
          float shard=pow(.5+.5*cos(9.*angle+sin(3.*angle)),4.);
          light+=vec3(1.,.48,.085)*shock*(.12+.61*shard);
          light=mix(light,light.bgr,cold);
          vec3 burst=light*peak*3.1;
          if(arc>0.){
            // Two counter-rotating broken crescents. Keep the centre clear
            // after the first flash so the next pose is legible.
            float k=1.-exp(-age*5.);
            float tail=smoothstep(.01,.09,age)*(1.-smoothstep(.22,.86,age));
            for(int j=0;j<2;j++){
              float s=j==0?1.:-1.;
              float a=angle+s*(1.3-3.6*k);
              float radius=(.09+.73*k)*(.89+.09*s+.035*sin(5.*a)+.018*sin(17.*a));
              float d=abs(r-radius);
              float edge=exp(-d*138.)+ .25*exp(-d*26.);
              float sparks=pow(max(0.,cos(23.*a+9.*r)),14.)*exp(-d*10.);
              float mask=smoothstep(-.42,.95,s*cos(a));
              vec3 tint=j==0?vec3(1.,.36,.045):vec3(.095,.56,1.);
              burst+=tint*(2.7*edge+sparks)*mask*tail*arc;
            }
          }
          gl_FragColor=vec4(burst*power,1.);
          #include <colorspace_fragment>
        }`,blending:T.AdditiveBlending
    }));
    mesh.name='横扫命中火花';mesh.visible=false;mesh.renderOrder=1;particles.add(mesh);
    return {mesh,age,power,cold,arc,life:impactLife,sparks:createEmbers(layer,160,0)};
  });

  const offset=new T.Vector3(),rise=new T.Vector3(0,.88,0);
  let flashIndex=0;
  function impact(point,camera,gain=1,direction,kind='default'){
    const style=impacts[kind],flash=flashes[flashIndex];
    const {mesh,age,power,cold,sparks}=flash;
    flash.arc.value=style.arc??0;cold.value=style.cold;flash.life=style.life;
    flashIndex=(flashIndex+1)%flashes.length;
    sparks.start(point,Math.round(style.sparks*slash.tune.sparks),direction,gain,style.cold);
    mesh.position.copy(point).addScaledVector(offset.subVectors(camera.position,point).normalize(),.21);
    mesh.quaternion.copy(camera.quaternion);
    mesh.scale.setScalar(gain*style.size);mesh.visible=true;age.value=0;power.value=slash.tune.flash*gain*style.flash;
    impactGlow.set(point.x,point.y,point.z,style.cold?0:1.8*power.value);
    impactLight.color.setHex(style.cold?0x83cdff:0xffbd78);
    impactLight.position.copy(mesh.position);impactLight.intensity=14*power.value;
    if(style.pressure&&point.y<floor+2.8)contactWake.emit(point,direction,style.pressure*gain,style.cold);
  }
  return {
    wave,axeWave,gathering,slash,layer,actors,impactGlow,dragonGlow,dragonAxis,dragonFire:0,active:false,
    follow:accents.follow,
    cleave(tip,yaw,ground,camera){
      accents.cleave(tip,yaw,ground);
      firelight.position.copy(tip);firelight.position.y=ground+.72;
      firelight.intensity=11;
      sprayTime=0;
      const forward=offset.set(-Math.sin(yaw),0,-Math.cos(yaw));
      faultDust.emit(tip,forward);
      spray.start(tip,undefined,forward);
      impact(tip,camera,1.15,forward);
    },
    cut:slash.cut,
    gather(origin,weight){gathering.set(origin.x,origin.y,origin.z,weight)},
    get framing(){return .7*(1-T.MathUtils.smoothstep(wave.w,0,.40))},
    // Hit stop holds the staff in the contact pose. Detached sparks and
    // the flash use wall time, so the white peak cannot hang on screen.
    step(dt,camera,frozen=0){
      slash.step(dt);
      const elapsed=dt+frozen;
      contactWake.step(elapsed);
      ash.step(elapsed,this.active);
      firelight.intensity*=Math.exp(-9*dt);
      impactGlow.w*=Math.exp(-11*elapsed);
      impactLight.intensity*=Math.exp(-23*elapsed);
      wave.w=Math.min(1,wave.w+dt/shockLife);
      axeWave.w=Math.min(1,axeWave.w+elapsed/axeWaveDuration);
      accents.step(dt,this.active);
      embers.step(wave.w);
      shell.step(wave,this.active);
      shockDust.advance(wave.w);
      if(sprayTime<1){
        sprayTime=Math.min(1,sprayTime+elapsed/.68);
        spray.step(sprayTime);
        faultDust.advance(sprayTime);
      }
      for(const {mesh,age,sparks,life} of flashes){
        if(!mesh.visible)continue;
        age.value=Math.min(1,age.value+elapsed/life);
        mesh.visible=age.value<1;
        mesh.quaternion.copy(camera.quaternion);
        sparks.step(age.value);
      }
    },
    trace:slash.trace,
    axeImpact(point){
      axeWave.set(point.x,point.y,point.z,0);
      impactGlow.set(point.x,point.y+.42,point.z,2.25);
    },
    release(origin,camera){
      wave.set(origin.x,origin.y,origin.z,0);
      accents.step(0,this.active);
      firelight.position.copy(origin);firelight.position.y+=1.5;firelight.intensity=15;
      // The falling stroke displaces a cool fog bank. Only the charged
      // sweep throws a sustained shower of burning debris into the wake.
      shockDust.emit(origin,undefined,this.active?1:.08);
      embers.start(offset.copy(origin).add(rise),this.active?1240:270);
      shell.step(wave,this.active);
    },
    impact,
    reset(){
      contactWake.reset();
      ash.reset();impactGlow.w=dragonGlow.w=this.dragonFire=0;
      for(const actor of actors)actor.w=0;
      slash.reset();accents.reset();flashIndex=0;firelight.intensity=impactLight.intensity=0;wave.w=1;gathering.w=0;
      axeWave.w=1;
      shockDust.advance(1);faultDust.advance(1);
      embers.step(1);shell.step(wave);sprayTime=1;spray.step(1);
      for(const {mesh,sparks} of flashes){mesh.visible=false;sparks.step(1)}
    }
  };
}

// Leave an expanding footprint on the cloud deck under strong contacts.
// The crest and its dimmer wake follow the world plane through camera motion.
function createContactWake({scene,depth,occlusion},floor){
  const geometry=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const wakes=Array.from({length:4},()=>{
    const age={value:1},power={value:0},cold={value:0};
    const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
      uniforms:{age,power,cold,opaqueDepth:depth},transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,vertexShader:planeVertex,
      fragmentShader:`${occlusion}
        uniform float age,power,cold;
        varying vec2 coord;
        void main(){
          clipParticle();
          float t=clamp((age-.025)/.70,0.,1.);
          float a=atan(coord.y,coord.x+.000001);
          float r=length(coord*vec2(1.,1.15));
          float reach=.13+.77*(1.-pow(1.-t,2.4));
          float grain=sin(17.*a+9.*r)+.5*cos(29.*a-13.*r);
          float edge=r-reach*(1.+.026*grain);
          float crest=exp(-abs(edge)*78.);
          float wake=exp(-pow((edge+.054)*13.,2.));
          float fragments=smoothstep(-.79,.92,grain+.52*cos(5.*a));
          float opening=smoothstep(.025,.13,age);
          float fade=opening*(1.-smoothstep(.24,.74,age));
          vec3 gold=vec3(1.,.43,.11);
          vec3 ice=vec3(.17,.62,1.);
          vec3 tint=mix(gold,ice,cold*smoothstep(-.34,.54,cos(a)));
          vec3 color=tint*(crest*(.14+.58*fragments)+wake*.18)*fade*power;
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`
    }));
    mesh.name='交锋云面余波';mesh.visible=false;scene.add(mesh);
    return {mesh,age,power,cold};
  });
  let cursor=0;
  return {
    emit(point,direction,strength,ice){
      const {mesh,age,power,cold}=wakes[cursor++%wakes.length];
      age.value=0;power.value=Math.min(1.55,strength);cold.value=ice;
      mesh.position.set(point.x,floor+.18,point.z);
      mesh.rotation.y=direction?Math.atan2(-direction.z,direction.x):0;
      mesh.scale.setScalar(1.75+1.55*power.value);
      mesh.visible=true;
    },
    step(dt){
      for(const {mesh,age} of wakes){
        if(!mesh.visible)continue;
        age.value+=dt;
        mesh.visible=age.value<.74;
      }
    },
    reset(){
      cursor=0;
      for(const {mesh} of wakes)mesh.visible=false;
    }
  };
}

// A real hemisphere, with a broken condensation front visible only near
// grazing incidence. From above it fades out as the cloud waves take over.
function createPressureFront({scene,depth,occlusion}){
  const age={value:1};
  const mesh=new T.Mesh(new T.SphereGeometry(1,96,38,0,Math.PI*2,0,Math.PI/2),
    new T.ShaderMaterial({
      uniforms:{age,opaqueDepth:depth},transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,
      vertexShader:`
        uniform float age;
        varying vec3 local,eye,axis;
        void main(){
          local=position;
          float ripple=sin(dot(local,vec3(23.,8.,17.))+18.*age)
                      +.42*sin(dot(local,vec3(-45.,32.,5.))-24.*age);
          vec4 view=modelViewMatrix*vec4(local*(1.+.008*ripple),1.);
          eye=-view.xyz;
          axis=normalMatrix*normal;
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:`${occlusion}
        uniform float age;
        varying vec3 local,eye,axis;
        void main(){
          clipParticle();
          float f=max(0.,dot(normalize(eye),normalize(axis)));
          float wind=sin(dot(local,vec3(-12.,23.,19.))-age*51.)
                    +.35*sin(dot(local,vec3(39.,-27.,38.))+age*90.);
          float rim=exp(-f*f*27.);
          float echo=exp(-pow(abs(f-.26-.04*wind)*14.,2.));
          float fray=.70+.23*wind+.075*sin(135.*local.x+wind*4.);
          float opacity=smoothstep(.0,.09,local.y)*(1.-smoothstep(.065,.27,age));
          vec3 haze=vec3(.33,.52,1.)*(.13*exp(-f*f*6.)+.26*echo);
          gl_FragColor=vec4((vec3(1.70,1.99,2.52)*rim+haze)*fray*opacity,1.);
        }`
    }));
  mesh.name='横扫凝雾锋面';mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=1;
  scene.add(mesh);
  return {step(wave,duel){
    mesh.visible=duel&&wave.w<.27;
    if(!mesh.visible)return;
    age.value=wave.w;
    mesh.position.copy(wave);mesh.position.y+=.10;
    const r=2.5+12.5*(1-(1-wave.w)**2.2);
    mesh.scale.set(r,r*.85,r);
  }};
}

// Velocity-stretched quads give each fragment a bright, compact leading
// head and a cooling trail. Project both ends in 3D so the stroke shortens
// naturally along the camera axis and obeys opaque depth along its length.
function createEmbers({scene,depth,occlusion},count,wide){
  const geometry=new T.InstancedBufferGeometry();
  const unit=new T.PlaneGeometry(1,1);
  geometry.setIndex(unit.index);
  geometry.setAttribute('position',unit.attributes.position);
  let state=18671+wide*765;
  const samples=Float32Array.from({length:count*4},()=>(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(samples,4));
  const age={value:1},height={value:720},cold={value:0};
  const impulse={value:new T.Vector3()},strength={value:1};
  const trails=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{age,height,opaqueDepth:depth,impulse,strength,cold},
    defines:{REGION:wide},
    depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 seed;
      uniform float age,height,strength;
      uniform vec3 impulse;
      varying vec2 q;
      varying float fade,heat;
      void main(){
        q=position.xy*2.;
        float a=seed.x*6.283185;
        vec3 radial=vec3(cos(a),0.,sin(a));
        float t,exposure;
        vec3 p,v;
        #if REGION == 2
          // Cleave: two plumes advance from the actual ground contact.
          t=clamp((age-seed.x*.31-seed.y*.052)/(.41+.25*seed.w),0.,1.);
          vec3 side=vec3(impulse.z,0.,-impulse.x);
          vec3 launch=side*((seed.y-.5)*4.5)+impulse*(seed.z-.33)
                      +vec3(0.,.33+2.5*seed.w,0.);
          p=impulse*seed.x*4.15+launch*t;
          p.y-=1.9*t*t;
          v=launch-vec3(0.,3.8*t,0.);
          exposure=.084;
        #elif REGION == 1
          // Sweep: launch fast jets from the gaps in the moving crest.
          float onset=.004+.33*seed.w*seed.w;
          t=clamp((age-onset)/(.22+.39*seed.y),0.,1.);
          float radius=2.5+12.5*(1.-pow(1.-onset,2.2));
          float gust=.7+.28*sin(14.*a+2.*cos(a*5.));
          vec3 launch=radial*(1.6+7.9*gust*seed.z);
          launch.y=1.+3.75*seed.y*gust;
          launch+=vec3(radial.z,0.,-radial.x)*(.75+.91*seed.x);
          p=radial*radius+launch*(1.-pow(1.-t,2.4));
          p.y-=5.2*t*t;
          v=launch*(2.4*pow(1.-t,1.4))-vec3(0.,10.4*t,0.);
          exposure=.048;
        #else
          // Multiple scattering cones: a narrow fan follows the contact
          // velocity, a broader burst rebounds off the struck surface.
          t=clamp((age-.065*seed.w*seed.w)/(.42+.57*seed.y),0.,1.);
          vec3 cone=normalize(radial+vec3(0.,seed.y*2.6-.95,0.));
          float recoil=seed.w<.26?-.47:.46+1.15*seed.w;
          vec3 launch=normalize(cone+recoil*impulse)*(.39+2.76*seed.z*seed.z)*strength;
          launch.y+=.28;
          p=launch*(1.-pow(1.-t,2.6));
          p.y-=1.18*t*t;
          v=launch*(2.6*pow(1.-t,1.6))-vec3(0.,2.36*t,0.);
          exposure=.07+.095*seed.w;
        #endif
        vec4 head=modelViewMatrix*vec4(p,1.);
        float pixel=max(.01,-head.z)*2./(height*projectionMatrix[1][1]);
        vec3 trail=mat3(modelViewMatrix)*v*min(t,exposure*(.21+.79*seed.z));
        vec2 projected=trail.xy+head.xy*trail.z/max(.05,-head.z);
        vec2 axis=normalize(projected+vec2(.000001,0.));
        float width=max(1.38*pixel,.010+.013*seed.w);
        #if REGION == 0
          width*=mix(.42,1.14,smoothstep(-1.,.8,q.x))*(1.-.46*t);
        #endif
        vec4 vertex=head;
        vertex.xyz-=trail*(.5-.5*q.x);
        vertex.xy+=(vec2(-axis.y,axis.x)*q.y+axis*q.x)*width;
        gl_Position=projectionMatrix*vertex;
        heat=(.58+.42*seed.z)*(1.-.65*t);
        fade=smoothstep(.0,.025,t)*(1.-smoothstep(.24,.99,t))
            *smoothstep(.36,1.2,-head.z)*(.57+.58*seed.w);
        #if REGION == 1
          fade*=mix(.22,1.,smoothstep(.12,.24,age));
        #endif
      }`,
    fragmentShader:`${occlusion}
      uniform float cold;
      varying vec2 q;
      varying float fade,heat;
      void main(){
        if(fade<.015)discard;
        clipParticle();
        float front=smoothstep(-1.,.77,q.x)*(1.-smoothstep(.62,1.,q.x));
        float core=exp(-q.y*q.y*18.)*front;
        float aura=exp(-q.y*q.y*4.)*front;
        vec3 tint=mix(vec3(1.,.14,.012),vec3(1.,.88,.58),heat*heat);
        vec3 light=tint*9.5*core+vec3(1.1,.225,.026)*aura;
        gl_FragColor=vec4(mix(light,light.bgr,cold)*fade,1.);
      }`
  }));
  trails.name=['命中火雨','横扫溅射','重劈溅射'][wide];
  trails.visible=false;trails.frustumCulled=false;trails.renderOrder=2;
  trails.onBeforeRender=renderer=>{height.value=renderer.domElement.height};
  scene.add(trails);
  function step(progress){age.value=progress;trails.visible=progress<1}
  function start(origin,amount=count,direction,gain=1,ice=0){
    cold.value=ice;
    trails.position.copy(origin);geometry.instanceCount=Math.min(count,amount);
    if(direction)impulse.value.copy(direction).normalize();
    else impulse.value.set(0,0,0);
    strength.value=gain;
    step(0);
  }
  return {start,step};
}
