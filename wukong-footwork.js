import * as T from 'three';
import {rearCarryGrip} from './combat/afternoon-combo.js?v=landed-idle';

// Poses use the same model-space grip, torso and two ankle targets as the
// battle clips. The free wrist is offset from the relaxed left shoulder.
function carry(label,keys,freeSwing,cape){
  const duration=keys.at(-1)[0];
  return {label,duration,keys,freeSwing,cape,hits:[],
    grips:[[0,...rearCarryGrip],[duration,...rearCarryGrip]]};
}
const ready=[124,33,-.38,.81,-.095,-19,.070,10,9,[-.025,-.012,-.04,0,-.018,.035,0,.034]];
export const guardStance={...carry('持棍戒备',[
  [0,ready],
  [.90,[122,36,-.385,.84,-.10,-21,.053,8,10,[-.039,-.02,-.04,0,-.018,.035,0,.034]]],
  [1.95,[128,30,-.37,.80,-.08,-16,.076,11,6,[-.008,.012,-.04,0,-.018,.035,0,.034]]],
  [2.74,[134,25,-.36,.83,-.13,-12,.066,9,3,[.042,.029,-.04,0,-.018,.035,0,.034]]],
  [3.38,[132,28,-.37,.85,-.12,-13,.053,8,4,[.036,.02,-.04,0,-.018,.035,0,.034]]],
  [4.18,[123,32,-.39,.79,-.11,-20,.081,12,10,[-.018,0,-.04,0,-.018,.035,0,.034]]],
  [4.8,ready]
],[[0,.09,.09,.23],[1,.07,.12,.25],[2,.11,.08,.22],[3,.09,.15,.29],[4.2,.08,.08,.19],[4.8,.09,.09,.23]],
[[0,0,.04],[1.6,.16,.09],[3.1,-.21,.03],[4.8,0,.04]]),loop:true};

function sidestep(side){
  // +X on the model is the left foot. Open the leading leg, leave the
  // other foot behind on push-off and gather it under the pelvis to brake.
  const legs=(x,z,lead,trail)=>[side*x,z,...(side<0?lead:trail),...(side<0?trail:lead)];
  const step=carry(side>0?'左闪':'右闪',[
    [0,ready],
    [.065,[123,24,-.41,.80,-.07,-17,.155,19,7,legs(-.046,-.03,[0,.02,0],[0,0,0])]],
    [.17,[109,10,-.46,.73,-.02,-16+side*26,.235,35,5-side*11,
      legs(.13,.025,[side*.21,.10,.03],[-side*.12,0,-.08])]],
    [.275,[107,7,-.47,.72,.015,-16+side*33,.19,30,4-side*14,
      legs(.076,.05,[side*.22,.04,.075],[-side*.14,.17,-.06])]],
    [.355,[119,16,-.43,.72,-.07,-10+side*16,.24,26,4-side*7,
      legs(.11,.025,[side*.095,0,.024],[-side*.06,.11,0])]],
    [.44,[128,28,-.39,.78,-.11,-14,.115,17,8,legs(.04,.014,[side*.04,0,.02],[-side*.03,0,0])]],
    [.53,ready]
  ],[[0,.09,.09,.23],[.12,.21,.15,.24],[.23,.34,.06,.17],[.37,.17,.15,.32],[.53,.09,.09,.23]],
  [[0,0,.03],[.17,-side*1.36,.57],[.31,-side*1.7,.68],[.44,side*.63,.32],[.53,0,.07]]);
  return {...step,evade:{distance:2.28,push:.035,land:.365,safe:[.042,.282]}};
}
const backStep=carry('撤步',[
  [0,ready],
  [.08,[116,19,-.39,.80,.065,-26,.19,25,10,[.01,0,-.04,.06,-.06,.06,0,.06]]],
  [.175,[104,7,-.35,.98,.24,-30,.032,8,10,[-.02,-.06,-.04,.10,-.16,.045,.14,.14]]],
  [.285,[101,3,-.34,1.01,.29,-20,.075,2,6,[-.04,-.05,-.035,.025,-.16,.04,.17,.19]]],
  [.39,[113,14,-.39,.74,.125,-23,.24,25,8,[-.08,-.045,-.07,0,-.09,.08,0,.10]]],
  [.55,ready]
],[[0,.09,.09,.23],[.18,.13,.25,.41],[.31,.16,.21,.32],[.41,.11,.038,.12],[.55,.09,.09,.23]],
[[0,0,.04],[.16,.38,.18],[.32,-.42,.23],[.55,0,.08]]);

