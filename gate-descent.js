import * as T from 'three';
import {createLegion} from './gate-legion.js?v=comet';

const {smoothstep:ease,lerp}=T.MathUtils;

// The world scrolls past the player. Keep the light train in the same
// coordinates as the clouds until the instant each sample is projected.
function lightTrain(scene){
  const count=46,points=new Float32Array(count*6),uv=[],indices=[];
  const history=Array.from({length:count},()=>({p:new T.Vector3(),at:-5}));
  for(let i=0;i<count;i++){
    const k=i*2;
    uv.push(-1,i/(count-1),1,i/(count-1));
    if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
  }
  const geo=new T.BufferGeometry();
  const coords=new T.BufferAttribute(points,3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',coords);geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);
  const power={value:0},phase={value:0};
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{power,phase},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 q;
    void main(){q=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;uniform float power,phase;
    void main(){
      float t=q.y;
      float x=q.x+.09*sin(19.*t+phase*7.)*t;
      float strands=.5+.5*sin(43.*x+3.*sin(9.*x+11.*t)+9.*t-phase*9.);
      float f=pow(1.-t,1.58)*(1.-smoothstep(.7,1.,abs(x)));
      vec3 c=vec3(1.,.19,.013)*exp(-abs(x)*4.)*(.8+strands*strands*2.);
      c+=vec3(3.,1.77,.62)*exp(-abs(x)*24.);
      gl_FragColor=vec4(c,f*power);
      #include <colorspace_fragment>
    }`
  }));
  mesh.frustumCulled=false;mesh.visible=false;mesh.material.forceSinglePass=true;
  scene.add(mesh);
  const side=new T.Vector3(),delta=new T.Vector3(),view=new T.Vector3(),p=new T.Vector3();
  let last=-1;
  return (tip,camera,t,dist,energy)=>{
    mesh.visible=energy>.002;
    if(!mesh.visible){last=-1;return}
    if(last<0||t<last){
      for(const h of history){h.p.copy(tip);h.p.z-=dist;h.at=t}
    }else if(t>last)history.unshift(history.pop());
    last=t;
    history[0].p.copy(tip);history[0].p.z-=dist;history[0].at=t;
    phase.value=t;power.value=energy;
    let j=1;
    for(let i=0;i<count;i++){
      const f=i/(count-1),at=t-f*.37;
      while(j<count-1&&history[j].at>at)j++;
      const a=history[j-1],b=history[j];
      p.lerpVectors(a.p,b.p,Math.min(1,(a.at-at)/Math.max(.0001,a.at-b.at)));p.z+=dist;
      view.subVectors(camera.position,p);
      delta.subVectors(a.p,b.p);
      side.crossVectors(view,delta).normalize().multiplyScalar((.16+.66*f)*Math.min(1.84,1.+energy*.23));
      coords.setXYZ(i*2,p.x-side.x,p.y-side.y,p.z-side.z);
      coords.setXYZ(i*2+1,p.x+side.x,p.y+side.y,p.z+side.z);
    }
    coords.needsUpdate=true;
  };
}

function createLance(scene){
  const gain={value:0},clock={value:0};
  const mesh=new T.Mesh(new T.PlaneGeometry(2,1),new T.ShaderMaterial({
    uniforms:{gain,clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`varying vec2 q;
      void main(){
        q=vec2(position.x,uv.y);
        vec4 v=modelViewMatrix*vec4(0.,uv.y,0.,1.);
        v.x+=position.x*(2.2+uv.y*4.7);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`varying vec2 q;uniform float gain,clock;
      void main(){
        float d=abs(q.x);
        float flares=pow(.5+.5*sin(q.x*76.+sin(q.y*9.+clock*31.)+q.y*4.),6.);
        vec3 light=vec3(1.,.32,.083)*exp(-d*5.8)*(.71+flares*.31)+vec3(4.,2.95,2.1)*exp(-d*16.);
        // Back scatter in the descending column turns the surrounding
        // vapour silver-white, leaving a narrow core of hot metal.
        light+=vec3(.43,.58,.97)*exp(-d*2.9)*smoothstep(.10,.35,q.y)*(.76+.24*flares);
        float rim=smoothstep(0.,.044+d*.066,q.y);
        gl_FragColor=vec4(light,gain*rim*(1.-smoothstep(.21,1.,q.y))*(1.-smoothstep(.65,.97,d)));
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled=false;mesh.visible=false;mesh.material.forceSinglePass=true;scene.add(mesh);
  return (pos,dive,after)=>{
    const amount=ease(dive,.765,.938)*(1-ease(after,.04,.46));
    mesh.visible=amount>0;
    mesh.position.copy(pos);mesh.position.y-=.42+1.5*ease(dive,.95,1);
    mesh.scale.y=27;gain.value=amount*(2.55+6*ease(dive,.91,1));clock.value=dive*2.75+after;
  };
}

// Ice crystals stream past the lens in the opposite direction to the
// rider. Project the length of each exposure like a moving point of light.
function createSlipstream(scene){
  const count=680,geo=new T.InstancedBufferGeometry();
  geo.copy(new T.PlaneGeometry(2,2));
  let state=13589;
  const seeds=Float32Array.from({length:4*count},()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296));
  geo.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  geo.instanceCount=count;
  const time={value:0},fall={value:0},strength={value:0};
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{time,fall,strength},transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      attribute vec4 seed;
      uniform float time,fall,strength;
      varying float fade,heat;
      varying vec2 q;
      void main(){
        float t=fract(seed.w+time*(.59+.21*seed.y));
        float a=6.283185*seed.x;
        vec2 disc=vec2(cos(a),sin(a))*(1.02+seed.y*6.7);
        vec3 dir=normalize(vec3(-.035,fall-.09,1.-abs(fall)*.97));
        vec3 p=vec3(disc.x,1.+disc.y*dir.z,-disc.y*dir.y)+dir*(t-.6)*26.;
        vec4 v=modelViewMatrix*vec4(p,1.);
        vec3 velocity=mat3(modelViewMatrix)*dir;
        vec2 along=velocity.xy+v.xy*velocity.z/max(.15,-v.z);
        vec2 axis=normalize(along+vec2(.00001));
        float size=.003+.021*pow(seed.z,7.);
        v.xy+=position.y*(along*(.06+.44*abs(fall)+.14*seed.y)+axis*size)+vec2(axis.y,-axis.x)*size*position.x;
        gl_Position=projectionMatrix*v;
        q=position.xy;
        heat=smoothstep(.76,.96,seed.z);
        fade=strength*smoothstep(0.,.22,t)*(1.-smoothstep(.76,1.,t))*smoothstep(.45,2.,-v.z);
        fade*=.10+.52*heat;
      }`,
    fragmentShader:`
      varying float fade,heat;varying vec2 q;
      void main(){
        vec3 light=mix(vec3(.63,.86,1.4),vec3(2.2,1.12,.48),heat);
        gl_FragColor=vec4(light,fade*exp(-dot(q,q)*4.));
        #include <colorspace_fragment>
      }`
  }));
  mesh.name='风中飞霜';mesh.material.forceSinglePass=true;mesh.frustumCulled=false;mesh.visible=false;
  scene.add(mesh);
  return (p,t,dive)=>{
    strength.value=ease(t,.51,1.19)*(1-ease(dive,.73,.82));
    mesh.visible=strength.value>0;
    if(!mesh.visible)return;
    time.value=t;
    fall.value=ease(dive,.21,.38)-.92*(1-ease(t,1.01,1.91));
    mesh.position.copy(p);
  };
}

