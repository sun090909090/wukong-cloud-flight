import * as T from 'three';
import {cloneSkinnedFighter} from './gate-enemy-motion.js?v=storm-god';
import {createLightningStrokes,discharge} from './yangjian-thunder.js?v=gold-seal';

export const eclipse = {
  lock:1.12, coreHit:2.52, ringHit:4.28, duration:5.52,
  core:3.2, outer:8.6
};

const ease=T.MathUtils.smoothstep;
const strikes=10;
const strikeRadius=6.1;
const ice=[.095,.56,1],silver=[.61,.95,1],amber=[1,.54,.12];

export function createEclipse(scene,layer,depth,emission){
  const root=new T.Group();
  root.name='天眼·万象归墟';
  root.visible=false;
  layer.add(root);
  const target=new T.Vector3();
  const apparition=new T.Group();
  apparition.name='万象归墟·云中神像';
  apparition.visible=false;
  scene.add(apparition);
  const stone=new T.MeshLambertMaterial({
    color:0x426083,emissive:0x2e465e,transparent:true,opacity:0,depthWrite:false
  });
  let idol;
  const behind=new T.Vector3();
  const uniforms={
    ...depth,age:{value:0},openEye:{value:0},power:{value:0},
    coreTime:{value:0},ringTime:{value:0},locked:{value:0},
    innerRadius:{value:eclipse.core},outerRadius:{value:eclipse.outer}
  };
  const common=`
    varying vec2 p;
    uniform float age,openEye,power,coreTime,ringTime,locked,innerRadius,outerRadius;
    ${emission}
    const float tau=6.2831853;
    const vec3 gold=vec3(1.,.43,.068), ivory=vec3(1.,.86,.46);
    const vec3 tide=vec3(.006,.30,.42), cyan=vec3(.32,.60,1.);
    float glow(float d,float w){return exp(-abs(d)/max(.0001,w));}
    float strand(float d,float w){return glow(d,max(w,.54*fwidth(d)));}
    float tick(float x){return abs(fract(x+.5)-.5);}
    float pulse(float t){return smoothstep(-.085,0.,t)*exp(-max(0.,t)*4.);}
    float hash(float n){return fract(sin(n*73.15+13.3)*4375.837);}
  `;
  const plane=new T.PlaneGeometry(2,2);
  function effect(name,fragment,geometry=plane,Shape=T.Mesh){
    const material=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
      blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor,
      vertexShader:`
        varying vec2 p;
        varying float eyeDepth;
        void main(){
          p=uv*2.-1.;
          vec4 view=modelViewMatrix*vec4(position,1.);
          eyeDepth=-view.z;
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:common+fragment
    });
    material.forceSinglePass=true;
    const mesh=new Shape(geometry,material);
    mesh.name=name;
    root.add(mesh);
    return mesh;
  }

  const eye=effect('日轮与重瞳',`
    void main(){
      float r=length(p),a=atan(p.y,p.x+.00001)/tau;
      float flash=pulse(coreTime)+pulse(ringTime);
      float turn=a+.042*age;
      float spoke=tick(24.*turn);
      float ray=hash(floor(turn*312.));
      float corona=glow(r-.62,.078+.078*ray)*(.24+.76*ray);
      float halo=strand(r-.615,.003)+.54*strand(r-.64,.002);
      halo+=.65*strand(r-.52,.003)+.42*strand(r-.55,.001);
      halo+=strand(spoke,.043)*smoothstep(.54,.565,r)*(1.-smoothstep(.58,.60,r));
      float diamond=tick((a-.031*age)*12.)*.30+abs(r-.62);
      halo+=strand(diamond-.049,.003)+.78*glow(diamond,.02);
      float blades=glow(spoke,.019)*glow(r-.64,.077);
      float winds=abs(r-.405-.045*sin(tau*6.*turn));
      vec3 color=gold*(.68*corona+1.35*blades)+ivory*halo;
      color+=tide*(glow(winds,.028)+.6*glow(r-.5,.13));
      // A pair of arched lids opens around a radially striated iris.
      vec2 q=p*vec2(1.,1./max(.035,openEye));
      float lid=abs(q.y)-.184+.575*q.x*q.x;
      float iris=length(q);
      float mask=1.-smoothstep(-.006,.008,lid);
      float pupil=length(q*vec2(4.3,1.));
      float fibre=.48+.28*sin(488.*a+iris*45.+sin(a*51.))+.24*sin(972.*a-iris*72.-age*3.);
      color*=1.-mask;
      color+=gold*(1.3*glow(lid,.047)+glow(iris-.15,.066)*fibre*3.)*mask*smoothstep(.097,.14,pupil);
      color+=ivory*(1.85*strand(lid,.006)+mask*(strand(iris-.16,.004)+strand(pupil-.12,.009)));
      color+=gold*glow(lid,.029)*1.14;
      color+=ivory*glow(p.y,.006)*glow(p.x,.51)*(.32+flash);
      color+=gold*flash*glow(r,.29)*6.;
      emit(color*power*(1.-smoothstep(.8,.997,r)));
    }`);

  const mark=effect('归墟双界',`
    void main(){
      float r=length(p)*(outerRadius+.65),a=atan(p.y,p.x+.00001)/tau;
      float ring=step(0.,coreTime);
      float edge=mix(innerRadius,outerRadius,ring);
      float band=step(r,edge)*mix(1.,step(innerRadius,r),ring);
      float timer=mix(-coreTime/(${eclipse.coreHit-eclipse.lock}),-ringTime/(${eclipse.ringHit-eclipse.coreHit}),ring);
      float countdown=mix(innerRadius*ring,edge,clamp(timer,0.,1.));
      float flash=pulse(coreTime)+pulse(ringTime);
      float spin=a+age*.057;
      float line=strand(r-innerRadius,.038)+ring*strand(r-outerRadius,.045);
      float runes=tick(12.*spin)*1.32+abs(r-edge+.43);
      float arcs=glow(r-edge+.76,.034)*step(.14,tick(spin*12.));
      float crossRay=glow(tick((a-age*.028)*24.),.04)*glow(r-edge+.46,.24);
      // Leave the clouds visible between the outer warning and the safe center.
      vec3 tint=vec3(1.,.16,.025)*(1.-ring);
      vec3 color=tint*band*(.34+.16*sin(5.*r-8.*age)+flash+.74*glow(r-countdown,.25));
      color+=mix(gold,cyan*.46,ring)*(line*1.65+crossRay+arcs+.92*strand(runes-.30,.032));
      color+=ivory*band*strand(r-countdown,.033)*locked;
      color+=gold*glow(r-innerRadius,.15)*.74;
      color+=ivory*glow(r-innerRadius,.026)*1.6;
      float embers=.34+.66*(1.-smoothstep(.04,1.15,coreTime));
      float scroll=tick(12.*(a+.035*age));
      float spell=strand(r-innerRadius*.81,.022)+.66*strand(r-innerRadius*.58,.027);
      spell+=.80*strand(r-innerRadius*.88+.13*sin(a*75.4),.019);
      spell+=glow(scroll,.053)*glow(r-innerRadius*.71,.14);
      vec3 flare=ivory*glow(r,.33)*2.7+gold*glow(r,.93)*1.6;
      color+=(gold*spell*.72+flare)*step(0.,coreTime)*embers;
      color+=cyan*.32*ring*glow(r-outerRadius,.08);
      // Local pools of light under the downstrokes, inside the damage band.
      float angle=tick(a*${strikes}.0)*tau/${strikes}.0;
      vec2 delta=vec2(r-${strikeRadius},angle*${strikeRadius});
      float splash=glow(length(delta),.51)+glow(delta.x,.055)*glow(delta.y,.86);
      float ripple=glow(length(delta)-max(0.,ringTime)*4.2,.072);
      color+=band*ring*cyan*(splash*(.35+4.*pulse(ringTime))+ripple*pulse(ringTime)*1.8);
      float shock=coreTime<1.?coreTime:ringTime;
      color+=ivory*glow(r-13.*max(0.,shock),.15)*pulse(shock)*2.;
      emit(color*smoothstep(.68,1.04,age)*(1.-smoothstep(.06,.52,ringTime)));
    }`);
  mark.scale.setScalar(eclipse.outer+.65);
  mark.rotation.x=-Math.PI/2;

  const beam=effect('天眼金芒',`
    void main(){
      float y=p.y*.5+.5,flash=pulse(coreTime);
      float release=smoothstep(-.018,.12,coreTime);
      float trace=release*(.71+.29*exp(-max(coreTime,0.)*1.55))*(1.-smoothstep(.02,.43,ringTime));
      float twitch=.042*trace*sin(y*24.-age*21.)+.017*sin(y*86.+age*36.);
      float x=p.x-twitch;
      float taper=.53+.47*sin(y*3.14159);
      float width=.012+taper*(.19*flash+.081*trace);
      float roots=0.;
      for(int i=0;i<4;i++){
        float j=float(i);
        float arm=sin(12.*y+1.57*j+age*(5.1+.3*j))*(.045+.16*taper)*trace;
        arm+=.038*sin(y*(42.+j*9.)-age*22.+j*11.)*trace;
        roots+=glow(x-arm,.013)*(.62+.38*sin(y*98.+age*30.+j));
      }
      float hot=glow(x,width)*(.48+4.7*flash+1.93*trace);
      vec3 color=gold*(hot+roots*(.8*trace+1.55*flash)+glow(x,.32)*flash*2.3);
      color+=ivory*glow(x,width*.35)*(.61+2.6*flash+trace);
      float fade=(1.-smoothstep(.09,.44,ringTime))*(1.-smoothstep(.72,1.,abs(p.x)));
      emit(color*locked*fade);
    }`);

  const wall=effect('青霄雷瀑',`
    void main(){
      float a=p.x*.5+.5,y=p.y*.5+.5;
      float flash=pulse(ringTime);
      float seed=hash(floor(a*96.));
      float thread=tick(a*96.);
      float rain=glow(thread,.068)*glow(fract(y*.7+age*1.6+seed)-.5,.067);
      float current=glow(fract(a*20.-.34*age+.22*sin(y*15.+age*4.))-.5,.067);
      vec3 color=cyan*(rain*(1.25+flash)+current*glow(y,.15)*(.43+.9*flash));
      color*=.42;
      emit(color*smoothstep(.08,.57,coreTime)*(1.-smoothstep(.14,.72,ringTime))*(1.-smoothstep(.06,1.,y)));
    }`,new T.CylinderGeometry(1,1,1,112,1,true));

  // One point buffer for the rising embers and the debris thrown out by both hits.
  const seed=new Float32Array(540*3);
  for(let i=0;i<seed.length;i++)seed[i]=((i+1)*.61803399*(i+37))%1;
  const dustGeometry=new T.BufferGeometry();
  dustGeometry.setAttribute('position',new T.BufferAttribute(seed,3));
  const dust=effect('星火',`
    void main(){
      vec2 d=gl_PointCoord-.5;
      float spark=glow(length(d),.14)+.45*glow(d.x,.045)*glow(d.y,.31);
      emit(mix(gold,cyan,step(0.,coreTime))*spark*power*2.);
    }`,dustGeometry,T.Points);
  dust.material.vertexShader=`
    uniform float age,coreTime,ringTime;
    uniform vec2 targetSize;
    varying float eyeDepth;
    void main(){
      float t=max(0.,ringTime>=0.?ringTime:coreTime);
      float a=position.x*6.283185+age*.48;
      float r=position.y*8.+t*position.z*5.;
      float h=fract(position.z+age*.28)*7.+t*(9.*position.y-6.*t);
      vec4 view=modelViewMatrix*vec4(r*cos(a),h,r*sin(a),1.);
      eyeDepth=-view.z;
      gl_Position=projectionMatrix*view;
      gl_PointSize=clamp(targetSize.y*(.022+.064*position.z)/max(1.,eyeDepth),1.,8.);
    }`;
  dust.frustumCulled=false;

  // Each site needs up to 136 main, 104 secondary and 65 ground segments.
  const arcs=createLightningStrokes(root,depth,emission,'归墟·十方落雷',strikes*350+420,true);
  Object.assign(arcs.strokes.material,{
    transparent:true,forceSinglePass:true,depthWrite:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.ZeroFactor
  });
  const foot=new T.Vector3(),top=new T.Vector3(),tip=new T.Vector3(),screen=new T.Vector3();
  function lightning(camera){
    const core=uniforms.coreTime.value,ring=uniforms.ringTime.value;
    arcs.begin();
    if(core>-.28&&core<1.72){
      arcs.view.subVectors(camera.position,target).normalize();
      const strength=discharge(core)+.24*ease(core,-.28,0)*(1-ease(core,.28,1.72));
      for(const sign of [-1,1]){
        top.copy(eye.position).addScaledVector(side,sign*(.9+.4*Math.sin(core*6)));
        arcs.bolt(top,target,32+sign,.23,2.6*strength,amber,true,2);
      }
      if(core>=0&&core<.53)arcs.bolt(eye.position,target,36,.26,3.1*strength,[1,.83,.43],true,2);
    }
    if(core>.16&&ring<.68){
      const charge=ease(core,.16,1.66);
      for(let i=0;i<strikes;i++){
        const angle=i*2*Math.PI/strikes,dx=Math.cos(angle),dz=Math.sin(angle);
        foot.set(target.x+strikeRadius*dx,target.y+.13,target.z+strikeRadius*dz);
        screen.copy(foot).project(camera);
        // Keep nearby channels at the sides of the shot, clear of the player.
        const weight=.14+.86*ease(Math.abs(screen.x),.09,.46);
        const seed=19.4+i*3.71;
        const age=ring-(i%3)*.027;
        const flash=discharge(age);
        const afterglow=1-ease(age,.16,.58);
        const leader=.5+.5*Math.sin(12*core+seed);
        const energy=weight*(.72*charge+1.38*charge*leader+4.65*flash)*afterglow;
        arcs.view.subVectors(camera.position,foot).normalize();
        const height=(2.1+5.8*charge+1.55*leader)*charge+10*ease(age,-.19,0);
        top.set(foot.x+dx*height*.22,foot.y+height,foot.z+dz*height*.22);
        arcs.bolt(top,foot,seed,.34+.19*flash,energy,ice,true,2);
        if(age<-.17||age>.52)continue;
        tip.set(top.x-dz*1.56,top.y,top.z+dx*1.56);
        arcs.bolt(tip,foot,seed+.83,.18,energy*.58,silver);
        tip.copy(foot);
        tip.y+=1.1;
        arcs.line(foot,tip,1.52,silver,flash*.85,.08);
        for(const sign of [-1,1]){
          tip.set(foot.x-sign*dz*2.82,foot.y+.08,foot.z+sign*dx*2.82);
          arcs.bolt(foot,tip,seed+sign,.15,energy*.69,ice);
        }
      }
    }
    arcs.finish();
  }

  const axis=new T.Vector3(),side=new T.Vector3(),normal=new T.Vector3(),basis=new T.Matrix4();
  return {
    target,
    lightning,
    get active(){return root.visible},
    get shade(){return root.visible?uniforms.power.value:0},
    get warning(){
      if(!root.visible)return '';
      if(uniforms.age.value<eclipse.lock)return '天眼 · 万象归墟';
      if(uniforms.coreTime.value<0)return '天眼锁定 · 疾跑出圈';
      return uniforms.ringTime.value<0?'外环雷暴 · 回到中心':'';
    },
    reset(){root.visible=apparition.visible=false},
    draw(t,enemy,camera){
      const boss=enemy.anchor.position;
      if(!root.visible){
        // Place the spirit behind the live boss in world space once. It
        // stays in the cloud bank while the camera and the player move.
        behind.subVectors(camera.position,boss).setY(0).normalize();
        apparition.position.copy(boss).addScaledVector(behind,-25);
        apparition.position.y+=.65;
        apparition.rotation.y=Math.atan2(behind.x,behind.z);
        if(!idol){
          idol=cloneSkinnedFighter(enemy.body);
          idol.position.set(0,0,0);idol.rotation.set(0,0,0);
          idol.scale.multiplyScalar(8.5);
          const weapon=idol.getObjectByName(enemy.weapon.name);
          if(weapon)weapon.visible=false;
          idol.traverse(part=>{
            if(!part.isMesh)return;
            part.material=stone;
            part.castShadow=part.receiveShadow=false;
            part.frustumCulled=false;
          });
          apparition.add(idol);
        }
      }
      root.visible=apparition.visible=true;
      const core=t-eclipse.coreHit,ring=t-eclipse.ringHit;
      uniforms.age.value=t;
      uniforms.power.value=ease(t,0,.84)*(1-ease(ring,.08,1.12));
      stone.opacity=.29*ease(t,.08,.91)*(1-ease(ring,.21,1.09));
      uniforms.openEye.value=ease(t,.35,1.27)*(1-ease(ring,.04,.78));
      uniforms.locked.value=ease(t,eclipse.lock-.05,eclipse.lock+.14);
      uniforms.coreTime.value=core;
      uniforms.ringTime.value=ring;
      normal.subVectors(camera.position,boss).setY(0).normalize();
      eye.position.copy(boss).addScaledVector(normal,-5);
      const dive=ease(core,-.3,.75);
      eye.position.y+=6.65-1.82*dive;
      eye.quaternion.copy(camera.quaternion);
      eye.scale.setScalar((7.45-1.44*dive)*(.65+.35*ease(t,0,1.18)));
      mark.position.copy(target);
      mark.position.y+=.11;
      dust.position.copy(target);
      beam.visible=t>eclipse.lock-.05&&ring<.44;
      axis.subVectors(eye.position,target);
      beam.scale.set(1.85,axis.length()*.5,1);
      axis.normalize();
      beam.position.lerpVectors(eye.position,target,.5);
      normal.subVectors(camera.position,beam.position);
      side.crossVectors(axis,normal).normalize();
      normal.crossVectors(side,axis);
      beam.quaternion.setFromRotationMatrix(basis.makeBasis(side,axis,normal));
      wall.visible=core>.08&&ring<.72;
      const height=2.5+4*ease(core,.12,1.74)+6*Math.exp(-Math.abs(ring)*6);
      wall.position.copy(target);
      wall.position.y+=height*.5;
      wall.scale.set(strikeRadius,height,strikeRadius);
    }
  };
}
