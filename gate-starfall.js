import * as T from 'three';
import {guardStance} from './wukong-footwork.js';
import {rearCarryGrip} from './combat/afternoon-combo.js?v=landed-idle';
import {starfall,starFallMove} from './gate-starfall-move.js';
export {starfall,createStarFallMotion} from './gate-starfall-move.js';

export const starMoves={StarFall:starFallMove};

const ready=guardStance.keys[0][1];
const ease=T.MathUtils.smoothstep;

// Near the overhead catch the IK aim crosses the opposite of the bind
// direction. Limit only twist about the elbow-to-wrist axis. Compensating
// at the wrist keeps the solved palm frame and both staff ends unchanged.
export function makeVaultRoll(arms){
  const joints=arms.map(({mid,end})=>({
    mid,end,axis:end.position.clone().normalize(),last:new T.Quaternion()
  }));
  const current=new T.Quaternion(),delta=new T.Quaternion(),roll=new T.Quaternion();
  return (time,dt)=>{
    if(time<.2||time>.96)return;
    for(const {mid,end,axis,last} of joints){
      mid.getWorldQuaternion(current);
      if(time>.25&&dt>0){
        delta.copy(last).invert().multiply(current);
        const twist=2*Math.atan2(delta.x*axis.x+delta.y*axis.y+delta.z*axis.z,delta.w);
        const angle=Math.atan2(Math.sin(twist),Math.cos(twist));
        const correction=T.MathUtils.clamp(angle,-34*dt,34*dt)-angle;
        if(correction){
          roll.setFromAxisAngle(axis,correction);
          mid.quaternion.multiply(roll);
          current.multiply(roll);
          end.quaternion.premultiply(roll.invert());
        }
      }
      last.copy(current);
    }
  };
}

// Three staggered ripples share one ground contact.
// Use the same depth-aware bloom pass as the existing combat trails.
export function makeStarRings(slash){
  const plane=new T.PlaneGeometry(2,2);
  const rings=Array.from({length:3},(_,i)=>{
    const power={value:0},phase={value:0};
    const mesh=slash.accent('星环'+i,plane,{power,phase,band:{value:i}},`
      varying vec2 p;varying float eyeDepth;
      void main(){
        p=position.xy;
        vec4 view=modelViewMatrix*vec4(position,1.);
        eyeDepth=-view.z;gl_Position=projectionMatrix*view;
      }`,`
      uniform float power,phase,band;
      void main(){
        float a=atan(p.y,p.x)+phase;
        float r=length(p)-.78;
        float tail=pow(.5+.5*cos(3.*a),3.);
        float flecks=pow(.5+.5*cos(48.*a),12.);
        float hot=exp(-abs(r)*145.)*(.13+tail);
        float strand=exp(-abs(r+.048*sin(3.*a))*180.);
        float stars=exp(-abs(r-.065)*124.)*flecks;
        vec3 light=vec3(6.,3.7,.92)*(hot+stars*.8)+vec3(2.1,.54,.05)*
          (strand*.62+exp(-abs(r)*24.)*(.09+tail));
        float arc=smoothstep(.12,.90,.5+.5*cos(2.*a+.6*sin(5.*a)));
        emitGold(power*light*mix(1.,arc,step(.5,band)));
      }`);
    return {mesh,power,phase};
  });
  return (mode,t,impact)=>{
    const age=t-starfall.land;
    rings.forEach(({mesh,power,phase},i)=>{
      mesh.visible=mode==='StarFall'&&age>=0&&age<.47+i*.044;
      if(!mesh.visible)return;
      phase.value=(i===1?-1:1)*(t*2.6+i*2);
      const p=ease(age,i*.044,.47+i*.044);
      mesh.position.copy(impact);mesh.position.y+=.16+.05*i;
      mesh.rotation.set(-Math.PI/2,0,0);
      mesh.scale.setScalar((.36+p*starfall.radius)*(1.5-i*.18));
      power.value=(1-p)*1.9;
    });
  };
}

