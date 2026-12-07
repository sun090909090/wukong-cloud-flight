import {steps} from './gate-footwork.js';
import * as T from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {createEffects} from './combat/arena.js';

import {moves,inWindow} from './combat/moves.js';
import {capsuleContact} from './combat/contact.js';

const layout=[[-3,-5],[3.6,-7],[0,-12]];
export function createGateSkirmish(scene,reflection,notify){
  const root=new T.Group();root.name='南天门守军';root.visible=false;scene.add(root);
  const guards=[],fx=createEffects(scene),contact=new T.Vector3();
  let phase='waiting',hp=6,move=null,time=0,invul=0,buffer=0,fighter=null;
  const lastTip=new T.Vector3(),lastHeel=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
  const lower=new T.Vector3(),upper=new T.Vector3();
  let sampled=false,hold=0,turnedFrom=0,turn=0,travel=0;
  const ease=T.MathUtils.smoothstep;
  const hit=new Set();
  const loader=new GLTFLoader();
  const ready=Promise.all(['soldier','general'].map(role=>loader.loadAsync('./assets/heaven-'+role+'.glb'))).then(assets=>{
    layout.forEach(([x,z],i)=>{
      const boss=i===2,height=boss?3.5:2.75;
      const src=assets[+boss].scene.getObjectByProperty('isMesh',true);
      const geom=src.geometry.clone();geom.computeBoundingBox();const box=geom.boundingBox,mid=box.getCenter(new T.Vector3()),scale=height/(box.max.y-box.min.y);
      geom.translate(-mid.x,-box.min.y,-mid.z);geom.scale(scale,scale,scale);
      const material=src.material.clone();material.envMap=reflection;material.envMapIntensity=.9;
      const motion={value:new T.Vector4()};
      material.onBeforeCompile=s=>{
        s.uniforms.guardMove=motion;
        s.vertexShader='uniform vec4 guardMove;\n'+s.vertexShader.replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          float yaw=guardMove.z*smoothstep(.28,.68,position.y/${height.toFixed(3)});
          objectNormal.xz=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw))*objectNormal.xz;
        `).replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float h=position.y/${height.toFixed(3)};
          float stride=sin(guardMove.x+step(0.,position.x)*3.14159)*guardMove.y;
          transformed.z+=stride*(1.-smoothstep(.10,.49,h))*.24;
          transformed.y+=max(0.,stride)*(1.-smoothstep(.06,.44,h))*.095;
          float turn=guardMove.z*smoothstep(.28,.68,h);
          transformed.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*transformed.xz;
          transformed.z+=guardMove.w*smoothstep(.19,.66,h);
        `);
      };
      material.customProgramCacheKey=()=>boss?'gate-general':'gate-soldier';
      const body=new T.Mesh(geom,material),anchor=new T.Group();anchor.add(body);root.add(anchor);
      const bar=new T.Group();bar.position.y=height+.28;anchor.add(bar);
      const bg=new T.Mesh(new T.PlaneGeometry(1.05,.095),new T.MeshBasicMaterial({color:0x302329,side:T.DoubleSide}));
      const fill=new T.Mesh(new T.PlaneGeometry(1,.055),new T.MeshBasicMaterial({color:boss?0xffb44f:0xdf6553,side:T.DoubleSide}));fill.position.z=.012;bar.add(bg,fill);
      guards.push({anchor,body,bar,fill,motion,material,boss,height,home:[x,z],max:boss?5:2});
    });
    place();return true;
  }).catch(e=>{console.warn('南天门守军加载失败',e);return false});
  function place(origin){
    guards.forEach((g,i)=>{
      const ox=origin?.x??0,oz=origin?.z??0;
      const towardCentre=oz<-9?1:-1;
      g.anchor.position.set(T.MathUtils.clamp(ox+g.home[0],-13,13),16.76,
        T.MathUtils.clamp(oz+towardCentre*Math.abs(g.home[1]),-20,7));g.anchor.rotation.y=0;g.anchor.visible=true;
      g.body.position.set(0,0,0);g.body.rotation.set(0,0,0);g.motion.value.set(0,0,0,0);
      Object.assign(g,{hp:g.max,cool:.8+.5*i,tell:0,stun:0,fall:0,stride:0,lunge:0,kick:0,reaction:0,aimX:0,aimZ:1});
      g.material.emissive.setHex(0x000000);g.fill.scale.x=1;g.fill.position.x=0;g.fill.material.color.setHex(g.boss?0xffb44f:0xdf6553);g.bar.visible=true;
    });
  }
  function reset(){phase='waiting';hp=6;move=null;hold=invul=time=buffer=0;sampled=false;hit.clear();fx.reset();root.visible=false;fighter?.leave();place()}
  function begin(origin){
    if(!fighter||guards.length!==3||phase==='active')return false;
    reset();place(origin);root.visible=true;phase='active';fighter.enter();notify('守军出阵');return true
  }
  function startMove(id,hero,walk){
    let best=4.1;
    turnedFrom=walk.yaw;turn=0;
    for(const g of guards){
      if(g.hp<=0)continue;
      const p=g.anchor.position,dx=hero.position.x-p.x,dz=hero.position.z-p.z,d=Math.hypot(dx,dz);
      const delta=Math.atan2(dx,dz)-turnedFrom,angle=Math.atan2(Math.sin(delta),Math.cos(delta));
      if(d<best&&Math.abs(angle)<Math.PI*.48){best=d;turn=T.MathUtils.clamp(angle,-Math.PI*35/180,Math.PI*35/180)}
    }
    travel=Math.min(steps[id].travel,Math.max(0,best-1.42));
    move=id;time=buffer=0;sampled=false;hit.clear();fx.cut();fighter.play(id,travel,turnedFrom+turn);
  }
  function attack(hero,walk,kind){
    if(phase!=='active')return;
    if(!move){startMove(kind==='heavy'?'HeavyAttack':'Attack1',hero,walk);return}
    const chain=moves[move].chain;
    if(kind!=='light'||!chain||time<chain[0]-.26||time>=chain[1])return;
    if(inWindow(time,chain))startMove(move==='Attack1'?'Attack2':'Attack3',hero,walk);
    else buffer=.26;
  }
  function touches(g,p,tip,heel,from,to){
    lower.copy(p);lower.y+=g.height*.21;upper.copy(p);upper.y+=g.height*.84;
    const n=Math.max(1,Math.ceil(Math.max(lastTip.distanceTo(tip),lastHeel.distanceTo(heel))*(to-from)/.12));
    const radius=g.boss?.91:.70;
    for(let i=0;i<=n;i++){
      const t=T.MathUtils.lerp(from,to,i/n);
      a.lerpVectors(lastHeel,heel,t);b.lerpVectors(lastTip,tip,t);
      if(capsuleContact(a,b,lower,upper,contact)<radius*radius)return true;
    }
    return false;
  }
  function tick(dt,hero,walk,tip,heel,camera){
    if(!root.visible)return;
    const frozen=Math.min(dt,hold);hold-=frozen;dt-=frozen;if(dt<=0)return;
    invul=Math.max(0,invul-dt);
    const active=phase==='active';
    const before=time, spec=move&&moves[move];
    if(active){
      time+=dt;
      if(move&&before<steps[move].release){
        const s=steps[move];walk.yaw=turnedFrom+turn*ease(time,0,.15);hero.rotation.y=walk.yaw;
        let d=travel*(ease(time,...s.drive)-ease(before,...s.drive));
        const fx=-Math.sin(walk.yaw),fz=-Math.cos(walk.yaw);
        for(const g of guards){
          if(g.hp<=0)continue;
          const dx=g.anchor.position.x-hero.position.x,dz=g.anchor.position.z-hero.position.z;
          if(dx*fx+dz*fz>0)d=Math.min(d,Math.max(0,Math.hypot(dx,dz)-1.42));
        }
        const nx=T.MathUtils.clamp(walk.x+fx*d,-12,12),nz=T.MathUtils.clamp(walk.z+fz*d,-19,6);
        hero.position.x+=nx-walk.x;hero.position.z+=nz-walk.z;walk.x=nx;walk.z=nz;
      }
      fighter.step(dt,walk.weight>.08,tip,heel);
      if(!sampled){lastHeel.copy(heel);lastTip.copy(tip);sampled=true}
    }
    const window=spec?.hits[0], striking=active&&window&&time>=window[0]&&before<window[1];
    const trail=spec?.trail??window;
    fx.step(dt,active&&inWindow(time,trail),tip,heel,.19);
    const t0=striking?T.MathUtils.clamp((window[0]-before)/dt,0,1):0;
    const t1=striking?T.MathUtils.clamp((window[1]-before)/dt,0,1):0;
    for(const g of guards){
      const p=g.anchor.position;
      if(g.hp<=0){g.fall=Math.min(1,g.fall+dt*2.3);g.body.rotation.x=-1.35*g.fall;g.body.position.y=-2.8*g.fall*g.fall;g.anchor.visible=g.fall<1;continue}
      g.bar.quaternion.copy(g.anchor.quaternion).invert().multiply(camera.quaternion);
      if(!active)continue;
      let dx=hero.position.x-p.x,dz=hero.position.z-p.z,d=Math.hypot(dx,dz);dx/=d||1;dz/=d||1;
      if(striking&&!hit.has(g)&&d<4.4&&touches(g,p,tip,heel,t0,t1)){
        if(!hit.size)hold=move==='HeavyAttack'?.065:.035;
        hit.add(g);g.hp=Math.max(0,g.hp-(move==='HeavyAttack'?3:move==='Attack3'?2:1));g.stun=.38;g.tell=0;g.lunge=0;g.cool=.8;
        g.reaction=move==='Attack1'?1:move==='Attack2'?-1:0;
        g.kick=move==='HeavyAttack'?3.5:2.4;g.pushX=-dx;g.pushZ=-dz;
        g.fill.scale.x=g.hp/g.max;g.fill.position.x=(g.hp/g.max-1)*.5;
        fx.impact(contact);if(!g.hp){g.bar.visible=false;notify(g.boss?'天将败退':'天兵败退')}
      }
      g.stun=Math.max(0,g.stun-dt);g.cool=Math.max(0,g.cool-dt);g.lunge=Math.max(0,g.lunge-dt);
      let pace=0,twist=0,reach=0,dip=0;
      if(g.hp<=0)continue;
      g.body.rotation.z=g.body.rotation.x=0;
      if(g.stun){
        const t=1-g.stun/.38, beat=Math.sin(Math.PI*Math.min(1,t*2.8))*(1-t)+.38*Math.sin(Math.PI*t);
        twist=g.reaction*beat*.54;reach=-.21*beat;
        g.body.rotation.z=-g.reaction*beat*.105;
        g.body.rotation.x=(g.reaction<0?-.17:g.reaction===0?.14:0)*beat;
        dip=(g.reaction===0?-.19:g.reaction<0?.085:0)*beat;
        const step=(g.reaction===0?ease(t,.12,.40):1)*g.kick*(1-Math.exp(-8*dt))/8;
        p.x+=g.pushX*step;p.z+=g.pushZ*step;g.kick*=Math.exp(-8*dt);
      }
      else if(g.tell>0){
        g.tell-=dt;const load=T.MathUtils.smoothstep(1-g.tell/(g.boss?.85:.72),0,.60);
        twist=-.72*load;reach=-.15*load;
        if(g.tell<=0){g.tell=0;g.lunge=.36;g.cool=g.boss?1.55:1.85;
        }
      }else if(g.lunge){
        const t=1-g.lunge/.36;
        const drive=T.MathUtils.smoothstep(t,0,.45),recover=1-T.MathUtils.smoothstep(t,.52,1);
        twist=T.MathUtils.lerp(-.72,1.06,drive)*recover;reach=T.MathUtils.lerp(-.15,.58,drive)*recover;
        if(t>=.42&&t-dt/.36<.42&&!invul&&d<2.65&&dx*g.aimX+dz*g.aimZ>.62){
          hp=Math.max(0,hp-(g.boss?2:1));invul=.9;fx.impact(contact.copy(hero.position));notify('受到攻击');
        }
      }
      else{
        g.anchor.rotation.y=Math.atan2(dx,dz);
        if(d>(g.boss?2.05:1.75)){pace=1;const step=Math.min(d-1.65,dt*(g.boss?1.7:2.05));p.x+=dx*step;p.z+=dz*step;}
        else if(!g.cool){g.tell=g.boss?.85:.72;g.aimX=dx;g.aimZ=dz}
      }
      // Keep the guards from stacking on one another as they converge.
      for(const o of guards){if(o===g||o.hp<=0)continue;const ax=p.x-o.anchor.position.x,az=p.z-o.anchor.position.z,dist=Math.hypot(ax,az);if(dist>0&&dist<1.25){p.x+=ax/dist*(1.25-dist)*dt*4;p.z+=az/dist*(1.25-dist)*dt*4}}
      g.stride+=pace*dt*7.8;g.motion.value.set(g.stride,pace,twist,reach);g.body.position.y=dip+.042*Math.abs(Math.sin(g.stride))*pace;
      g.material.emissive.setHex(g.stun?0x64300d:g.tell?0x512800:0x000000);
      g.fill.material.color.setHex(g.tell?0xffed8d:g.boss?0xffb44f:0xdf6553);
    }
    if(active){
      lastHeel.copy(heel);lastTip.copy(tip);
      if(!hp||guards.every(g=>g.hp<=0)){
        phase=hp?'won':'lost';move=null;buffer=0;fighter.leave();notify(hp?'守军已退':'败下阵来');
      }else if(buffer>0&&inWindow(time,spec?.chain)){
        startMove(move==='Attack1'?'Attack2':'Attack3',hero,walk);
      }else if(spec&&time>=spec.duration){
        move=null;buffer=0;fighter.play(walk.weight>.08?'Walk':'Idle');
      }else buffer=Math.max(0,buffer-dt);
    }
  }
  return {ready,reset,begin,attack,tick,bind(value){fighter=value},get attacking(){return move!==null&&(hold>0||time<steps[move].release)},get phase(){return phase},
    get status(){return '悟空 '+hp+'/6　·　守军 '+guards.filter(g=>g.hp>0).length+'/3'+(move?'　·　'+moves[move].label:'')}};
}
