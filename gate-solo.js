import * as T from 'three';
import {aim,orient} from './combat/limb-ik.js';
import {advance,butterfly} from './combat/cmu-solo.js';

export const soloDuration=1.8;
const ease=T.MathUtils.smoothstep,vec=()=>new T.Vector3();
const up=new T.Vector3(0,1,0);
function track(rows){
  return new T.LinearInterpolant(rows.map((_,i)=>i/(rows.length-1)),rows.flat(),25);
}
const step=track(advance),spin=track(butterfly);

// The hips carry the existing two-hand pose. Match the captured pelvis
// and trunk basis in world space, then retarget each leg by direction.
function performer(model){
  const bones={};
  model.traverse(b=>{if(b.isBone)bones[b.name.replace(/^mixamorig[:_]?/i,'')]=b});
  const hips=bones.Hips,neck=bones.Neck;
  const legs=['Left','Right'].map(side=>['UpLeg','Leg','Foot','ToeBase'].map(name=>bones[side+name]));
  const saved=[hips,bones.Spine2,bones.Neck,...legs.flatMap(l=>l.slice(0,3))].map(b=>[b,new T.Quaternion()]);
  const pos=vec(),point=vec(),other=vec(),x=vec(),y=vec(),z=vec();
  const matrix=new T.Matrix4(),base=new T.Quaternion(),goal=new T.Quaternion(),q=new T.Quaternion();
  let active=false;
  function basis(out){
    y.normalize();z.crossVectors(x,y).normalize();x.crossVectors(y,z);
    return out.setFromRotationMatrix(matrix.makeBasis(x,y,z));
  }
  function restore(){
    if(!active)return;
    hips.position.copy(pos);
    for(const [b,r] of saved)b.quaternion.copy(r);
    active=false;
  }
  function pose(row,yaw,weight,shift,lift,lean,twist,nod){
    if(!weight)return;
    active=true;pos.copy(hips.position);
    for(const [b,r] of saved)r.copy(b.quaternion);
    legs[0][0].getWorldPosition(x).sub(legs[1][0].getWorldPosition(other));
    neck.getWorldPosition(y).sub(hips.getWorldPosition(point));
    basis(base);
    x.fromArray(row,1).applyAxisAngle(up,yaw);
    y.fromArray(row,4).applyAxisAngle(up,yaw);
    y.z+=lean;
    basis(goal).multiply(base.invert()).multiply(hips.getWorldQuaternion(q));
    orient(hips,goal);
    point.z+=shift;point.y+=lift;
    hips.position.lerp(hips.parent.worldToLocal(point),weight);
    for(const [i,leg] of legs.entries()){
      for(let j=0;j<3&&leg[j+1];j++){
        leg[j].getWorldPosition(point);
        point.add(other.fromArray(row,7+i*9+j*3).applyAxisAngle(up,yaw));
        aim(leg[j],leg[j+1],point);
      }
    }
    // Turn the upper body as a unit to preserve both grip offsets.
    bones.Spine2.rotateY(twist);
    bones.Neck.rotateY(-.62*twist);
    bones.Neck.rotateX(nod);
    for(const [b,r] of saved)b.quaternion.slerp(r,1-weight);
  }
  return {pose,restore};
}

// Only used by the fixed-axis showcase (hero at +Z, opponent at -Z).
export function makeSolo(hero,boss){
  const a=performer(hero),b=performer(boss);
  return {
    restore(){a.restore();b.restore()},
    sample(t){
      const wind=ease(t,0,.26)*(1-ease(t,1.49,soloDuration));
      const dodge=ease(t,.13,.48)*(1-ease(t,.52,.81));
      const press=ease(t,.16,.54)*(1-ease(t,.58,.88));
      const recoil=ease(t,.86,1.055)*(1-ease(t,1.13,1.58));
      const recover=ease(t,1.16,1.36)*(1-ease(t,1.39,1.71));
      const load=ease(t,.36,.61)*(1-ease(t,.61,.8));
      // Shorten the wind-up and give the two crossing legs more screen time.
      // Maintain forward motion through landing, then compress and recover.
      const phase=(t-.35)/1.32+.034*Math.sin((t-.35)*2*Math.PI/1.32);
      const w=spin.evaluate(phase),g=step.evaluate(t/.91);
      const u=T.MathUtils.clamp((t-.69)/.62,0,1);
      const arc=4*u*(1-u);
      const land=ease(t,1.08,1.31)*(1-ease(t,1.34,1.59));
      const travel=ease(t,.65,1.02)*(1-ease(t,1.12,1.58));
      b.pose(g,Math.PI,wind,.67*ease(t,.06,.49)+.14*press-.59*recoil-.23*recover,
        g[0]-.93-.14*recoil-.09*recover,.038*press-.21*recoil,
        .33*press-.39*recoil+.17*recover,.19*recoil-.10*press);
      a.pose(w,-2.72,wind*ease(t,.08,.43),.17*dodge-.52*travel-.19*land,
        w[0]-.74+.66*arc+.04*land-.06*load,.04*dodge,
        -.29*load+.29*travel-.26*land,-.21*load-.23*land);
    }
  };
}
