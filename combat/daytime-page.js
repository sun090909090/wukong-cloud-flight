import * as T from 'three';
import {buildArena} from './arena.js';
import {loadRig} from './rig.js';
import {gateCombatMoves,afternoonRig} from '../gate-fighter.js';

import {sequenceMoves} from './staff-sequence.js';
import {mocapRig} from './staff-mocap.js';
async function main(){
 const sequence=document.body.dataset.sequence==='staff';
 const mocap=sequence&&new URLSearchParams(location.search).get('mode')==='mocap';
 const staffRig=mocap?mocapRig:{moves:sequenceMoves,daytimeCape:true};
 if(mocap){
   document.querySelector('h1').textContent='悟空 · 免费棍术动捕';
   document.querySelector('header small').textContent='第 495 号 · 国一棍术';
   document.title='悟空 · 免费棍术动捕';
 }
 const $=s=>document.querySelector(s),gl=new T.WebGLRenderer({antialias:true}),scene=new T.Scene();
 $('#viewport').append(gl.domElement);
 const arena=buildArena(scene);arena.enemy.visible=arena.dummyShadow.visible=false;
 const rig=await loadRig(gl,sequence?staffRig:{moves:gateCombatMoves,...afternoonRig});scene.add(rig.model);
 const ids=sequence?['Walk','Attack1','Idle']:['Idle','Attack1','Idle'], lengths=sequence?[staffRig.moves.Walk.duration*2+.15,staffRig.moves.Attack1.duration,.65]:[.3,gateCombatMoves.Attack1.duration,.38];
 const starts=lengths.map((_,i)=>lengths.slice(0,i).reduce((a,b)=>a+b,0));
 const actions=ids.map(id=>rig.mixer.clipAction(rig.clips[id]));
 const total=lengths.reduce((a,b)=>a+b),max=Math.ceil(total*30);
 const cam=new T.PerspectiveCamera(sequence?35:32,1,.05,80);
 let playing=true,frame=0,side=false,last;
 function sample(t){
   const i=starts.findLastIndex(s=>t>=s),local=t-starts[i];
   const fade=sequence&&i===1?.26:.115;
   const walkingTime=t=>{
     const stop=lengths[0]-.30;
     const u=T.MathUtils.clamp((t-stop)/.30,0,1);
     return Math.min(t,stop)+.30*(u-u*u*u+.5*u*u*u*u);
   };
   for(const ac of new Set(actions)){ac.enabled=false;ac.setEffectiveWeight(0);}
   function set(j,time,weight){
     const ac=actions[j],duration=ac.getClip().duration;
     ac.play();ac.enabled=true;ac.paused=true;
     ac.time=sequence&&ids[j]==='Walk'?walkingTime(time)%duration:Math.min(time,duration);
     ac.setEffectiveWeight(weight);
   }
   const w=i?T.MathUtils.smoothstep(local,0,fade):1;
   if(w<1)set(i-1,lengths[i-1]+local,1-w);
   set(i,local,w);
   if(sequence){
     rig.model.position.z=-1.36+walkingTime(t)*sequenceMoves.Walk.speed;
     arena.heroShadow.position.z=rig.model.position.z;
   }
   rig.mixer.update(0);rig.lockGrips();rig.animateCloth(t,false);
 }
 const slider=$('#frame'),btn=$('#play');slider.max=max;
 btn.onclick=()=>{if(frame>=max)frame=0;playing=!playing;btn.textContent=playing?'暂停':'播放';};
 slider.oninput=()=>{frame=+slider.value;playing=false;btn.textContent='播放';};
 $('#view').onclick=function(){side=!side;this.textContent=side?'切换正面':'切换侧面';};
 $('#cape').onclick=function(){rig.cape.visible=!rig.cape.visible;this.textContent=rig.cape.visible?'隐藏披风':'显示披风';};
 function resize(){gl.setPixelRatio(Math.min(devicePixelRatio,1.5));gl.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();}resize();addEventListener('resize',resize);
 $('#loading').hidden=true;gl.setAnimationLoop(now=>{
 if(playing){frame=Math.min(max,frame+(last==null?0:now-last)*.03);if(frame>=max){playing=false;btn.textContent='重播';}}last=now;
 sample(Math.min(frame/30,total));
 const focusZ=sequence?rig.model.position.z+.06:.06;
 const viewDistance=sequence?4.9:4;
 cam.position.set(side?viewDistance:sequence?2:.65,1.48,focusZ+(side?.75:sequence?4.7:4.09));
 cam.lookAt(0,sequence?1.09:.96,focusZ);
 slider.value=Math.round(frame);
 $('output').textContent=(Math.round(frame)+1)+' / '+(max+1);
 gl.render(scene,cam);
 });
}main().catch(e=>{document.querySelector('#loading').textContent='载入失败 · '+e.message;console.error(e);});
