import {soloDuration} from './gate-solo.js?v=arc2';
import * as T from 'three';

const ease=T.MathUtils.smoothstep;
const focus=new T.Vector3();

// Shot offsets are relative to the fighters. The camera is always on the
// same side of their line of action, including the cut to the lightning.
export function frameShowcase(camera,hero,boss,t){
  const h=hero.position;
  let lens=44;
  function shot(anchor,x,y,z,subject,height,depth){
    camera.position.set(anchor.x+x,h.y+y,anchor.z+z);
    focus.set(subject.x,h.y+height,subject.z+depth);
  }
  if(t<.68){
    shot(h,1.04+.41*t,1.48,2.46-.6*t,boss,1.56,0);
    lens=39;
  }else if(t<2.48){
    const rise=ease(t,.68,2.22);
    shot(boss,3.2-2.64*rise,1.32+rise,6.4+4.3*rise,boss,2.78+2.08*rise,-1.25);
    focus.x-=1.9*rise;
    lens=45+10*rise;
  }else if(t<3.98){
    const travel=ease(t,2.48,4);
    shot(boss,8.9-1.5*travel,3.5+travel,6.4+2*travel,boss,2.4,-.28);
    lens=50;
  }else if(t<5.27){
    const lift=ease(t,3.98,5.27);
    shot(h,4.8-2.4*lift,9.7+5*lift,9.3,h,.9,-.58);
    lens=62;
  }else{
    const turn=ease(t,5.27,6.6);
    const recoil=ease(t,6.22,7.43);
    shot(h,2.72+1.5*turn+2.4*recoil,1.08+.84*turn+1.54*recoil,
      2.32-2.58*turn+2.75*recoil,h,1.15,-.86);
    focus.x=(h.x+boss.x)*.5;
    focus.z=(h.z+boss.z)*.5;
    lens=43+9*recoil;
  }
  camera.lookAt(focus);
  camera.fov=lens+Math.max(0,1.55-camera.aspect)*23;
  camera.updateProjectionMatrix();
}

export function frameExchange(camera,hero,boss,t){
  const orbit=ease(t,3.62,4.36)*(1-ease(t,5.27,5.97));
  const air=ease(t,4.46,5.04)*(1-ease(t,5.12,5.55));
  const drift=ease(t,4.11,5.36)*(1-ease(t,5.4,5.99));
  t-=Math.min(soloDuration,Math.max(0,t-3.94));
  const press=ease(t,1.57,2.23)*(1-ease(t,3.24,3.87));
  const finish=ease(t,5.08,6.58);
  const yaw=-.14*orbit+.35*drift-1.08-.46*ease(t,0,1.64)+.41*press+.35*ease(t,3.7,4.8);
  const radius=(4.55+.17*orbit-.08*air-1.38*press+2.74*finish)*Math.max(1,1.43/camera.aspect);
  focus.lerpVectors(hero,boss,.5);
  focus.y+=1.46-.18*orbit+.31*air+.12*press;
  camera.position.copy(focus);
  camera.position.x+=radius*Math.sin(yaw);
  camera.position.z+=radius*Math.cos(yaw);
  camera.position.y+=.32+.43*orbit-.81*air+.34*Math.cos(t*1.8)+1.18*press+1.46*finish;
  camera.lookAt(focus);
  camera.fov=42+5*finish;
  camera.updateProjectionMatrix();
}
