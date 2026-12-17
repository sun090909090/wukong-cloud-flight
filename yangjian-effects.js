import {createNova} from './yangjian-nova.js';
import {createEclipse} from './yangjian-eclipse.js?v=showcase1';
import {createArray} from './yangjian-array.js?v=gold-light1';
import * as T from 'three';
import {createStormField} from './yangjian-storm-field.js?v=storm-light';
import {createThunder,discharge} from './yangjian-thunder.js?v=eye-light';
import {createSpirits} from './yangjian-spirits.js?v=half-health-aim';
import {createStaffSlash} from './staff-slash.js?v=sigil-light';
import {createJudgment} from './yangjian-judgment.js';

const vertex=`
  varying vec2 p;
  varying float eyeDepth;
  void main(){
    p=uv*2.-1.;
    vec4 view=modelViewMatrix*vec4(position,1.);
    eyeDepth=-view.z;
    gl_Position=projectionMatrix*view;
  }
`;

const emission=`
  uniform sampler2D opaqueDepth;
  uniform vec2 targetSize;
  varying float eyeDepth;
  void emit(vec3 rgb){
    if(max(rgb.r,max(rgb.g,rgb.b))<.008)discard;
    if(gl_FragCoord.z>texture2D(opaqueDepth,gl_FragCoord.xy/targetSize).r+.00003)discard;
    gl_FragColor=vec4(rgb,min(1.,eyeDepth/32.));
  }
`;

