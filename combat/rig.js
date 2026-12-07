import * as T from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { OBJLoader } from '../vendor/addons/loaders/OBJLoader.js';
import { finishCostume, makeReflectionMap, smoothStaffNormals } from '../lookdev.js';
import { moves } from './moves.js';

const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const rad = T.MathUtils.degToRad;
const up = vec(0,1,0);
const rotation = new T.Quaternion(), parentRotation = new T.Quaternion();
const bonePosition = vec(), currentAxis = vec(), targetAxis = vec();
function orient(bone, worldRotation) {
  bone.parent.getWorldQuaternion(parentRotation);
  bone.quaternion.copy(parentRotation.invert()).multiply(worldRotation);
}
function aim(bone, child, target) {
  bone.getWorldPosition(bonePosition);
  child.getWorldPosition(currentAxis).sub(bonePosition).normalize();
  targetAxis.copy(target).sub(bonePosition).normalize();
  rotation.setFromUnitVectors(currentAxis,targetAxis).multiply(bone.getWorldQuaternion(parentRotation));
  orient(bone,rotation);
}

// Analytic two-link IK with a stable, character-relative elbow/knee pole.
const origin=vec(), along=vec(), normal=vec(), elbow=vec();
function solve(limb, target, pole, scale=1) {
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
function chain(top,mid,end) {
  return {top,mid,end,a:mid.position.length(),b:end.position.length()};
}

// Expose the existing costume cuff on each side. Sample its centre in wrist space
// before changing indices. This is the same seam used by the flight scene.
function cuffs(mesh, arms) {
  const g=mesh.geometry, {position,skinIndex,skinWeight}=g.attributes;
  const removed=new Int8Array(position.count), p=vec();
  for (const arm of arms) {
    const index=mesh.skeleton.bones.indexOf(arm.end), center=vec();
    let count=0;
    for (let i=0;i<position.count;i++) {
      if (position.getX(i)*arm.side<=0) continue;
      if (position.getX(i)*arm.side>.4 && Math.abs(position.getY(i)-.86)<.005) {
        center.add(arm.end.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i,p))));count++;
      }
      if(position.getY(i)>=.863) continue;
      for(let k=0;k<4;k++) if(skinIndex.getComponent(i,k)===index && skinWeight.getComponent(i,k)>.20) removed[i]=arm.side;
    }
    if(!count) throw new Error('腕口定位失败');
    arm.cuff=center.divideScalar(count);
  }
  const indices=[],leftHandIndices=[];
  for(let i=0;i<g.index.count;i+=3) {
    const a=g.index.getX(i), b=g.index.getX(i+1), c=g.index.getX(i+2);
    if(!removed[a]&&!removed[b]&&!removed[c]) indices.push(a,b,c);
    else if(removed[a]>0||removed[b]>0||removed[c]>0) leftHandIndices.push(a,b,c);
  }
  const handGeometry=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(g.attributes)) handGeometry.setAttribute(name,attribute);
  handGeometry.setIndex(leftHandIndices);
  const leftHand=mesh.clone(false);
  leftHand.geometry=handGeometry;
  leftHand.frustumCulled=false;
  mesh.parent.add(leftHand);
  g.setIndex(indices);
  return leftHand;
}

