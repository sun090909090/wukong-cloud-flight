import * as T from 'three';

const jointWeights={Spine:.16,Spine2:.15,Neck:.048};

export function makeGateHitRecoil(model){
  const joints=[];
  model.traverse(bone=>{
    if(!bone.isBone)return;
    const name=bone.name.replace(/^mixamorig[:_]?/i,'');
    const weight=jointWeights[name];
    if(weight)joints.push({bone,weight,name,base:new T.Quaternion()});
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
      if(age>.32)return;
      const {smoothstep}=T.MathUtils;
      const envelope=smoothstep(age,0,.056)*(1-smoothstep(age,.085,.31));
      for(const {bone,weight,base,name} of joints){
        base.copy(bone.quaternion);
        bone.parent.getWorldQuaternion(parent).invert();
        local.copy(axis).applyQuaternion(parent);
        bone.quaternion.premultiply(turn.setFromAxisAngle(local,weight*power*envelope));
        if(twist){
          const head=name==='Neck';
          const response=head?smoothstep(age,0,.039)*(1-smoothstep(age,.061,.23)):envelope;
          bone.rotateY(twist*response*(head?.77:.41));
          bone.rotateZ(twist*response*(head?-.52:.19));
        }
      }
      applied=true;
    }
  };
}