export function createYangjianEffects(scene,reflection,{emissionLayer,floor}={}){
  const spirits=createSpirits(scene,reflection);
  const trail=createStaffSlash(scene,{cool:true});
  emissionLayer?.add(trail.emissionScene);
  const {lifetime,core}=trail.tune;
  const opaqueDepth={value:null},targetSize={value:new T.Vector2()};
  const depthUniforms={opaqueDepth,targetSize};
  const eclipse=floor===undefined?null:createEclipse(scene,trail.emissionScene,depthUniforms,emission);
  const array=floor===undefined?null:createArray(trail.emissionScene,floor,depthUniforms,emission);
  const thunder=createThunder(trail.emissionScene,depthUniforms,emission);
  const light=new T.PointLight(0x81ccff,0,6.5,2);
  const field=createStormField(trail.emissionScene,depthUniforms,emission,light);
  const weatherField=createStormField(trail.emissionScene,depthUniforms,emission,light,true);
  const nova=createNova(trail.emissionScene,depthUniforms,emission,light);
  const judgment=createJudgment(trail.emissionScene,depthUniforms,emission);
  const plane=new T.PlaneGeometry(2,2);
  const cue=new T.Group();
  cue.name='杨戬出招预警';
  const warning=new T.Mesh(plane,new T.ShaderMaterial({
    vertexShader:vertex,depthWrite:true,side:T.DoubleSide,
    uniforms:{...depthUniforms,kind:{value:0},weight:{value:0}},
    fragmentShader:`
      ${emission}
      varying vec2 p;
      uniform float kind,weight;
      void main(){
        float r=length(p);
        float disk=1.-smoothstep(.96,1.,r);
        float rim=exp(-pow(abs(r-.954)*48.,2.));
        float lane=(1.-smoothstep(.8,.96,abs(p.x)))*(1.-smoothstep(.84,1.,abs(p.y)));
        float rails=exp(-pow((abs(p.x)-.81)*24.,2.))*lane;
        float sweep=step(.39,-p.y/max(r,.01));
        float alpha=kind<.5?lane*(.13+rails*.83):disk*(.11+rim*.82)*(kind<1.5?sweep:1.);
        vec3 color=mix(vec3(.08,.39,.68),vec3(.47,.84,1.),clamp(alpha,0.,1.));
        if(kind>2.5){
          float iris=exp(-pow(abs(r-.74)*78.,2.))*(.5+.5*cos(atan(p.y,p.x)*12.));
          color=mix(vec3(.78,.11,.028),vec3(1.,.49,.19),alpha);
          alpha+=.52*iris;
        }
        emit(color*weight*alpha*1.08);
      }
    `
  }));
  warning.rotation.x=-Math.PI/2;
  cue.add(warning);cue.visible=false;trail.emissionScene.add(cue);

  const ring=new T.Mesh(plane,new T.ShaderMaterial({
    vertexShader:vertex,depthWrite:true,side:T.DoubleSide,
    uniforms:{...depthUniforms,age:{value:1},golden:{value:false},crimson:{value:false}},
    fragmentShader:`
      ${emission}
      varying vec2 p;
      uniform float age;
      uniform bool golden,crimson;
      void main(){
        float r=length(p),angle=atan(p.y,p.x);
        float wave=.18+.73*pow(age,.65);
        float breaks=.66+.19*sin(angle*11.+age*8.)+.15*sin(angle*29.);
        float edge=r-wave;
        float core=exp(-edge*edge*2200.);
        float haze=exp(-pow((edge+.036)*18.,2.))*breaks;
        float echo=exp(-pow((edge+.094)*46.,2.))*breaks;
        float fade=(1.-smoothstep(.12,1.,age))*(1.-smoothstep(.94,1.,r));
        emit((crimson?mix(vec3(1.,.025,.008),vec3(1.,.44,.21),core):golden?mix(vec3(1.,.28,.025),vec3(1.,.82,.41),core):mix(vec3(.13,.53,.93),vec3(.72,.91,1.),core))
          *fade*(core*1.24+haze*.38+echo*.50));
      }
    `
  }));
  ring.name='杨戬震云冲击波';ring.rotation.x=-Math.PI/2;ring.visible=false;trail.emissionScene.add(ring);
  const strength={value:0};
  const streak=new T.Mesh(plane,new T.ShaderMaterial({
    vertexShader:vertex,depthWrite:true,side:T.DoubleSide,
    uniforms:{...depthUniforms,strength},
    fragmentShader:`
      ${emission}
      varying vec2 p;
      uniform float strength;
      void main(){
        float u=p.x*.5+.5;
        float envelope=smoothstep(0.,.42,u)*(1.-smoothstep(.86,1.,u));
        float core=exp(-pow(p.y*9.,2.))*.61;
        float flare=exp(-pow(p.y*2.8,2.))*.24;
        float filaments=exp(-pow((abs(p.y)-mix(.59,.12,u))*13.,2.))*.28;
        emit(mix(vec3(.10,.50,1.),vec3(.73,.91,1.),core)
          *strength*envelope*(core+flare+filaments));
      }
    `
  }));
  streak.name='掠云突刺锋芒';streak.visible=false;trail.emissionScene.add(streak);
  const along=new T.Vector3(),toward=new T.Vector3(),across=new T.Vector3(),basis=new T.Matrix4();
  light.name='杨戬兵刃冷光';scene.add(light);
  const age=ring.material.uniforms.age;
  // Keep two frozen skeletons, sharing geometry with the live actor. Borrowing
  // its skeleton directly would make both afterimages follow the current pose.
  const echoes=[];
  function snapshot(source,index){
    if(!echoes[index]){
      const ghost=new T.SkinnedMesh(source.geometry,new T.ShaderMaterial({
        uniforms:{...depthUniforms,fade:{value:0}},
        vertexShader:`
          #include <common>
          #include <skinning_pars_vertex>
          varying float eyeDepth,edge;
          void main(){
            #include <beginnormal_vertex>
            #include <skinbase_vertex>
            #include <skinnormal_vertex>
            #include <begin_vertex>
            #include <skinning_vertex>
            vec4 view=modelViewMatrix*vec4(transformed,1.);
            eyeDepth=-view.z;
            edge=1.-abs(dot(normalize(normalMatrix*objectNormal),normalize(view.xyz)));
            gl_Position=projectionMatrix*view;
          }
        `,
        fragmentShader:`
          ${emission}
          varying float edge;
          uniform float fade;
          void main(){
            emit(vec3(1.,.54,.13)*(.19+1.7*edge*edge)*fade);
          }
        `
      }));
      ghost.name='云中换影';ghost.frustumCulled=false;ghost.matrixAutoUpdate=false;
      const bones=source.skeleton.bones.map(()=>new T.Bone());
      ghost.bind(new T.Skeleton(bones,source.skeleton.boneInverses),source.bindMatrix);
      echoes[index]=ghost;trail.emissionScene.add(ghost);
    }
    const ghost=echoes[index];
    ghost.matrix.copy(source.matrixWorld);ghost.matrixWorldNeedsUpdate=true;
    ghost.skeleton.bones.forEach((bone,i)=>bone.matrixWorld.copy(source.skeleton.bones[i].matrixWorld));
    ghost.visible=true;
  }
  return {
    echo(g,before,time){
      for(let i=0;i<2;i++){
        const at=.10+i*.12;
        if(before<at&&time>=at){
          g.body.updateWorldMatrix(true,true);
          snapshot(g.body.getObjectByProperty('isSkinnedMesh',true),i);
        }
        if(echoes[i]?.visible){
          const fade=1-T.MathUtils.smoothstep(time-at,0,.36);
          echoes[i].material.uniforms.fade.value=fade;
          echoes[i].visible=fade>0;
        }
      }
    },
    get eyeBackdrop(){
      if(nova.root.visible)return nova.backdrop;
      return thunder.seal.mark.visible?thunder.seal.backdrop:null;
    },
    get novaShade(){return nova.shade},
    eclipse,array,field,weatherField,prepareTiger:spirits.prepareTiger,
    emissionScene:trail.emissionScene,
    tune:trail.tune,
    get visible(){return nova.root.visible||eclipse?.active||array?.visible||judgment.root.visible||field.visible||weatherField.visible||thunder.visible||trail.visible||cue.visible||ring.visible||streak.visible||echoes.some(e=>e.visible)},
    trackDepth(depth,w,h){
      trail.trackDepth(depth,w,h);
      opaqueDepth.value=depth;targetSize.value.set(w,h);
    },
    trace:trail.trace,
    cast(id,g,camera,attack){
      if(attack?.arcBeat!==undefined){
        const [start,end]=attack.beats[attack.arcBeat];
        const arc=T.MathUtils.smoothstep(g.lunge,start-.12,start)*(1-T.MathUtils.smoothstep(g.lunge,end,end+.28));
        trail.tune.lifetime=lifetime+.13*arc;
        trail.tune.core=core+1.15*arc;
      }
      if(id==='nova'){nova.draw(g,camera,attack,light);return}
      if(id==='judgment'){
        judgment.draw(g,camera,attack);
        const [start,end]=attack.active;
        if(g.lunge<start){
          g.head.getWorldPosition(light.position);light.position.y+=.55;
          light.color.setHex(0xffc66b);light.intensity=2.6*T.MathUtils.smoothstep(g.lunge,0,start);
        }else if(g.lunge<=end){
          light.position.copy(g.impact);light.position.y+=.6;
          light.intensity=16;
        }
        return;
      }
      const apparition=spirits.update(id,g,camera,attack);
      thunder.cast(id,g,camera,attack,apparition);
      if(id==='seal'||id==='axe'){
        const age=g.lunge-attack.mark;
        if(age>-.27&&age<-.06){
          g.head.getWorldPosition(light.position);
          light.position.x+=g.aimX*.53;light.position.z+=g.aimZ*.53;
          light.color.setHex(0xffc254);
          light.intensity=1.25*Math.exp(-((age+.16)**2)/.003);
        }else if(age>=-.06&&age<.28){
          light.position.copy(g.impact);light.position.y+=1.52;
          light.color.setHex(0xffb444);
          light.intensity=14*discharge(age);
        }
      }
      if(id==='storm'&&g.lunge<attack.mark){
        g.tip.getWorldPosition(light.position);
        light.color.setHex(0x9acaff);
        light.intensity=5.2*T.MathUtils.smoothstep(g.lunge,.09,attack.mark);
      }
      if(id==='tempest'&&g.lunge<attack.mark){
        const charge=T.MathUtils.smoothstep(g.lunge,1.06,1.84);
        g.hand.getWorldPosition(light.position);
        light.color.setHex(0xff391a);light.intensity=5.4*charge;
      }
    },
    bind(origin,remaining,head,camera){
      thunder.bind(origin,remaining,head,camera);
      if(remaining>0){
        head.getWorldPosition(light.position);
        light.position.y+=.46;
        light.color.setHex(0xffab3b);
        light.intensity=4.6*T.MathUtils.smoothstep(remaining,0,.22);
      }
    },
    cut:trail.cut,
    warn(id,move,origin,yaw,impact,time,targetLock=0){
      if(move.bolts){
        const bolt=move.bolts.find(event=>time>=event.lock&&time<event.mark);
        if(bolt)move=bolt;
      }
      if(move.pursuit&&time>=move.pursuit[0]){
        id='dash';time-=move.pursuit[0];
      }
      const end=id==='dash'&&move.pursuit?move.beats.at(move.rushBeat??-1)[0]-move.pursuit[0]:move.mark??move.active[0];
      const start=typeof move.lock==='number'?move.lock:targetLock;
      cue.visible=time>=start&&time<end;
      if(!cue.visible)return;
      const t=T.MathUtils.smoothstep(time,start,start+(end-start)*.85);
      cue.rotation.y=yaw;
      cue.position.copy(origin);cue.position.y+=.34;
      warning.material.uniforms.weight.value=t*(.68+.22*Math.sin(time*(12+8*t))+.10*t);
      warning.material.uniforms.kind.value=id==='dash'?0:!move.radius?1:move.lock||id==='storm'?3:2;
      if(id==='dash'){
        cue.position.x+=Math.sin(yaw)*move.range*.51;
        cue.position.z+=Math.cos(yaw)*move.range*.51;
        warning.scale.set(.77,move.range*.51,1);
      }else if(move.radius){
        cue.position.copy(impact);cue.position.y+=.34;
        warning.scale.setScalar(move.radius/.954);
      }else warning.scale.setScalar(move.range);
    },
    conceal(){
      eclipse?.reset();
      trail.tune.lifetime=lifetime;trail.tune.core=core;
      for(const ghost of echoes)ghost.visible=false;
      nova.root.visible=judgment.root.visible=cue.visible=false;thunder.hide();spirits.hide()
    },
    thrust(grip,tip,camera){
      along.subVectors(tip,grip);
      const length=along.length();
      if(length<.02)return;
      along.divideScalar(length);
      streak.position.lerpVectors(grip,tip,.70);
      toward.subVectors(camera.position,streak.position).projectOnPlane(along).normalize();
      across.crossVectors(toward,along);
      streak.quaternion.setFromRotationMatrix(basis.makeBasis(along,across,toward));
      streak.scale.set(length*.68,.32,1);strength.value=.94;streak.visible=true;
    },
    flash(at,power){light.color.setHex(0x81ccff);light.position.copy(at);light.intensity=power},
    impact(at,radius,golden=false,crimson=false){
      ring.material.uniforms.crimson.value=crimson;
      ring.material.uniforms.golden.value=golden;
      light.color.setHex(crimson?0xff3012:golden?0xffb24a:0x81ccff);
      ring.position.copy(at);ring.position.y+=.34;
      ring.scale.setScalar(radius*1.12);ring.visible=true;age.value=0;
      light.position.copy(at);light.position.y+=.72;light.intensity=22;
    },
    step(dt){
      trail.step(dt);
      strength.value*=Math.exp(-19*dt);streak.visible=strength.value>.025;
      light.intensity*=Math.exp(-23*dt);
      age.value=Math.min(1,age.value+dt/.61);ring.visible=age.value<1;
    },
    reset(){
      field.reset();weatherField.reset();this.conceal();thunder.bind(null,0);ring.visible=streak.visible=false;age.value=1;strength.value=light.intensity=0;trail.reset();
    }
  };
}