// Pull the rod across the body parallel to the roll axis, tuck the chin,
// then open one leg before the other so the landing leads into the next step.
const roll=carry('翻滚',[
  [0,ready],
  [.085,[109,16,-.36,.77,.11,-27,.22,33,9,[.02,0,0,.05,-.09,.05,0,.12]]],
  [.16,[94,4,-.30,.71,.29,-15,.312,50,5,[.01,.04,.06,.12,.01,0,.09,.11]]],
  [.25,[90,0,-.25,.66,.41,-10,.35,60,4,[0,.03,.085,.215,.18,-.06,.13,.10]]],
  [.35,[90,0,-.25,.67,.405,-7,.35,63,3,[0,.02,.09,.185,.24,-.055,.20,.05]]],
  [.44,[90,0,-.26,.67,.40,-9,.34,57,3,[0,.015,.055,.1,.18,-.04,.19,.035]]],
  [.535,[98,9,-.34,.68,.23,-18,.28,38,7,[-.04,.01,-.04,0,.035,.015,.11,.16]]],
  [.60,[119,21,-.395,.73,-.035,-22,.17,25,10,[-.02,.04,-.05,0,-.04,.05,.01,.12]]],
  [.72,ready]
],[[0,.09,.09,.23],[.14,.09,.015,.19],[.24,-.14,.23,.18],[.39,-.095,.22,.16],
  [.52,.16,.015,.11],[.61,.12,.15,.31],[.72,.09,.09,.23]],
[[0,0,.04],[.13,.62,.31],[.23,.38,0],[.44,-.55,0],[.56,-.72,.6],[.72,0,.11]]);
export const evasions={
  SlipLeft:sidestep(1),SlipRight:sidestep(-1),
  Retreat:{...backStep,evade:{distance:2.05,push:.055,land:.38,safe:[.045,.30]}},
  Roll:{...roll,evade:{distance:3.48,push:.035,land:.59,safe:[.058,.45]}}
};

// Layer these offsets on the baked two-leg IK. The shoulders dip in
// the direction of travel while the head tracks back toward the opponent.
export function finishFootwork(clips){
  const S=T.MathUtils.smoothstep;
  const q=new T.Quaternion(),extra=new T.Quaternion(),angles=new T.Euler();
  for(const id of ['Guard',...Object.keys(evasions)]){
    const roll=id==='Roll',side=id==='SlipLeft'?1:id==='SlipRight'?-1:0;
    for(const track of clips[id].tracks){
      const bone=track.name.replace(/^mixamorig:?/,'').split('.')[0];
      if(!['Spine','Spine1','Neck','Head'].includes(bone))continue;
      track.times.forEach((t,i)=>{
        const dip=S(t,.01,.17)*(1-S(t,.30,.50));
        const fold=roll?S(t,.04,.19)*(1-S(t,.40,.59)):0;
        const chest=bone==='Spine'||bone==='Spine1';
        const lean=chest?(id==='Guard'?.086:.07*fold+.12*dip*Math.abs(side)):
          .44*fold-.115*dip*Math.abs(side);
        angles.set(lean,0,(chest?-.235:.12)*side*dip);
        q.fromArray(track.values,i*4).multiply(extra.setFromEuler(angles)).toArray(track.values,i*4);
      });
    }
  }
}

export function rollPivot(model){
  const home=model.position.clone(),base=model.quaternion.clone();
  const pivot=new T.Vector3(0,.575,.157).multiplyScalar(model.scale.x);
  const anchor=pivot.clone().applyQuaternion(base).add(home),offset=new T.Vector3();
  const S=T.MathUtils.smoothstep;
  return t=>{
    const p=S(t,.095,.565);
    const tuck=S(t,.095,.20)*(1-S(t,.42,.565));
    model.quaternion.copy(base);
    model.position.copy(home);
    if(!tuck)return;
    model.rotateX(2*Math.PI*p);
    model.rotateZ(.32*Math.sin(Math.PI*p));
    model.position.copy(anchor).sub(offset.copy(pivot).applyQuaternion(model.quaternion));
    model.position.y-=.083*tuck;
  };
}
