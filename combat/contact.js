import * as T from 'three';
const v=()=>new T.Vector3(), clamp=T.MathUtils.clamp;
// Closest points of two finite segments (shaft sweep slice vs upright hurt capsule).
const d1=v(),d2=v(),r=v(),other=v();
export function capsuleContact(a,b,c,d,contact) {
  d1.subVectors(b,a);d2.subVectors(d,c);r.subVectors(a,c);
  const aa=d1.lengthSq(),ee=d2.lengthSq(),bb=d1.dot(d2),cc=d1.dot(r),ff=d2.dot(r);
  const denom=aa*ee-bb*bb;
  let s=denom>1e-9?clamp((bb*ff-cc*ee)/denom,0,1):0;
  const t=clamp((bb*s+ff)/ee,0,1);
  s=clamp((bb*t-cc)/Math.max(aa,1e-9),0,1);
  contact.copy(a).addScaledVector(d1,s);other.copy(c).addScaledVector(d2,t);
  return contact.distanceToSquared(other);
}