// Film time starts at the cut to the eyes. The first 15 seconds end in
// a one-handed salute. Only the gameplay follow-through deals damage.
const climb=1.40;
export const greatSage={
  climb,
  story:t=>t<=.3?t:Math.max(.3,t-climb),
  intro:.32,manifest:3.60,raise:15.32,grip:15.84,land:16.60,duration:17.80+climb,
  cooldown:55,radius:3.5,damage:12,
  phase(t){
    if(t<this.manifest)return Math.min(t,1.389);
    if(t<this.raise)return 1.39+.128*ease(t,this.manifest,6.6)+.16*ease(t,6.6,this.raise);
    if(t<16.18)return 1.678+(t-this.raise)*.362/.86;
    return t-14.14;
  },
  manifestGlow(t){
    const age=t-this.manifest;
    if(age<0)return 0;
    return 1-ease(age,2.55,6.8);
  },
  size:t=>1+9.4*(t>=1.39?1:0)*(1-ease(t,2.75,3.19)),
  lift(t,elapsed){
    const u=ease(elapsed,.19,1.49);
    const v=T.MathUtils.clamp((t-2.02)/.44,0,1);
    const retract=8.2*ease(t,2.78,2.99)*(1-ease(t,3.19,3.56));
    return (8.2*u-(t>=1.39?11.6:0)*(1-ease(t,1.39,1.518)))*(1-v*v)+retract;
  }
};
// Cancel the combat step and let both boots hang just outside the hips.
// The last two values guide the knees forward and point the toes gently down.
const stand=[.004,0,.103,-.012,.085,-.101,-.008,-.084,.045,11];
const guard=[.02,.05,-.09,.12,-.15,.09,.05,.18];
const present=(t,az,pitch,x,y,z,twist,lean,drop=.004)=>[t,[az,pitch,x,y,z,twist,drop,lean,-twist*.5,stand]];
starMoves.GreatSage={
  label:'法天象地',duration:greatSage.duration,hits:[],
  keys:[[0,ready],
    [.30,[121,25,-.34,.78,-.09,-8,.062,5,3,[-.01,0,-.02,.01,-.02,.03,.035,.055,.065,10]]],
    present(.32,124,23,-.314,.717,-.06,-5,3),
    present(1.18,124,22,-.314,.712,-.048,-3,4),
    present(1.70,125,22,-.315,.72,-.045,-2,2),
    present(2.52,126,21,-.318,.715,-.04,-2,1),
    present(3.57,126,21,-.317,.72,-.04,-2,0),
    // Clear the shoulder during the close-up. By the time the hand enters
    // the shot the shaft is already rising, with no turn towards the lens.
    present(4.98,128,19,-.319,.712,-.032,-2,6,.009),
    present(5.58,135,13,-.355,.748,-.088,-4,7,.011),
    present(6.16,161,-5,-.437,.834,-.106,-8,7,.011),
    present(6.88,194,41,-.492,.933,.006,-11,6,.009),
    present(7.58,222,65,-.471,.888,.107,-10,4,.006),
    present(8.42,245,64,-.429,.808,.175,-8,3),
    present(9.32,256,66,-.399,.771,.200,-6,2),
    present(9.86,258,71,-.397,.793,.219,-5,1),
    present(10.53,222,86,-.393,.915,.244,-5,0),
    present(10.74,161,90,-.384,.964,.255,-4,0),
    present(11.03,103,84,-.37,1.033,.267,-3,-1),
    present(11.46,102,63,-.303,1.152,.293,1,-2),
    present(11.84,109,39,-.234,1.25,.317,7,-4),
    present(12.19,115,21,-.155,1.298,.359,13,-5),
    present(12.50,119,10,-.096,1.325,.374,18,-6),
    present(12.84,121,2,-.045,1.332,.371,22,-6),
    // Hold the bent elbow across the brow. Let the torso unwind first,
    // then open the arm out to the side, braking below the ribs.
    present(13.16,121,-1,-.006,1.327,.368,25,-5),
    // The lit end passes the lens and exits on the other side. The rear
    // end clears the elbow outside the silhouette before crossing the back.
    present(13.36,119,1,.033,1.321,.353,31,-6),
    present(13.49,114,5,.043,1.306,.371,26,-4,.007),
    present(13.60,105,11,.001,1.276,.414,12,-1,.014),
    present(13.71,89,17,-.135,1.18,.434,-6,3,.024),
    present(13.80,66,19,-.32,1.047,.342,-25,6,.039),
    present(13.88,36,14,-.477,.93,.209,-40,5,.044),
    present(13.96,0,6,-.56,.865,.058,-50,3,.035),
    present(14.04,-34,-7,-.544,.839,-.083,-52,1,.023),
    present(14.14,-62,-21,-.484,.824,-.162,-45,-1,.01),
    present(14.24,-73,-24,-.454,.807,-.157,-36,-3,.005),
    present(14.42,-71,-23,-.441,.799,-.121,-27,-4),
    present(14.75,-69,-22,-.435,.787,-.101,-21,-3),
    present(15.32,-69,-22,-.434,.787,-.1,-20,-2),
    // Return around the outside of the arm for the separate gameplay cut.
    present(15.42,-48,-14,-.486,.821,-.026,-30,0,.009),
    present(15.51,-11,0,-.543,.925,.099,-32,1,.016),
    present(15.60,32,5,-.474,1.031,.258,-23,3,.021),
    present(15.68,57,-13,-.333,1.117,.368,-13,4,.022),
    present(15.78,61,-52,-.163,1.197,.397,-6,3,.013),
    present(15.92,32,-84,-.03,1.29,.38,-2,0),
    present(16.08,0,-90,0,1.343,.33,-2,-6),
    present(16.20,0,-90,0,1.35,.327,-3,-7),
    present(16.34,0,-90,0,1.314,.362,-1,1,.018),
    present(16.45,0,-90,.008,1.235,.422,4,14,.074),
    [16.56,[0,-89,.014,1.04,.476,10,.18,31,-6,guard]],
    [16.60,[0,-90,.012,.969,.494,14,.24,39,-8,guard]],
    [16.73,[0,-90,.012,.927,.512,16,.292,44,-9,guard]],
    [16.94,[0,-90,.012,.977,.495,12,.242,37,-7,guard]],
    [17.15,[0,-90,-.057,1.078,.45,3,.176,22,-3,guard]],
    [17.30,[168,-89,-.279,1.041,.375,-13,.128,15,6,guard]],
    [17.43,[186,-72,-.49,.977,.205,-23,.106,12,10,guard]],
    [17.55,[170,-31,-.467,.888,.023,-25,.094,11,11,guard]],
    [17.69,[136,4,-.403,.842,-.104,-23,.086,10,10,guard]],[17.8,ready]],
  // Lock the prop to the right palm. Compensate the midpoint as the
  // second hand arrives so opening the span cannot slide the shaft.
  grips:[[0,...rearCarryGrip],[.32,0,.221,0],[15.61,0,.221,0],[15.71,-.15,.296,.19],
    [15.86,-.20,.321,.84],[15.96,-.20,.321,1],[17.01,-.20,.321,1],
    [17.13,-.20,.321,.78],[17.29,-.14,.291,.12],[17.36,0,.221,0],[17.8,...rearCarryGrip]],
  freeSwing:[[0,.09,.09,.23],[.32,.043,.003,.065],[2.44,.04,0,.05],[3.6,.042,0,.056],
    [5.1,.045,.004,.062],[10.64,.04,0,.05],[11.84,.059,.015,.092],[12.91,.081,.04,.119],
    [13.49,.099,.073,.158],[13.93,.132,.09,.09],[14.33,.079,.039,.064],[14.8,.051,.014,.055],[15.35,.047,.012,.059],[15.68,-.1,.163,.25],
    [15.92,-.18,.32,.32],[17.08,-.18,.26,.32],[17.39,.09,.09,.23],[17.8,.09,.09,.23]],
  rightElbow:[[.30,-.48,-.65,-.94],[5.54,-.48,-.65,-.94],[6.19,-.15,-1,-.37],[6.94,-.25,-1,-.51],
    [8.65,-.65,-.58,-1],[10.46,-.83,-.67,-1],[11.77,-.43,-1,-.58],
    [12.65,-.44,-1,-.25],[13.5,-.41,-1,-.14],[13.75,-.71,-.92,-.68],[13.91,-.92,-.05,-.85],
    [14.06,-1,.1,-.21],[14.31,-.8,-.28,-.75],[14.72,-.86,-.42,-.84],[15.32,-.86,-.42,-.84],
    [15.49,-1,-.1,-.5],[15.65,-.86,-.52,-.73],[15.82,-1,-.39,-.41],
    [16.28,-1,-.12,-.27],[16.75,-1,-.14,-.28],[17.21,-1,-.3,-.55],[17.61,-1,-.25,-.21]],
  cape:[[0,0,.04],[.9,.08,.31],[3.52,.32,.47],[7.9,.13,.18],[10.9,.06,.18],[12.9,.38,.47],
    [13.54,.27,.45],[14.12,-1.08,.9],[14.63,-.24,.38],[15.3,-.06,.23],[16.16,-.44,.77],[16.57,.81,1.08],[16.89,.72,.89],[17.29,-.16,.28],[17.8,0,.04]]
};

// Insert the ascent ahead of the existing reveal, keeping all tracks
// synchronized, including the prop, elbow poles, free wrist and cloth.
for(const field of ['keys','grips','freeSwing','cape','rightElbow']){
  for(const key of starMoves.GreatSage[field])if(key[0]>.30)key[0]+=climb;
}
