import * as T from 'three';

// Bend, propagation delay and share of the axial rotation. Leave the
// pelvis and legs to the animation and the planted-foot solver.
const response={
  Spine:[.13,.018,.24],Spine1:[.083,.009,.21],
  Spine2:[.17,0,.55],Neck:[.075,.041,-.32]
};

export function makeGateHitRecoil(model){
  const joints=[];
  model.traverse(bone=>{
    if(!bone.isBone)return;
    const name=bone.name.replace(/^mixamorig[:_]?/i,'');
    if(!response[name])return;
    const [weight,delay,yaw]=response[name];
    joints.push({bone,weight,delay,yaw,base:new T.Quaternion()});
  });
  const axis=new T.Vector3(),local=new T.Vector3(),parent=new T.Quaternion(),turn=new T.Quaternion();
  let age=1,power=0,applied=false,twist=0;

  function restore(){
    if(!applied)return;
    for(const {bone,base} of joints)bone.quaternion.copy(base);
    applied=false;
  }

  return {
    start(dir,force,yaw=0){
      axis.set(dir.z,0,-dir.x).normalize();
      age=0;power=force;twist=yaw;
    },
    restore,
    reset(){restore();age=1;power=0},
    step(dt){
      age+=dt;
      if(age>.49)return;
      const {smoothstep}=T.MathUtils;
      const duration=.25+.10*Math.min(power,1);
      for(const {bone,weight,base,delay,yaw} of joints){
        const t=(age-delay)/duration;
        const drive=smoothstep(t,0,.18)*(1-smoothstep(t,.26,.81));
        const rebound=smoothstep(t,.61,.84)*(1-smoothstep(t,.84,1.24));
        const envelope=drive-.16*rebound;
        base.copy(bone.quaternion);
        bone.parent.getWorldQuaternion(parent).invert();
        local.copy(axis).applyQuaternion(parent);
        bone.quaternion.premultiply(turn.setFromAxisAngle(local,weight*power*envelope));
        if(twist){
          local.set(0,1,0).applyQuaternion(parent);
          bone.quaternion.premultiply(turn.setFromAxisAngle(local,twist*yaw*envelope));
        }
      }
      applied=true;
    }
  };
}
