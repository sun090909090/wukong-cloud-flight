// Gate-only choreography. Times are in clip seconds, travel is in world units.
import * as T from 'three';
import {moves} from './combat/moves.js';
const S=T.MathUtils.smoothstep;
export const steps={
  Attack1:{foot:1,up:.08,land:.43,drive:[.33,.69],travel:.26,lift:.10,release:.89},
  Attack2:{foot:0,up:.02,land:.29,drive:[.055,.32],travel:.47,lift:.17,release:.56},
  Attack3:{foot:1,up:.025,land:.24,drive:[.08,.31],travel:.30,lift:.13,release:.69},
  HeavyAttack:{foot:1,up:.12,land:.44,drive:[.28,.60],travel:.34,lift:.14,release:.96}
};
// Bake weight transfers into the gate variant so grip IK follows the moving torso.
export const gateMoves={...moves};
for(const id of Object.keys(steps)){
  const m=moves[id],h=m.hits[0],heavy=id==='HeavyAttack';
  gateMoves[id]={...m,keys:m.keys.map(([t,src])=>{
    const r=src.slice();
    // Carry the rising rod into the overhead finish when a light input is buffered.
    if(id==='Attack2'&&t===.55)r.splice(0,8,-57,54,-.12,1.28,.27,-36,.07,-6);
    if(id==='Attack3'&&t===0)r.splice(0,8,-57,54,-.12,1.28,.27,-36,.07,-6);
    const load=S(t,0,h[0]*.72)*(1-S(t,h[0]*.73,h[0]+.02)),
      drive=S(t,h[0]*.77,h[1])*(1-S(t,steps[id].release,m.duration));
    const lateral=id==='Attack2'?-1:1;
    const stance=r[9]?.slice()??Array(8).fill(0);
    stance[0]+=lateral*(-.035*load+.045*drive);
    stance[1]+=-.042*load+.049*drive;r[9]=stance;
    r[6]+=(id==='Attack2'?.046:.022)*load+(heavy?.095:id==='Attack3'?.077:.026)*drive;
    r[7]+=(heavy?8:4)*drive;
    return [t,r];
  })};
}
// The gate always chains the sweep into the lift. Keep the supporting hand
// attached through that blend instead of playing the solo sweep's release.
gateMoves.Attack1.grips=gateMoves.Attack1.grips.map(row=>{
  const [t]=row;
  return t>=.705 && t<=.949 ? [t,.26,.04,1] : row;
});
gateMoves.Attack2.grips=[[0,.26,.04,1],[.18,.25,.02,1],[.38,.23,0,1],[.78,.23,0,1]];
export function makeFootPlants(rig){
  const feet=rig.legs.map(()=>({pin:new T.Vector3(),end:new T.Vector3(),sole:new T.Quaternion()}));
  const target=new T.Vector3(),natural=new T.Vector3(),sole=new T.Quaternion(),pole=new T.Vector3();
  const pose=rig.legs.flatMap(l=>[l.top,l.mid,l.end]).map(b=>[b,new T.Quaternion()]);
  const hips=rig.legs[0].top.parent, hipPoint=new T.Vector3();
  // Relative ankle Z, height above rest and sole pitch. Samples before and
  // after one cycle preserve the tangent through the running loop seam.
  const path=[
    [-.12,-.19,.385,83],[-.05,-.045,.36,72],[0,.066,.31,59],
    [.09,.275,.211,31],[.17,.367,.088,5],[.224,.326,.024,-5],
    [.269,.218,0,0],[.445,-.154,0,0],[.49,-.25,.033,16],
    [.57,-.45,.102,40],[.65,-.556,.154,55],[.738,-.575,.211,68],
    [.807,-.435,.319,81],
    [.88,-.19,.385,83],[.95,-.045,.36,72],[1,.066,.31,59],[1.09,.275,.211,31]
  ];
  const anklePath=new T.CubicInterpolant(path.map(k=>k[0]),path.flatMap(k=>k.slice(1)),3);
  const plantedSole=new T.Quaternion(),toe=new T.Quaternion(),across=new T.Vector3(1,0,0);
  let dirty=false,originalY=0;
  function savePose(){
    if(dirty)return;
    for(const [b,q] of pose)q.copy(b.quaternion);
    dirty=true;originalY=hips.position.y;
  }
  // Capture the supporting ankle in world space, after arena clipping.
  // Preserve the animated knee plane through the turn and release before takeoff.
  function support(i,t,start,down,up,end){
    const leg=rig.legs[i],f=feet[i];
    if(t<start||t>=end)return;
    leg.end.getWorldPosition(natural);
    if(f.start!==start){
      f.start=start;
      f.pin.copy(natural);
      f.pin.y=rig.model.localToWorld(target.copy(leg.ankle)).y;
    }
    const weight=S(t,start,down)*(1-S(t,up,end));
    target.lerpVectors(natural,f.pin,weight);
    leg.top.getWorldPosition(hipPoint);
    leg.mid.getWorldPosition(pole).sub(hipPoint);
    leg.end.getWorldQuaternion(sole);
    rig.placeLeg(leg,target,pole,sole);
  }
  return {
    restore(){if(dirty){hips.position.y=originalY;for(const [b,q] of pose)b.quaternion.copy(q)}dirty=false},
    startCombo(){for(const f of feet)f.start=null},
    solveRun(phase,weight,stride){
      // The imported charge contacts left then right. Match the ankle's
      // backward travel to the distance that advances the phase in flight.js.
      savePose();
      for(const leg of rig.legs){
        const t=(phase+(leg.side<0?.5:0))%1;
        const [z,y,pitch]=anklePath.evaluate(t);
        const contact=S(t,.21,.268)*(1-S(t,.445,.54));
        leg.end.getWorldPosition(natural);
        target.set(leg.side*(.097+.021*(1-contact)*Math.sin(2*Math.PI*(t+.17))),
          leg.ankle.y+(1-contact)*Math.max(0,y),
          T.MathUtils.lerp(z,(.372-t)*stride/rig.model.scale.x,contact));
        rig.model.localToWorld(target).lerp(natural,1-weight);
        leg.end.getWorldQuaternion(sole);
        rig.model.getWorldQuaternion(plantedSole).multiply(toe.setFromAxisAngle(across,T.MathUtils.degToRad((1-contact)*pitch))).multiply(leg.sole);
        sole.slerp(plantedSole,weight);
        pole.set(leg.side*.082,0,1).transformDirection(rig.model.matrixWorld);
        rig.placeLeg(leg,target,pole,sole);
      }
    },
    solveClinch(t){
      savePose();
      support(1,t,.18,.27,.51,.71);
      support(0,t,.65,.76,1.05,1.29);
      support(1,t,1.22,1.33,1.58,1.74);
      support(0,t,1.69,1.79,1.99,2.19);
    },
    solveRise(t,pivot){
      savePose();
      support(1,t,pivot-.19,pivot-.11,pivot+.32,pivot+.45);
      support(0,t,pivot-.085,pivot-.01,pivot+.092,pivot+.184);
    },
    solveCombo(t,plants){
      savePose();
      if(plants){
        for(const [foot,start,down,up,end] of plants)support(foot,t,start,down,up,end);
        return;
      }
      support(1,t,.10,.19,.25,.37);
      support(0,t,.33,.42,.69,.83);
      support(1,t,.79,.92,1.11,1.24);
      support(0,t,.97,1.08,1.22,1.36);
      support(1,t,1.66,1.75,2.02,2.21);
    },
    plant(id,travel,yaw){
      const s=steps[id];
      rig.legs.forEach((leg,i)=>{
        const f=feet[i];leg.end.getWorldPosition(f.pin);leg.end.getWorldQuaternion(f.sole);
        f.end.copy(f.pin);
        if(i===s.foot){
          const offset=leg.ankle.clone();offset.x+=leg.side*.044;offset.z+=leg.side*.11;
          rig.model.localToWorld(offset);
          f.end.x=offset.x-Math.sin(yaw)*travel;f.end.z=offset.z-Math.cos(yaw)*travel;
        }
      });
    },
    solve(id,t){
      const s=steps[id];if(!s)return;
      const weight=1-S(t,s.release,moves[id].duration);
      savePose();
      // Keep the stance knee unlocked even at the end of the root step.
      const stance=1-s.foot, leg=rig.legs[stance],pin=feet[stance].pin,scale=rig.model.scale.x;
      leg.top.getWorldPosition(hipPoint);
      const lateral=(hipPoint.x-pin.x)**2+(hipPoint.z-pin.z)**2;
      const reach=(leg.a+leg.b)*scale-.01;
      const drop=hipPoint.y-pin.y-Math.sqrt(Math.max(0,reach*reach-lateral));
      hips.position.y-=Math.min(.18,Math.max(0,drop))*weight/scale;
      rig.legs.forEach((leg,i)=>{
        const f=feet[i],p=S(t,s.up,s.land);
        leg.end.getWorldPosition(natural);leg.end.getWorldQuaternion(sole);
        target.lerpVectors(f.pin,f.end,p);
        if(i===s.foot)target.y+=s.lift*Math.sin(Math.PI*p);
        target.lerp(natural,1-weight);sole.slerp(f.sole,weight);
        pole.set(leg.side*.13,0,1).transformDirection(rig.model.matrixWorld);
        rig.placeLeg(leg,target,pole,sole);
      });
    }
  };
}
