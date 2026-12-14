import * as T from 'three';
import {sweepingStrike as strike} from './sweeping-strike.js?v=skill-links';

const plane=new T.PlaneGeometry(2,2);
const vertex=`
  varying vec2 p;
  varying float eyeDepth;
  void main(){
    p=position.xy;
    vec4 view=modelViewMatrix*vec4(position,1.);
    eyeDepth=-view.z;
    gl_Position=projectionMatrix*view;
  }`;

// The middle quad joins the two actual ends. An extra quad at each end
// gives the halo space to fall away radially, even under foreshortening.
const shaftPlane=new T.PlaneGeometry(2,2,3);
const shaftVertex=`
  uniform vec3 tip,heel;
  varying vec2 p;
  varying float eyeDepth,cap;
  void main(){
    p=vec2(step(.5,uv.x),position.y);
    cap=sign(position.x)*step(.66,abs(position.x));
    vec4 a=viewMatrix*vec4(heel,1.), b=viewMatrix*vec4(tip,1.);
    vec4 view=mix(a,b,p.x);
    vec2 axis=normalize((a.xy*b.z-b.xy*a.z)+vec2(.00001,0.));
    view.xy+=(axis*cap+vec2(-axis.y,axis.x)*p.y)*.32;
    // Bring the core up to the visible surface, even when foreshortened.
    view.xyz-=normalize(view.xyz)*.074;
    eyeDepth=-view.z;
    gl_Position=projectionMatrix*view;
  }`;

const shaftFragment=`
  uniform float energy,phase,clock;
  varying float cap;
  void main(){
    float x=p.x,y=length(vec2(p.y,cap));
    float sweep=exp(-abs(x-phase)*12.);
    float ends=smoothstep(.19,.29,abs(x-.465));
    float heat=.035+.95*ends+.72*sweep;
    // A spiral of molten inlay is just visible below white heat. It
    // travels to the leading tip during wind-up, leaving the grip darker.
    float ribs=.5+.5*cos(178.*x+9.*p.y+sin(37.*x)-clock*13.);
    float veins=mix(.22+.96*ribs,1.,smoothstep(.011,.033,fwidth(x)));
    float width=.033+.033*ends+.016*sweep;
    float white=1.-smoothstep(width*.24,width+.012,y);
    vec3 filament=vec3(7.4,5.1,1.86)*white*veins;
    vec3 amber=vec3(3.2,.64,.011)*exp(-y*11.5);
    vec3 aura=vec3(.83,.082,.003)*exp(-y*4.8);
    emitGold((filament+amber+aura)*energy*heat*(1.-smoothstep(.48,.94,y)));
  }`;

const ringFragment=`
  uniform float radius,progress,heading,power,age;
  void main(){
    float d=(length(p)-.77)*radius/.77;
    if(abs(d)>1.12+age*1.6)discard;
    float a=atan(p.y,p.x);
    float lead=mod(heading-a,6.2831853);
    float arc=1.-smoothstep(max(.0,progress-.16),progress+.001,lead);
    arc*=smoothstep(0.,.055,lead);
    arc=mix(arc,1.,smoothstep(5.45,6.28,progress));
    // Follow the moving head of the swing, then dissolve the rim in
    // separate, irregular streamers as the rolling cloud takes over.
    float wake=1.-smoothstep(1.5,5.3,lead)+smoothstep(5.95,6.2831853,lead);
    float curl=.032*sin(7.*a+age*13.)+.022*cos(13.*a-age*6.);
    float seam=d+curl*(1.+age*16.);
    float breaks=.5+.32*sin(11.*a+4.*cos(7.*a)+age*17.)+.18*sin(31.*a-age*23.);
    float hot=exp(-seam*seam*185.);
    float strand=exp(-abs(seam-.135-.072*sin(5.*a+age*9.))*46.)
                +exp(-abs(seam+.14+curl*2.8)*39.);
    float haze=exp(-abs(seam)*6.);
    float head=exp(-lead*1.35)*(1.-smoothstep(5.1,6.28,progress));
    vec3 light=vec3(7.8,5.2,1.45)*hot+vec3(2.7,.49,.014)*haze+
               vec3(3.4,1.24,.075)*strand*(.33+breaks);
    float fray=smoothstep(.0,.21,age);
    float mask=mix(.16+.84*wake,smoothstep(fray*.86-.17,fray*.86+.16,breaks),fray);
    emitGold(light*power*arc*(.61+.39*breaks+head)*mask);
  }`;

