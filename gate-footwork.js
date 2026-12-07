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
export function makeFootPlants(rig){
  const feet=rig.legs.map(()=>({pin:new T.Vector3(),end:new T.Vector3(),sole:new T.Quaternion()}));
  const target=new T.Vector3(),natural=new T.Vector3(),sole=new T.Quaternion(),pole=new T.Vector3();
  const pose=rig.legs.flatMap(l=>[l.top,l.mid,l.end]).map(b=>[b,new T.Quaternion()]);
  const hips=rig.legs[0].top.parent, hipPoint=new T.Vector3();
  let dirty=false,originalY=0;
  return {
    restore(){if(dirty){hips.position.y=originalY;for(const [b,q] of pose)b.quaternion.copy(q)}dirty=false},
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
      for(const [b,q] of pose)q.copy(b.quaternion);dirty=true;originalY=hips.position.y;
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
