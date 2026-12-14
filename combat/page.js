import { Canvas,createElement as h,createRoot,useEffect,useFrame,useRef,useThree } from '../vendor/combat-react.min.js';
import { buildArena } from './arena.js';
import { loadRig } from './rig.js?v=landed-idle';
import { controller } from './controller.js';
import {moves as defaultMoves} from './moves.js';
import {heavyOptions,importedHeavy} from './imported-heavy.js';
import {staffRush,staffRushMove} from './staff-rush.js';
import {rearCarryMoves,rearCarryCombo} from './afternoon-combo.js?v=landed-idle';
import {previewMoves} from './sweep-preview.js';

import {sequenceMoves} from './staff-sequence.js';
import {mocapRig} from './staff-mocap.js';
const el=id=>document.getElementById(id);
const preview=new URLSearchParams(location.search).get('sweep');
const capturedSweep=preview==='reference';
const lightOptions=preview==='mocap'?mocapRig:preview==='staff'?{moves:sequenceMoves,daytimeCape:true}:capturedSweep?{sweepReference:'./combat/reference-sweep.glb',moves:previewMoves}:preview==='original'?{}:{...rearCarryCombo,moves:rearCarryMoves};
const sweepOptions={...lightOptions,importedHeavy:heavyOptions,staffRush,
  moves:{...lightOptions.moves??defaultMoves,HeavyAttack:importedHeavy,StaffRush:staffRushMove}};
if(capturedSweep){
  document.querySelector('h1').textContent='演武台 · 三连试接';
  document.querySelector('#sweep-preview').textContent='切回原版棍法';
  document.querySelector('#sweep-preview').href='./combat.html?sweep=original';
}
if(preview==='library'||preview===null){
  document.querySelector('h1').textContent='演武台 · 免费动作库';
  document.querySelector('#library-help').hidden=false;
}
if(preview==='staff'||preview==='mocap'){
 document.querySelector('h1').textContent=preview==='mocap'?'演武台 · 棍术动捕':'演武台 · 持棍三连';
 document.querySelector('#library-help').hidden=false;
}
let lastState,noticeTimer;
const ui={
  mouse:el('mouse'),reset:el('reset'),
  notice(message){
    const node=el('feedback');node.textContent=message;
    if(window.gsap) window.gsap.fromTo(node,{opacity:1,y:4},{opacity:0,y:-18,delay:.19,duration:.54,overwrite:true});
    else {node.style.opacity=1;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>node.style.opacity=0,680);}
  },
  draw({state,label,time,move,phase,queued,health,hits,active,combo}){
    if(lastState!==state){
      el('clip').textContent=state;el('move').textContent=label;
      el('zones').replaceChildren(...move.hits.map(([a,b])=>{
        const bar=document.createElement('span');bar.style.left=a/move.duration*100+'%';bar.style.width=(b-a)/move.duration*100+'%';return bar;
      }));lastState=state;
    }
    el('time').textContent=time.toFixed(2)+' / '+move.duration.toFixed(2)+' s';
    el('cursor').style.left=time/move.duration*100+'%';el('phase').textContent=phase;
    const next=move.hits.find(w=>w[1]>time);
    el('window').textContent=(active?'生效 ':next?'关闭 ':'关闭')+(next?next.map(n=>n.toFixed(2)).join('–'):'');
    el('window').classList.toggle('live',active);el('queue').textContent=queued?'轻击已缓存':'空';
    el('combo').textContent=combo?combo+' / 3':'—';el('hp').textContent=health;
    el('health').style.width=health+'%';el('hits').textContent=hits;
  }
};
function failed(error){
  console.error(error);el('loading').hidden=false;el('loading').textContent='演武场载入失败 · '+error.message;
}
function Arena(){
  const {gl,scene,camera}=useThree(),game=useRef(null);
  useEffect(()=>{
    let mounted=true;
    const arena=buildArena(scene);gl.domElement.tabIndex=0;gl.domElement.setAttribute('aria-label','演武台战斗操作区');
    loadRig(gl,sweepOptions).then(rig=>{
      if(!mounted)return;
      game.current=controller(rig,arena,scene,camera,gl.domElement,ui,sweepOptions.moves);
      el('loading').hidden=true;ui.mouse.disabled=ui.reset.disabled=false;
    }).catch(failed);
    return ()=>{mounted=false;game.current?.dispose();};
  },[gl,scene,camera]);
  useFrame((_,delta)=>game.current?.frame(delta));
  return null;
}
window.addEventListener('error',e=>{if(e.error)failed(e.error);});
createRoot(el('viewport')).render(h(Canvas,{dpr:[1,1.5],camera:{fov:37,near:.06,far:100},gl:{antialias:true,alpha:false,powerPreference:'high-performance'},
  fallback:h('p',null,'此设备需要启用 WebGL 2 才能运行演武场。')},h(Arena)));
