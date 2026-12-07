import * as T from 'three';

export function attachIdleHand(mesh,wrist,hand,axis,scene){
  const geometry=mesh.geometry;
  const {skinIndex,skinWeight,position}=geometry.attributes;
  const wristIndex=mesh.skeleton.bones.indexOf(wrist);
  const sleeve=new T.Vector3(),sample=new T.Vector3();
  let sleeveSamples=0;
  const replace=new Uint8Array(position.count);
  for(let i=0;i<position.count;i++){
    if(position.getX(i)<-.4 && Math.abs(position.getY(i)-.86)<.005){
      sleeve.add(mesh.localToWorld(mesh.getVertexPosition(i,sample)));sleeveSamples++;
    }
    for(let k=0;k<4;k++){
      if(skinIndex.getComponent(i,k)===wristIndex && skinWeight.getComponent(i,k)>.20 && position.getY(i)<.863)
        replace[i]=1;
    }
  }
  const indices=[];
  for(let i=0;i<geometry.index.count;i+=3){
    const a=geometry.index.getX(i),b=geometry.index.getX(i+1),c=geometry.index.getX(i+2);
    if(!replace[a]&&!replace[b]&&!replace[c])indices.push(a,b,c);
  }
  geometry.setIndex(indices);

  // Sculpt coordinates have Y along the shaft and Z on the thumb side.
  const front=new T.Vector3(0,0,-1);
  front.addScaledVector(axis,-axis.dot(front)).normalize();
  const across=axis.clone().cross(front);
  const frame=new T.Matrix4().makeBasis(across,axis,front);
  hand.quaternion.setFromRotationMatrix(frame);
  const cuff=new T.Vector3(-.080,.104,.009).applyQuaternion(hand.quaternion);
  const grip=sleeve.divideScalar(sleeveSamples).sub(cuff);
  hand.position.copy(grip);
  scene.add(hand);wrist.attach(hand);
  return grip;
}
