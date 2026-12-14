import * as T from 'three';

const vec=()=>new T.Vector3();
const up = new T.Vector3(0,1,0);
const rotation = new T.Quaternion(), parentRotation = new T.Quaternion();
const bonePosition = vec(), currentAxis = vec(), targetAxis = vec();
export function orient(bone, worldRotation) {
  bone.parent.getWorldQuaternion(parentRotation);
  bone.quaternion.copy(parentRotation.invert()).multiply(worldRotation);
}
export function aim(bone, child, target) {
  bone.getWorldPosition(bonePosition);
  child.getWorldPosition(currentAxis).sub(bonePosition).normalize();
  targetAxis.copy(target).sub(bonePosition).normalize();
  rotation.setFromUnitVectors(currentAxis,targetAxis).multiply(bone.getWorldQuaternion(parentRotation));
  orient(bone,rotation);
}

// Analytic two-link IK with a stable, character-relative elbow/knee pole.
const origin=vec(), along=vec(), normal=vec(), elbow=vec();
export function solve(limb, target, pole, scale=1) {
  const {top, mid, end} = limb, a=limb.a*scale, b=limb.b*scale;
  top.getWorldPosition(origin);
  along.subVectors(target,origin);
  const distance=T.MathUtils.clamp(along.length(),Math.abs(a-b)+.0001,a+b-.0001);
  along.normalize();
  normal.copy(pole).addScaledVector(along,-pole.dot(along));
  if (normal.lengthSq()<1e-8) normal.copy(up).cross(along);
  normal.normalize();
  const axial=(a*a-b*b+distance*distance)/(2*distance);
  elbow.copy(origin).addScaledVector(along,axial).addScaledVector(normal,Math.sqrt(Math.max(0,a*a-axial*axial)));
  aim(top,mid,elbow);
  aim(mid,end,target);
}
export function chain(top,mid,end) {
  return {top,mid,end,a:mid.position.length(),b:end.position.length()};
}