const faultFragment=`
  uniform float age;
  void main(){
    float along=p.y*.5+.5;
    float front=1.-pow(1.-age,5.);
    float reach=smoothstep(0.,.12,along)*(1.-smoothstep(.74,1.,along))*
                (1.-smoothstep(front-.09,front+.04,along));
    float noise=sin(38.*along+2.*cos(51.*along))+.37*sin(148.*along-age*9.);
    float x=p.x+noise*(.016+.027*age);
    float filament=exp(-abs(x)*39.);
    float flare=exp(-abs(x)*6.)*(.82+.18*noise);
    float ridge=exp(-abs(abs(x)-.11-.075*noise)*25.);
    float spark=exp(-abs(along-front)*17.);
    vec3 fire=vec3(9.6,6.5,2.35)*filament+vec3(3.7,.61,.012)*(flare+.31*ridge);
    emitGold(fire*reach*(.91+spark)*(1.-smoothstep(.24,1.,age)));
  }`;

export function createWukongAccents(slash,wave){
  const shaft={tip:{value:new T.Vector3()},heel:{value:new T.Vector3()},energy:{value:0},phase:{value:0},clock:{value:0}};
  const glow=slash.accent('金箍棒蓄光',shaftPlane,shaft,shaftVertex,shaftFragment);
  const ring={radius:{value:0},progress:{value:0},heading:{value:0},power:{value:0},age:{value:0}};
  const rim=slash.accent('横扫金焰外沿',plane,ring,vertex,ringFragment);
  rim.rotation.x=-Math.PI/2;
  const age={value:1};
  const fault=slash.accent('劈山云痕',plane,{age},vertex,faultFragment);
  const {smoothstep,clamp}=T.MathUtils;
  let sweeping=false;

  function expand(radius,height,power){
    rim.visible=power>0;
    ring.radius.value=radius;ring.power.value=power;
    rim.scale.setScalar(radius/.77);
    rim.position.y=height;
  }
  return {
    follow(origin,tip,heel,move,time,speed,striking,starGlow=0){
      const spin=move==='SweepingStrike',heavy=move==='HeavyAttack';
      const load=heavy?smoothstep(time,.10,.48)*(1.-smoothstep(time,.50,.64)):
        spin?smoothstep(time,.04,strike.windup)*(1.-smoothstep(time,strike.release,strike.release+.14)):0;
      const strikeHeat=striking ? .45+.58*smoothstep(speed,3,23) : 0;
      const energy=.74*load+strikeHeat+starGlow;
      shaft.clock.value=time;
      glow.visible=energy>.01;
      if(glow.visible){
        shaft.tip.value.copy(tip);shaft.heel.value.copy(heel);
        shaft.energy.value=energy;shaft.phase.value=.42+.57*clamp(load+starGlow+speed*.02,0,1);
      }
      if(spin&&time>=strike.drive&&time<strike.release){
        const progress=(time-strike.drive)/(strike.release-strike.drive);
        sweeping=true;
        ring.progress.value=2*Math.PI*smoothstep(progress,0,1);
        // The hands lead and brake relative to the rotating torso.
        ring.heading.value=Math.atan2(origin.z-tip.z,tip.x-origin.x);
        ring.age.value=0;
        rim.position.copy(origin);
        expand(2.18+.32*progress,origin.y+1.36-.67*progress,smoothstep(progress,0,.33));
      }else if(sweeping){
        sweeping=false;
        rim.visible=false;
      }
    },
    cleave(tip,yaw,ground){
      age.value=0;fault.visible=true;
      fault.rotation.set(-Math.PI/2,yaw,0,'YXZ');
      fault.scale.set(1.32,3.05,1);
      fault.position.set(tip.x-1.9*Math.sin(yaw),ground+.28,tip.z-1.9*Math.cos(yaw));
    },
    step(dt,duel){
      if(fault.visible){
        age.value=Math.min(1,age.value+dt/.71);
        fault.visible=age.value<1;
      }
      if(duel&&wave.w<1&&!sweeping){
        ring.progress.value=Math.PI*2;ring.age.value=wave.w;
        rim.position.copy(wave);
        // Same world radius and timing as the displaced volume in cloud-rendering.
        const radius=2.5+12.5*(1-(1-wave.w)**2.2);
        expand(radius,wave.y+.69+.18*wave.w,1-smoothstep(wave.w,.019,.135));
      }
    },
    reset(){sweeping=false;age.value=1;glow.visible=rim.visible=fault.visible=false}
  };
}
