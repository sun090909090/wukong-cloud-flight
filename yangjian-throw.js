import * as T from 'three';

// The hand keeps its animated socket throughout. Move the same mesh and tip
// to a second socket, fixed in arena space while the actor changes heading.
export function makeRiptideThrow(boss){
  const {anchor,weapon,tip}=boss,prop=tip.parent;
  const flight=new T.Group();
  const start=new T.Vector3(),target=new T.Vector3(),hand=new T.Vector3();
  const launch=new T.Quaternion(),rotation=new T.Quaternion(),wrist=new T.Quaternion();
  const axis=new T.Vector3(),up=new T.Vector3(),forward=new T.Vector3(),roll=new T.Quaternion();
  const ease=T.MathUtils.smoothstep;
  function reset(){
    if(!flight.parent)return;
    weapon.add(prop);
    flight.removeFromParent();
  }
  function step(move,t){
    const caught=move.beats[move.rushBeat][0];
    if(t<move.release||t>=caught)return reset();
    weapon.updateWorldMatrix(true,false);
    weapon.matrixWorld.decompose(hand,wrist,flight.scale);
    if(!flight.parent){
      start.copy(hand);
      launch.copy(wrist);
      const {aimX:x,aimZ:z}=boss;
      forward.set(x,0,z);
      target.set(1.63*x-.99*z,1.87,1.63*z+.99*x).add(anchor.position);
      up.set(.11*z+.08*x,1,.08*z-.11*x).normalize();
      axis.set(1,0,0).applyQuaternion(launch);
      rotation.setFromUnitVectors(axis,up).multiply(launch);
      anchor.parent.add(flight);
      flight.add(prop);
    }
    const elapsed=t-move.release;
    const out=1-Math.max(0,1-elapsed/.44)**3;
    const reach=ease(t,caught-.115,caught);
    flight.position.lerpVectors(start,target,out);
    flight.position.y+=.47*Math.sin(Math.PI*ease(elapsed,0,.53))-.12*ease(elapsed,.53,.93);
    flight.position.lerp(hand,reach);
    flight.quaternion.slerpQuaternions(launch,rotation,out);
    roll.setFromAxisAngle(up,2*Math.PI*ease(elapsed,0,.74));
    flight.quaternion.premultiply(roll);
    roll.setFromAxisAngle(forward,.29*Math.sin(elapsed*10)*out*Math.exp(-elapsed*1.2));
    flight.quaternion.premultiply(roll).slerp(wrist,ease(t,caught-.18,caught));
  }
  return {step,reset,get grip(){return flight.parent?flight:weapon}};
}
