import * as T from 'three';
import {chain,orient,solve} from './combat/limb-ik.js';

const vector=()=>new T.Vector3();

// Work in the shared duel frame: actor A faces -Z and B faces +Z.
// Keep the original grip animation on top of the captured weight transfer.
export function makeClinchBody(model,actor){
  const bones=new Map();
  model.traverse(node=>{
    if(node.isBone)bones.set(node.name.replace(/^mixamorig[:_]?/i,''),node);
  });
  const hips=bones.get('Hips'),spine=bones.get('Spine');
  const savedHip=vector(),savedSpine=new T.Quaternion();
  const world=new T.Quaternion(),lean=new T.Quaternion();
  const forward=vector(),lateral=vector(),up=new T.Vector3(0,1,0);
  const footTarget=vector(),pole=vector(),hipWorld=vector();
  const legs=['Left','Right'].map(side=>{
    const leg=chain(bones.get(side+'UpLeg'),bones.get(side+'Leg'),bones.get(side+'Foot'));
    return {...leg,ankle:vector(),sole:new T.Quaternion()};
  });
  const arm=chain(bones.get('LeftArm'),bones.get('LeftForeArm'),bones.get('LeftHand'));
  const hand=vector(),wrist=new T.Quaternion();
  const saved=[...legs,arm].flatMap(limb=>[limb.top,limb.mid,limb.end])
    .map(bone=>({bone,rest:new T.Quaternion()}));
  let applied=false;
  function restore(){
    if(!applied)return;
    hips.position.copy(savedHip);
    spine.quaternion.copy(savedSpine);
    for(const {bone,rest} of saved)bone.quaternion.copy(rest);
    applied=false;
  }
  function apply(values,weight,heading,load=0,recoil=0){
    if(!weight)return;
    savedHip.copy(hips.position);
    savedSpine.copy(spine.quaternion);
    for(const {bone,rest} of saved)rest.copy(bone.quaternion);
    applied=true;
    const i=actor*6;
    const drop=T.MathUtils.clamp((.965-values[i])*1.32+.24*load,0,.34)*weight;
    const scale=hips.getWorldScale(hipWorld).y;
    forward.set(Math.sin(heading),0,Math.cos(heading));
    lateral.set(forward.z,0,-forward.x);
    for(const leg of legs){
      leg.end.getWorldPosition(leg.ankle);
      leg.end.getWorldQuaternion(leg.sole);
    }
    hips.getWorldPosition(hipWorld).y-=drop;
    hips.position.copy(hips.parent.worldToLocal(hipWorld));
    const bend=((values[i+2]-.06)*2.15+.38*recoil)*weight;
    const tilt=(values[i+1]-(actor?.08:-.15))*2.55*weight;
    spine.getWorldQuaternion(world);
    world.premultiply(lean.setFromAxisAngle(lateral,bend));
    world.premultiply(lean.setFromAxisAngle(forward,-tilt));
    orient(spine,world);

    // The free arm follows B's raised/recovering wrist. A keeps both
    // hands on the staff, with the elbow turning under its planted wrist.
    arm.end.getWorldPosition(hand);
    arm.end.getWorldQuaternion(wrist);
    arm.top.getWorldPosition(hipWorld);
    arm.mid.getWorldPosition(pole).sub(hipWorld).normalize();
    pole.y+=weight*(values[i+3]+.08)*3;
    if(actor){
      hand.y+=weight*(values[i+4]+.32)*1.52;
      hand.addScaledVector(lateral,weight*(values[i+1]-.08)*2.1);
    }
    solve(arm,hand,pole,scale);
    orient(arm.end,wrist);
    for(const [index,leg] of legs.entries()){
      const side=index===0?1:-1;
      const lift=Math.max(0,values[i+5]*side)*weight;
      footTarget.copy(leg.ankle).addScaledVector(up,lift);
      leg.top.getWorldPosition(hipWorld);
      leg.mid.getWorldPosition(pole).sub(hipWorld);
      solve(leg,footTarget,pole,scale);
      orient(leg.end,leg.sole);
    }
  }
  return {restore,apply};
}
