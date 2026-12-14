import * as T from 'three';
import { moves as defaultMoves,inWindow,phase } from './moves.js';
import { createEffects } from './arena.js';
const v=()=>new T.Vector3();
const WORLD_UP=new T.Vector3(0,1,0);
const clamp=T.MathUtils.clamp, step=1/90;

import {capsuleContact} from './contact.js';

export function controller(rig,arena,scene,camera,canvas,ui,moves=defaultMoves) {
  const {model,mixer,clips}=rig;
  const fx=createEffects(scene),actor=new T.Group();actor.add(model);scene.add(actor);
  const actions=Object.fromEntries(Object.entries(clips).map(([key,clip])=>{
    const action=mixer.clipAction(clip);
    action.setLoop(moves[key].loop?T.LoopRepeat:T.LoopOnce,moves[key].loop?Infinity:1);
    action.clampWhenFinished=!moves[key].loop;
    return [key,action];
  }));
  const keys=new Set(),cleanups=[];
  let state='Idle',elapsed=0,clock=0,queued=null,health=100,hits=0,respawn=0,recoil=0;
  let yaw=-.97,pitch=.17,distance=4.46,vertical=0,grounded=true,accumulator=0,lastUi=-1,drag=null;
  const direction=v(),dodgeDir=v(),cameraFocus=v(),cameraOffset=v();
  const sweepFromTip=v(),sweepFromHeel=v(),sweepToTip=v(),sweepToHeel=v();
  const prevTip=v(),prevHeel=v(),tip=v(),heel=v(),hurtBottom=v(),hurtTop=v(),at=v(),bt=v(),contact=v(),damagePoint=v();
  let previousValid=false;
  let hitWindows=new Set();
  actions.Idle.play();
  mixer.update(0);rig.lockGrips();
  function on(obj,name,fn,options){obj.addEventListener(name,fn,options);cleanups.push(()=>obj.removeEventListener(name,fn,options));}
  function readDirection() {
    direction.set(Number(keys.has('KeyD'))-Number(keys.has('KeyA')),0,Number(keys.has('KeyS'))-Number(keys.has('KeyW')));
    return direction.normalize().applyAxisAngle(WORLD_UP,yaw);
  }
  function face(x,z){if(Math.abs(x)+Math.abs(z)>.0001)actor.rotation.y=Math.atan2(x,z);}
  function play(next,fade=.085){
    const old=actions[state],action=actions[next];
    if(next!==state) {
      const weight=old.getEffectiveWeight();
      old.stopFading().setEffectiveWeight(weight);
      action.reset().setEffectiveWeight(1).play();
      old.crossFadeTo(action,fade,false);
    } else action.reset().play();
    state=next;elapsed=0;hitWindows.clear();previousValid=false;fx.cut();lastUi=-1;
  }
  function cueAttack(next,chain=false){
    const diff=direction.subVectors(arena.enemy.position,actor.position);
    if(!chain&&!respawn&&diff.lengthSq()<8)face(diff.x,diff.z);
    play(next,chain?.11:undefined);
  }
  function perform(key){
    const neutral=state==='Idle'||state==='Walk';
    if(key==='light'&&state==='Jump'&&!grounded) {cueAttack('JumpAttack');return true;}
    if(key==='dodge'&&grounded&&(neutral||inWindow(elapsed,moves[state].cancel))){
      dodgeDir.copy(readDirection());
      if(!dodgeDir.lengthSq())dodgeDir.set(0,0,-1).applyQuaternion(actor.quaternion);
      play('Dodge');return true;
    }
    if(key==='light'&&inWindow(elapsed,moves[state].chain)){
      cueAttack(state==='Attack1'?'Attack2':'Attack3',true);return true;
    }
    if(!neutral||!grounded)return false;
    if(key==='jump'){grounded=false;vertical=3.9;play('Jump');return true;}
    const next={light:'Attack1',heavy:'HeavyAttack',skill:'Ultimate',rush:'StaffRush'}[key];
    if(actions[next]){cueAttack(next);return true;}
    return false;
  }
  function request(key){
    if(perform(key)){queued=null;return;}
    // One pending light input. A dodge must be pressed in a legal cancel window.
    const comboRecovery=state==='Attack1'&&moves.Walk.rearCarry&&elapsed>=moves.Attack1.duration-.24;
    if(key==='light'&&(moves[state].chain||comboRecovery))queued={expires:clock+.26};
  }
  on(window,'keydown',e=>{
    if(!['KeyW','KeyA','KeyS','KeyD','Space','ShiftLeft','ShiftRight','KeyQ','KeyE'].includes(e.code))return;
    if(e.code==='KeyE'&&!actions.StaffRush)return;
    if(e.target.closest?.('button,a')&&e.code==='Space')return;
    e.preventDefault();keys.add(e.code);
    if(!e.repeat){
      if(e.code==='Space')request('jump');
      if(e.code.startsWith('Shift'))request('dodge');
      if(e.code==='KeyQ')request('skill');
      if(e.code==='KeyE')request('rush');
    }
  });
  on(window,'keyup',e=>keys.delete(e.code));
  function release(){keys.clear();queued=null;drag=null;accumulator=0;}
  on(window,'blur',release);on(document,'visibilitychange',release);
  on(canvas,'contextmenu',e=>e.preventDefault());
  on(canvas,'pointerdown',e=>{
    e.preventDefault();canvas.focus();
    if(e.button===0)request('light');if(e.button===2)request('heavy');
    if(e.button===1){drag=e.pointerId;canvas.setPointerCapture(e.pointerId);}
  });
  on(window,'pointermove',e=>{
    if(document.pointerLockElement===canvas||drag===e.pointerId){yaw-=e.movementX*.006;pitch=clamp(pitch+e.movementY*.004,-.06,.86);}
  });
  on(canvas,'lostpointercapture',()=>{drag=null;});
  on(window,'pointerup',()=>{drag=null;});
  on(canvas,'wheel',e=>{e.preventDefault();distance=clamp(distance+e.deltaY*.003,2.4,6.6);},{passive:false});
  on(ui.mouse,'click',async()=>{
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    else try{await canvas.requestPointerLock();}catch{ui.notice('按住鼠标中键可环视');}
    canvas.focus();
  });
  on(document,'pointerlockchange',()=>{ui.mouse.textContent=document.pointerLockElement===canvas?'Esc 释放视角':'锁定鼠标';});
  on(ui.reset,'click',()=>{
    release();actor.position.set(0,0,0);actor.rotation.y=0;health=100;hits=0;recoil=respawn=vertical=0;grounded=true;
    arena.enemy.visible=true;arena.body.rotation.set(0,0,0);yaw=-.97;pitch=.17;distance=4.46;
    for(const action of Object.values(actions))action.stop();
    state='Idle';play('Idle');ui.notice('演武场已复位');canvas.focus();
  });
  function sampleWeapon(){
    rig.tip.getWorldPosition(tip);rig.heel.getWorldPosition(heel);
  }
  function hitTest(windowIndex){
    hurtBottom.copy(arena.enemy.position);hurtBottom.y+=.24;
    hurtTop.copy(arena.enemy.position);hurtTop.y+=1.48;
    const travel=Math.max(sweepToTip.distanceTo(sweepFromTip),sweepToHeel.distanceTo(sweepFromHeel));
    const slices=Math.max(1,Math.ceil(travel/.025));
    for(let i=0;i<=slices;i++){
      at.lerpVectors(sweepFromHeel,sweepToHeel,i/slices);bt.lerpVectors(sweepFromTip,sweepToTip,i/slices);
      if(capsuleContact(at,bt,hurtBottom,hurtTop,contact)>(.20+rig.shaftRadius)**2)continue;
      hitWindows.add(windowIndex);hits++;health=Math.max(0,health-moves[state].damage);recoil=1;
      damagePoint.copy(contact);fx.impact(damagePoint);ui.notice(health?'命中  −'+moves[state].damage:'木桩击破');lastUi=-1;
      if(!health)respawn=1.4;
      break;
    }
  }
  function update(dt){
    const start=elapsed;clock+=dt;elapsed+=dt;
    if(!grounded){
      vertical-=10*dt;actor.position.y+=vertical*dt;
      if(actor.position.y<=0){grounded=true;actor.position.y=vertical=0;}
    }
    if(state==='Idle'||state==='Walk'){
      readDirection();
      const moving=direction.lengthSq()>.01;
      if(moving){actor.position.addScaledVector(direction,(moves.Walk.speed??1.85)*dt);face(direction.x,direction.z);}
      if(moving!==(state==='Walk'))play(moving?'Walk':'Idle',.13);
    } else if(state==='Dodge'&&inWindow(elapsed,[.07,.26]))actor.position.addScaledVector(dodgeDir,6.5*dt);
    const advance=moves[state].advance;
    const travel=rig.rootMotion?.[state];
    let advanceDistance=0;
    if(travel){
      const previous=travel.evaluate(start)[0];
      advanceDistance=travel.evaluate(elapsed)[0]-previous;
    } else if(advance){
      const [begin,end]=advance.window;
      const progress=T.MathUtils.smoothstep(elapsed,begin,end)-T.MathUtils.smoothstep(start,begin,end);
      advanceDistance=advance.distance*progress;
    }
    if(advanceDistance){
      direction.set(0,0,1).applyQuaternion(actor.quaternion);
      actor.position.addScaledVector(direction,advanceDistance);
    }
    const radius=Math.hypot(actor.position.x,actor.position.z);
    if(radius>5.86){actor.position.x*=5.86/radius;actor.position.z*=5.86/radius;}
    // Keep the character capsule outside the training post.
    const dx=actor.position.x-arena.enemy.position.x,dz=actor.position.z-arena.enemy.position.z,sep=Math.hypot(dx,dz);
    if(!respawn&&sep<.48){actor.position.x=arena.enemy.position.x+.48*(sep?dx/sep:0);actor.position.z=arena.enemy.position.z+.48*(sep?dz/sep:-1);}
    mixer.update(dt);
    const walk=actions.Walk;
    rig.lockGrips(moves.Walk.rearCarry&&walk.isScheduled()?walk.getEffectiveWeight():0);
    sampleWeapon();
    if(!previousValid){prevTip.copy(tip);prevHeel.copy(heel);previousValid=true;}
    const move=moves[state];
    let active=false;
    move.hits.forEach(([begin,end],i)=>{
      if(elapsed<begin||start>=end)return;
      active=true;
      if(!respawn&&!hitWindows.has(i)){
        // Clip the swept segment to the exact part of this tick inside the window.
        const t0=clamp((begin-start)/dt,0,1),t1=clamp((end-start)/dt,0,1);
        sweepFromTip.lerpVectors(prevTip,tip,t0);sweepFromHeel.lerpVectors(prevHeel,heel,t0);
        sweepToTip.lerpVectors(prevTip,tip,t1);sweepToHeel.lerpVectors(prevHeel,heel,t1);
        hitTest(i);
      }
    });
    fx.step(dt,move.trail?inWindow(elapsed,move.trail):active,tip,heel);prevTip.copy(tip);prevHeel.copy(heel);
    if(queued&&(clock>queued.expires||perform('light')))queued=null;
    if(!moves[state].loop&&elapsed>=moves[state].duration&&(grounded||state!=='Jump')){
      if(!grounded)play('Jump');
      else if(queued&&moves.Walk.rearCarry&&state==='Attack1'&&clock<=queued.expires){
        queued=null;cueAttack('Attack1');
      }else play('Idle');
    }
    recoil=Math.max(0,recoil-dt*4.2);
    arena.body.rotation.x=.19*recoil*Math.sin(recoil*6);
    arena.wood.emissive.setRGB(recoil*.47,recoil*.11,recoil*.025);
    if(respawn>0){
      respawn=Math.max(0,respawn-dt);arena.body.rotation.z=(1-Math.min(1,respawn/1.4))*.95;
      if(!respawn){health=100;arena.body.rotation.z=0;}
    }
    rig.animateCloth(clock,active);
    arena.heroShadow.position.x=actor.position.x;arena.heroShadow.position.z=actor.position.z;
    arena.heroShadow.material.opacity=.28/(1+actor.position.y*2);
  }
  return {
    frame(delta){
      accumulator+=Math.min(delta,.10);
      while(accumulator>=step){update(step);accumulator-=step;}
      cameraFocus.set(actor.position.x,.97+actor.position.y*.60,actor.position.z+.20);
      cameraOffset.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance);
      camera.position.copy(cameraFocus).add(cameraOffset);camera.lookAt(cameraFocus);
      if(lastUi<0||clock-lastUi>=.045){
        const move=moves[state],t=move.loop?elapsed%move.duration:Math.min(elapsed,move.duration);
        ui.draw({state,label:move.label,time:t,move,phase:phase(state,t,move),queued:!!queued,health,hits,grounded,
          active:move.hits.some(w=>inWindow(t,w)),combo:['Attack1','Attack2','Attack3'].indexOf(state)+1});
        lastUi=clock;
      }
    },
    dispose(){for(const remove of cleanups)remove();mixer.stopAllAction();scene.remove(actor);}
  };
}