export function createDescent(scene,reflection,fx,view){
  const legion=createLegion(scene,reflection,view);
  const lance=createLance(scene),train=lightTrain(scene),drift=createSlipstream(scene);
  const oldTip=new T.Vector3(),oldHand=new T.Vector3(),hand=new T.Vector3();
  const landing=new T.Vector3(),down=new T.Vector3(0,-1,0);
  const glow=new T.PointLight(0xff7825,0,7,2);scene.add(glow);
  let struck=false,tracing=false;
  return {
    load:legion.load,
    reset(){
      glow.intensity=0;struck=tracing=false;
      train(null,null,0,0,0);lance(landing,0,0);drift(landing,0,0);
    },
    backdrop(time,dist,duel){legion.update(time,dist,fx.wave,duel)},
    update(dt,camera,hero,tip,heel,dist,t,dive,after,swing,broken,contact){
      fx.step(dt,camera);
      const launch=ease(t,.46,.88)*(1-ease(t,1.97,2.93));
      const charge=ease(dive,.025,.195)*(1-ease(after,.98,1.69));
      const catchLight=ease(dive,.04,.18)*(1-ease(dive,.244,.36));
      const swipe=swing!==null&&swing>.105&&swing<.44;
      const stroke=swipe||dive>.704&&dive<.768||t>1.39&&t<2.26;
      const energy=Math.max(charge,launch,swipe?1:0);
      hand.lerpVectors(heel,tip,.35);
      const speed=tip.distanceTo(oldTip)/Math.max(dt,.001);
      fx.follow(hero.position,tip,heel,energy>0?'HeavyAttack':null,.10+.37*energy,speed,stroke);
      if(stroke&&tracing)fx.trace(tip,hand,oldTip,oldHand,0,1,.83);
      if(!stroke&&tracing)fx.cut();
      tracing=stroke;oldHand.copy(hand);oldTip.copy(tip);
      if(broken)fx.impact(contact,camera,1.27,down);
      if(!struck&&dive>=1){
        struck=true;
        landing.copy(hero.position);landing.y=16.84;
        fx.release(landing,camera);fx.impact(landing,camera,1.42,down);
      }
      glow.position.copy(tip);
      glow.intensity=energy*8+17*catchLight+36*ease(dive,.82,1)*(1-ease(after,1.18,1.63));
      train(tip,camera,t,dist,(energy+3.4*catchLight)*(1-ease(dive,.70,.82)));
      lance(hero.position,dive,after);
      drift(hero.position,t,dive);
    }
  };
}