export async function loadRig(renderer, options={}) {
  const loader=new GLTFLoader();
  const [asset,gripAsset,capeAsset,staff,texture]=options.assets ?? await Promise.all([
    loader.loadAsync('./assets/孙悟空.glb'),loader.loadAsync('./assets/idle-right-grip.glb'),
    loader.loadAsync('./assets/crimson-cape.glb'),new OBJLoader().loadAsync('./assets/staff.obj'),
    new T.TextureLoader().loadAsync('./assets/staff-color.webp')
  ]);
  const model=asset.scene, mesh=model.getObjectByProperty('isSkinnedMesh',true);
  const mixer=new T.AnimationMixer(model);
  const bones=Object.fromEntries(mesh.skeleton.bones.map(b=>[b.name.replace(/^mixamorig:?/,''),b]));
  const bind=new Map(mesh.skeleton.bones.map(b=>[b,b.quaternion.clone()]));
  const hips=bones.Hips, hipRest=hips.position.clone();
  const reflection=options.reflection ?? makeReflectionMap(renderer),wind={value:0};
  finishCostume(mesh,wind,reflection);
  model.add(capeAsset.scene);
  bones.Spine2.attach(capeAsset.scene);
  const cape=capeAsset.scene.getObjectByProperty('isMesh',true);
  // Bend only the free cloth. The neckline stays attached to the animated chest.
  const capeSwing={value:0},capeLift={value:0};
  cape.material.onBeforeCompile=shader=>{
    shader.uniforms.capeSwing=capeSwing;
    shader.uniforms.capeLift=capeLift;
    shader.vertexShader='uniform float capeSwing; uniform float capeLift;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      vec3 collar=vec3(0.,1.22,-.10);
      float clothSpan=smoothstep(.15,1.35,length(position.xz-collar.xz));
      float clothTurn=capeSwing*clothSpan;
      float clothRise=capeLift*clothSpan;
      mat2 clothRotation=mat2(cos(clothTurn),-sin(clothTurn),sin(clothTurn),cos(clothTurn));
      mat2 liftRotation=mat2(cos(clothRise),sin(clothRise),-sin(clothRise),cos(clothRise));
    `).replace('#include <morphnormal_vertex>',`
      #include <morphnormal_vertex>
      objectNormal.xy=liftRotation*objectNormal.xy;
      objectNormal.xz=clothRotation*objectNormal.xz;
    `).replace('#include <morphtarget_vertex>',`
      #include <morphtarget_vertex>
      vec3 clothPoint=transformed-collar;
      clothPoint.xy=liftRotation*clothPoint.xy;
      clothPoint.xz=clothRotation*clothPoint.xz;
      transformed=collar+clothPoint;
    `);
  };
  cape.frustumCulled=false;
  const cue=new T.Object3D(),shaft=new T.Object3D(),cloth=new T.Object3D();
  cue.name='GripMidpoint';shaft.name='ShaftDirection';cloth.name='CapeMotion';model.add(cue,shaft,cloth);
  const arms=[],legs=[];
  for(const [side,prefix] of [[-1,'Right'],[1,'Left']]) {
    arms.push({...chain(bones[prefix+'Arm'],bones[prefix+'ForeArm'],bones[prefix+'Hand']),side});
    const leg=chain(bones[prefix+'UpLeg'],bones[prefix+'Leg'],bones[prefix+'Foot']);
    legs.push({...leg,side,ankle:leg.end.getWorldPosition(vec()),sole:leg.end.getWorldQuaternion(new T.Quaternion())});
  }
  // Keep both grips on the straight section between the engraved end collars.
  const halfGap=.115, rear=.50, front=1.38, length=front+rear;
  const staffBounds=new T.Box3().setFromObject(staff,true);
  const staffScale=length/(staffBounds.max.x-staffBounds.min.x);
  const shaftRadius=.01501*staffScale; // measured on the central OBJ ring
  const handScale=1.70/2.65;
  // Open the fixed grasp for this diameter. The original cuff seam stays pinned.
  const opening=Math.max(0,shaftRadius/handScale-.033);
  gripAsset.scene.traverse(part=>{
    if(!part.isMesh)return;
    const geometry=part.geometry,position=geometry.attributes.position;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i),z=position.getZ(i),r=Math.hypot(x,z);
      const palm=1-T.MathUtils.smoothstep(y,.066,.084);
      if(!palm||r===0)continue;
      const factor=1+opening*palm/r;
      position.setXYZ(i,x*factor,y,z*factor);
    }
    position.needsUpdate=true;geometry.computeVertexNormals();
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
  });
  const leftHand=cuffs(mesh,arms);
  for (const arm of arms) {
    const socket=new T.Group();
    socket.name=arm.side<0?'StaffGrip_R':'StaffGrip_L';
    // Sculpt units came from the 2.65 m flight presentation; this rig is 1.70 m.
    const scale=handScale, mirror=arm.side<0?1:-1;
    const cuff=vec(-.080,.104,.009*mirror).multiplyScalar(scale);
    socket.quaternion.setFromUnitVectors(cuff.clone().normalize(),vec(0,-1,0));
    socket.position.copy(arm.cuff).sub(cuff.applyQuaternion(socket.quaternion));
    arm.end.add(socket);
    const hand=gripAsset.scene.clone(true);
    hand.scale.set(scale,scale,scale*mirror);
    socket.add(hand);
    const poleCue=new T.Object3D();
    poleCue.name='ElbowPole'+(arm.side<0?'R':'L');
    poleCue.position.set(arm.side*.48,-.82,-.94).normalize();
    model.add(poleCue);
    Object.assign(arm,{socket,poleCue,invSocket:socket.quaternion.clone().invert(),wristQ:new T.Quaternion(),offset:vec(),shoulder:vec(),shaftY:vec(),pole:vec(),wrist:vec()});
  }

  texture.colorSpace=T.SRGBColorSpace;
  const metal=new T.MeshStandardMaterial({map:texture,metalness:.79,roughness:.36,envMap:reflection});
  staff.traverse(o=>{if(o.isMesh){smoothStaffNormals(o.geometry);o.material=metal;}});
  // OBJ long axis is X. Right grip local +Y points to the short end of the rod.
  const weapon=new T.Group(),grip=new T.Object3D();
  grip.name='GripSpacing';grip.position.set(.23,0,1);model.add(grip);
  arms[0].socket.add(weapon);
  staff.rotation.z=-Math.PI/2;
  staff.scale.setScalar(staffScale);
  staff.position.y=-((front-rear)/2-halfGap);
  weapon.add(staff);
  const tip=new T.Object3D(), heel=new T.Object3D();
  tip.position.y=-(front-halfGap);heel.position.y=rear+halfGap;
  weapon.add(tip,heel);

  const center=vec(),axis=vec(),forward=vec(),basisX=vec(),basisZ=vec(),delta=vec(),freeWrist=vec();
  const frame=new T.Matrix4(),modelQ=new T.Quaternion();
  const gripOrder=[arms[1],arms[0]];
  function lockGrips() {
    const halfSpan=grip.position.x*.5;
    const scale=model.getWorldScale(delta).x;
    const leftWeight=T.MathUtils.clamp(grip.position.z,0,1);
    leftHand.visible=leftWeight<.97;
    arms[1].socket.visible=!leftHand.visible;
    weapon.position.y=halfSpan-halfGap+grip.position.y;
    model.getWorldQuaternion(modelQ);
    cue.getWorldPosition(center);
    axis.set(0,0,1).applyQuaternion(shaft.quaternion).applyQuaternion(modelQ);
    forward.set(0,0,1).applyQuaternion(modelQ);
    for(const arm of arms) {
      arm.top.quaternion.copy(bind.get(arm.top));
      arm.mid.quaternion.copy(bind.get(arm.mid));
      arm.top.getWorldPosition(arm.shoulder);
      arm.shaftY.copy(axis).multiplyScalar(arm.side);
      // The negative-X edge of each existing hand sculpt meets the sleeve.
      basisX.subVectors(center,arm.shoulder);
      basisX.addScaledVector(arm.shaftY,-basisX.dot(arm.shaftY));
      if(basisX.lengthSq()<1e-7) basisX.copy(forward).cross(arm.shaftY);
      basisX.normalize();basisZ.crossVectors(basisX,arm.shaftY);
      frame.makeBasis(basisX,arm.shaftY,basisZ);
      arm.wristQ.setFromRotationMatrix(frame).multiply(arm.invSocket);
      arm.offset.copy(arm.socket.position).multiplyScalar(scale).applyQuaternion(arm.wristQ).negate().addScaledVector(axis,-arm.side*halfSpan*scale);
      arm.pole.copy(arm.poleCue.position).applyQuaternion(modelQ);
    }
    // Keep the RH grip reachable. Include the LH reach as it closes on the shaft.
    for(let i=0;i<12;i++) {
      let changed=false;
      for(const arm of gripOrder) {
        const weight=arm.side<0?1:leftWeight;
        if(!weight)continue;
        delta.copy(center).add(arm.offset).sub(arm.shoulder);
        const d=delta.length(),limit=(arm.a+arm.b-.002)*scale;
        if(d>limit+.000001){center.addScaledVector(delta,weight*(limit-d)/d);changed=true;}
      }
      if(!changed)break;
    }
    for(const arm of arms) {
      arm.wrist.copy(center).add(arm.offset);
      const weight=arm.side<0?1:leftWeight;
      if(weight<1){
        freeWrist.set(.057,-(arm.a+arm.b-.028),.025).multiplyScalar(scale).applyQuaternion(modelQ).add(arm.shoulder);
        arm.wrist.lerp(freeWrist,1-weight);
      }
      solve(arm,arm.wrist,arm.pole,scale);
      arm.end.quaternion.copy(bind.get(arm.end));
      if(weight) {
        arm.end.parent.getWorldQuaternion(parentRotation);
        arm.end.quaternion.slerp(parentRotation.invert().multiply(arm.wristQ),weight);
      }
    }
  }

  const shaftEuler=new T.Euler(0,0,0,'YXZ');
  function pose(row,key,time) {
    const [heading,pitch,x,y,z,twist,drop,lean,neckTurn=0,stance]=row;
    for(const [b,q] of bind)b.quaternion.copy(q);
    hips.position.copy(hipRest); hips.position.y-=drop;
    if(stance){hips.position.x+=stance[0];hips.position.z+=stance[1];}
    hips.rotateY(rad(twist*.32));
    bones.Spine.rotateY(rad(twist*.30));bones.Spine.rotateX(rad(lean*.5));
    bones.Spine1.rotateY(rad(twist*.25));bones.Spine2.rotateY(rad(twist*.13));
    bones.Spine2.rotateX(rad(lean*.5));bones.Neck.rotateY(rad(-twist*.40+neckTurn));
    for(const leg of legs) {
      const foot=leg.ankle.clone();foot.x+=leg.side*.044;foot.z+=leg.side*.11;
      if(stance){
        const offset=leg.side<0?2:5;
        foot.x+=stance[offset];foot.y+=stance[offset+1];foot.z+=stance[offset+2];
      }
      if(key==='Dodge'){
        const beat=time/.5, swing=Math.sin(Math.PI*beat);
        foot.y+=.14*Math.max(0,Math.sin(2*Math.PI*beat)*leg.side);
        foot.z-=leg.side*.14*swing;
      }
      if(key==='Jump'||key==='JumpAttack'){
        const lift=Math.sin(time/moves[key].duration*Math.PI);
        foot.y+=lift*(leg.side>0?.21:.11);foot.z-=lift*.12;
      }
      solve(leg,foot,vec(.13*leg.side,0,1));orient(leg.end,leg.sole);
    }
    cue.position.set(x,y-drop*.3,z);
    shaft.quaternion.setFromEuler(shaftEuler.set(-rad(pitch),rad(heading),0));
  }
  const clips={};
  for(const [name,move] of Object.entries(options.moves??moves)) {
    const times=[],positions=[],cues=[],directions=[];
    const rotations=new Map([...bind.keys()].map(b=>[b,[]]));
    for(const [time,row] of move.keys) {
      pose(row,name,time);
      times.push(time);positions.push(...hips.position.toArray());cues.push(...cue.position.toArray());directions.push(...shaft.quaternion.toArray());
      for(const [b,values] of rotations) values.push(...b.quaternion.toArray());
    }
    let tracks=Array.from(rotations,([b,values])=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,values));
    tracks.push(new T.VectorKeyframeTrack(hips.name+'.position',times,positions));
    if(name==='Walk') {
      const walk=asset.animations.find(c=>c.name==='Walking');
      tracks=walk.tracks.filter(t=>t.name.endsWith('.quaternion')||t.name===hips.name+'.position').map(t=>{
        const copy=t.clone();
        if(t.name===hips.name+'.position') for(let i=0;i<copy.values.length;i+=3){
          copy.values[i]=hipRest.x;copy.values[i+2]=hipRest.z;
        }
        return copy;
      });
    }
    tracks.push(new T.VectorKeyframeTrack(cue.name+'.position',times,cues),new T.QuaternionKeyframeTrack(shaft.name+'.quaternion',times,directions));
    const grips=move.grips ?? [[0,.23],[move.duration,.23]];
    tracks.push(new T.VectorKeyframeTrack(
      grip.name+'.position',
      grips.map(([time])=>time),
      grips.flatMap(([,width,shift=0,leftWeight=1])=>[width,shift,leftWeight])
    ));
    const rightPole=arms[0].poleCue;
    const defaultPole=rightPole.position.toArray();
    const elbowKeys=[[0,...defaultPole],...(move.rightElbow ?? []),[move.duration,...defaultPole]];
    tracks.push(new T.VectorKeyframeTrack(rightPole.name+'.position',
      elbowKeys.map(([time])=>time),
      elbowKeys.flatMap(([,x,y,z])=>vec(x,y,z).normalize().toArray())));
    const capeKeys=move.cape ?? [[0,0,0],[move.duration,0,0]];
    tracks.push(new T.VectorKeyframeTrack(cloth.name+'.position',
      capeKeys.map(([time])=>time),capeKeys.flatMap(([,swing,lift])=>[swing,lift,0])));
    clips[name]=new T.AnimationClip(name,move.duration,tracks);
  }
  for(const [b,q] of bind)b.quaternion.copy(q);
  hips.position.copy(hipRest);
  return {model,mixer,clips,tip,heel,arms,legs,cape,placeLeg(leg,target,pole,sole){
    solve(leg,target,pole,model.scale.x);orient(leg.end,sole);
  },shaftRadius,lockGrips,animateCloth(time,active){
    const strength=active?.85:.35;
    capeSwing.value=cloth.position.x;
    capeLift.value=cloth.position.y;
    wind.value=time;
    cape.morphTargetInfluences[0]=strength*Math.sin(time*3.5);
    cape.morphTargetInfluences[1]=strength*Math.cos(time*3.5);
  }};
}
