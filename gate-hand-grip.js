import * as T from 'three';

const v=()=>new T.Vector3();
const up=new T.Vector3(0,1,0);
const sculptBore=.033;
const cuffCut=.004;

function gripSocket(bones,side,shaftRadius){
  const joint=name=>bones.get(side+'Hand'+name);
  const hand=joint(''),middle=joint('Middle1');
  const axis=v().subVectors(joint('Index1').position,joint('Pinky1').position).normalize();
  const forward=joint('Middle2').position.clone().applyQuaternion(middle.quaternion)
    .projectOnPlane(axis).normalize();
  const palm=v().crossVectors(forward,axis).normalize().multiplyScalar(side==='Right'?1:-1);
  const radius=shaftRadius/hand.getWorldScale(v()).y;
  const position=middle.position.clone().addScaledVector(forward,radius*(side==='Right'?1.24:.7))
    .addScaledVector(palm,radius+.010);
  return {hand,axis,palm,position,forward:middle.position.clone(),radius};
}

function attachFist(source,grip,side){
  // In the sculpt +Y runs through the bore, and the thumb sits on +Z.
  const {hand,axis,position,forward,radius}=grip;
  const mirror=side==='Right'?1:-1;
  const scale=radius/sculptBore;
  const cuff=new T.Vector3(-.080,.121,.013);
  const cuffAxis=cuff.clone().normalize();
  const knuckleWidth=1.24;
  const wristLength=side==='Right'?.055:.043;
  const shorten=cuff.y*knuckleWidth-wristLength;
  const sleeve=forward.clone().setLength(.002);
  const rotation=new T.Quaternion().setFromUnitVectors(up,axis);
  const sourceRadial=cuff.clone().setY(0).normalize();
  sourceRadial.z*=mirror;
  sourceRadial.applyQuaternion(rotation);
  const sleeveRadial=sleeve.clone().sub(position).projectOnPlane(axis).normalize();
  rotation.premultiply(new T.Quaternion().setFromUnitVectors(sourceRadial,sleeveRadial));
  position.copy(sleeve).sub(cuff.setY(wristLength).setZ(cuff.z*mirror).multiplyScalar(scale)
    .applyQuaternion(rotation));

  const insert=forward.clone().setLength(-.010/scale).applyQuaternion(rotation.clone().invert());
  insert.z*=mirror;
  const geometry=source.geometry.clone(),vertices=geometry.attributes.position,point=v();
  for(let i=0;i<vertices.count;i++){
    point.fromBufferAttribute(vertices,i);
    // Ease the wrist into the bracer over the full palm-to-cuff span.
    const wrist=T.MathUtils.smoothstep(point.dot(cuffAxis),.036,.172);
    const fingerEnd=T.MathUtils.smoothstep(point.z,.020,.044)
      *T.MathUtils.smoothstep(point.x,-.008,.040)
      *(1-T.MathUtils.smoothstep(point.y,.028,.056));
    // Curl the exposed pads toward the thumb without narrowing the shaft hole.
    const angle=.38*fingerEnd;
    const x=point.x*Math.cos(angle)-point.z*Math.sin(angle);
    const z=point.x*Math.sin(angle)+point.z*Math.cos(angle);
    const y=point.y*knuckleWidth-shorten*wrist;
    vertices.setXYZ(i,x+insert.x*wrist,y+insert.y*wrist,z+insert.z*wrist);
  }
  geometry.computeVertexNormals();
  const fist=new T.Mesh(geometry,source.material);
  fist.name=side==='Right'?'天兵右手握拳':'天兵左手握拳';
  fist.position.copy(position);
  fist.quaternion.copy(rotation);
  fist.scale.set(scale,scale,scale*mirror);
  hand.add(fist);
}

function trimOpenHands(mesh,grips){
  const geometry=mesh.geometry;
  const {position,skinIndex,skinWeight}=geometry.attributes;
  const hidden=new Uint8Array(position.count),point=v(),toWrist=new T.Matrix4();
  for(const {hand,forward} of Object.values(grips)){
    const handBones=new Set();
    hand.traverse(bone=>{if(bone.isBone)handBones.add(mesh.skeleton.bones.indexOf(bone))});
    const sleeveAxis=forward.clone().normalize();
    toWrist.copy(hand.matrixWorld).invert().multiply(mesh.matrixWorld);
    for(let i=0;i<position.count;i++){
      let influence=0;
      for(let j=0;j<4;j++){
        if(handBones.has(skinIndex.getComponent(i,j)))influence+=skinWeight.getComponent(i,j);
      }
      if(influence<.35)continue;
      mesh.getVertexPosition(i,point).applyMatrix4(toWrist);
      if(point.dot(sleeveAxis)>cuffCut)hidden[i]=1;
    }
  }
  const indices=[];
  for(let i=0;i<geometry.index.count;i+=3){
    const a=geometry.index.getX(i),b=geometry.index.getX(i+1),c=geometry.index.getX(i+2);
    if(!hidden[a]&&!hidden[b]&&!hidden[c])indices.push(a,b,c);
  }
  mesh.geometry=geometry.clone();
  mesh.geometry.setIndex(indices);
}

export function fitSoldierHands(mesh,bones,sculpt){
  const grips={Right:gripSocket(bones,'Right',.026),Left:gripSocket(bones,'Left',.025)};
  trimOpenHands(mesh,grips);
  for(const [side,grip] of Object.entries(grips))attachFist(sculpt,grip,side);
  return grips;
}