// Framing for the two scripted portions only. The chase camera remains
// unobstructed at both player-controlled rings and the flying rock encounters.
export function flightShot(camera,look,hero,t,dist,dive,after,vx){
  const p=hero.position,wide=Math.max(1,1.12/camera.aspect);
  function shot(dx,dy,dz,targetY,lens,roll=0){
    camera.position.set(p.x+dx*wide,p.y+dy*wide,p.z+dz*wide);
    look.set(p.x,p.y+targetY,p.z);
    camera.lookAt(look);camera.rotateZ(roll);
    camera.fov=lens;camera.updateProjectionMatrix();
  }
  if(dive>=1){
    if(after<.21)shot(1.36,1.72,-15.5,2.42,50,.024*Math.sin(after*108));
    else if(after<1.07){
      const rise=1-Math.pow(1-(after-.21)/.86,2);
      shot(3+2*rise,12+15*rise,10+6*rise,0,53+6*rise,.06*(1-rise));
    }else if(after<2.18){
      const pull=ease(after,1.07,2.19);
      shot(-1.25-pull,.89+pull*.12,-2.44-pull*2.39,.61+.55*pull,42);
    }else shot(0,.83,9.9,3.64,55);
  }else if(dive>.765){
    const floor=16.76-p.y;
    shot(1.36,floor+1.72,-15.5,2.42+floor*.38,50);
  }else if(dive>.245){
    const close=ease(dive,.245,.72);
    shot(-1.42+1.16*close,1.56-1.28*close,-5.65+3.55*close,1.03+.57*close,46-5*close,.062*(1-close));
  }else if(dist<36){
    // Push up with the jump, let the rider race away, then catch up just
    // before passing through the first solar ring.
    const push=ease(t,0,.94),rise=ease(t,.37,1.27),pull=ease(t,1.37,2.85);
    const follow=ease(dist,15,30),release=ease(dist,31,36);
    // Limit the pullback on a phone, keeping the trail in the lower frame
    // and all four guardians in the narrow field of view.
    const portrait=1-ease(camera.aspect,.50,1.16);
    const reach=lerp(lerp(21.2*(1-.55*portrait),4.62,follow),7.50,release);
    const side=lerp(lerp(2.07,1.44,follow),0,release)*(1-.74*portrait);
    const height=lerp(lerp(2.05-.87*portrait,1.28,follow),2.13,release);
    shot(lerp(3.3*push,side,pull),lerp(1.82-3.64*rise,height,pull),
      lerp(22.8-17.86*push,reach,pull),lerp(4.05-2.29*push-1.29*rise,1.03+.33*release+.23*(1-follow),pull),
      55-7*push*(1-pull)+7*pull*(1-follow),-.035*push*(1-pull)+.071*pull*(1-follow)-.007*vx*pull);
  }else{
    const profile=ease(dist,36,41)*(1-ease(dist,45,52));
    const crest=ease(dist,64.1,68);
    const lateral=-3.88*profile+2.63*crest;
    const y=2.13-1.41*profile+1.95*crest;
    shot(lateral,y,7.50-2.65*profile-2.98*crest,1.36+.43*profile-.27*crest,55-9*crest,
      -.115*profile+.265*crest-.007*vx);
  }
}
