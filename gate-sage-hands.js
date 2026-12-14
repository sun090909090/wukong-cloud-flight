import {gild} from './gate-sage-gold.js';
import * as T from 'three';
import {solve} from './combat/limb-ik.js';

// The open hand shares the body attributes and has no finger bones.
// Build a separate curl target on just its triangles, in bind space.
function fingerCurl(hand){
  const geo=hand.geometry.toNonIndexed();
  const pos=geo.attributes.position.clone(),normal=geo.attributes.normal.clone();
  for(let i=0;i<pos.count;i++){
    const depth=.789-pos.getY(i);
    if(depth<=0)continue;
    const curve=26,angle=depth*curve;
    const c=Math.cos(angle),s=Math.sin(angle);
    pos.setY(i,.789-s/curve);
    pos.setZ(i,pos.getZ(i)+(1-c)/curve);
    const y=normal.getY(i),z=normal.getZ(i);
    normal.setY(i,c*y+s*z);
    normal.setZ(i,-s*y+c*z);
  }
  geo.morphAttributes.position=[pos];
  geo.morphAttributes.normal=[normal];
  hand.geometry=geo;
  hand.updateMorphTargets();
  return hand.morphTargetInfluences;
}

// Preserve the contact on the shaft. Solve the arm behind that point, then
// bend only the heel of the palm into the actual skinned bracer opening.
export function sageHands(rig,gold){
  const fingers=fingerCurl(rig.leftHand);
  const vec=()=>new T.Vector3(),quat=()=>new T.Quaternion();
  const body=rig.model.getObjectByProperty('isSkinnedMesh',true);
  const shell=body.geometry.attributes.position;
  const pt=vec(),hub=vec(),grip=vec(),elbow=vec(),line=vec(),axis=vec(),x=vec(),z=vec();
  const rotation=quat(),inverse=quat(),basis=new T.Matrix4();
  const center=rig.model.getObjectByName('GripMidpoint');
  const spacing=rig.model.getObjectByName('GripSpacing').position;
  const reach=vec(),freeUpper=quat(),freeLower=quat();
  const bronze=new T.MeshStandardMaterial({color:0xc68839,metalness:.72,roughness:.31,envMap:body.material.envMap});
  gild(bronze,gold);
  // Rolled gold edges overlap both the wrist lining and the sleeve.
  function wristGuard(){
    const profile=[[.001,0],[.026,.055],[.039,.14],[.042,.18],[.042,.22],[.039,.24],
      [.039,.34],[.041,.36],[.041,.39],[.039,.41],[.040,.55],[.042,.58],
      [.042,.61],[.041,.63],[.043,.73],[.048,.75],[.049,.79],[.050,.87],[.046,.98],[.001,1.06]];
    const geometry=new T.LatheGeometry(profile.map(row=>new T.Vector2(...row)),40);
    const colors=[];
    for(let i=0;i<geometry.attributes.position.count;i++){
      const v=geometry.attributes.position.getY(i);
      const k=(v>.22&&v<.36)||(v>.39&&v<.58)||(v>.61&&v<.75);
      colors.push(...(k?[.21,.05,.026]:[1,1,1]));
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    bronze.vertexColors=true;
    const guard=new T.Mesh(geometry,bronze);
    guard.name='金丝护腕';guard.castShadow=true;
    return guard;
  }
  const states=rig.arms.map(arm=>{
    const socket=arm.socket,original=socket.children[0],hand=original.clone(true);
    const seam=[];
    // Same bracer loop as cuffs() in the rig, evaluated after skinning.
    for(let k=0;k<shell.count;k++){
      if(shell.getX(k)*arm.side>.4&&Math.abs(shell.getY(k)-.86)<.005)seam.push(k);
    }
    let palm;
    hand.traverse(m=>{
      if(!m.isMesh)return;
      m.visible=m.geometry.attributes.position.count>1000;
      if(m.visible)palm=m;
    });
    palm.material=palm.material.clone();
    gild(palm.material,gold);
    palm.geometry=palm.geometry.clone();
    palm.userData.animatedGrip=true;
    const geo=palm.geometry,rest=geo.attributes.position.clone();
    geo.attributes.position.setUsage(T.DynamicDrawUsage);
    const wrist=[];
    // Parameterize the open end using the adjacent (ordered) wrist loop.
    const links=new Map();
    for(let j=0;j<geo.index.count;j+=3){
      const tri=[0,1,2].map(k=>geo.index.getX(j+k));
      for(const k of tri)if(rest.getY(k)>.09){
        if(!links.has(k))links.set(k,[]);
        for(const l of tri)if(rest.getY(l)<.09)links.get(k).push(l);
      }
    }
    for(let k=0;k<rest.count;k++){
      const a=rest.getX(k),b=rest.getY(k);
      if(b<=.018||a>=-.019)continue;
      const end=links.get(k);
      let angle=0;
      if(end){
        let xx=0,zz=0;
        for(const i of end){xx+=rest.getX(i)+.070;zz+=rest.getZ(i)+.006}
        angle=Math.atan2(zz,xx);
      }
      wrist.push([k,end?1:T.MathUtils.smoothstep(b,.018,.086)*T.MathUtils.smoothstep(-a,.019,.045),angle]);
    }
    const guard=wristGuard();palm.add(guard);
    hand.visible=false;socket.add(hand);
    // Extend the analytical chain to the centre of the closed palm.
    const toGrip={...arm,b:arm.b+.068};
    return {arm,toGrip,socket,hand,original,palm,rest,seam,wrist,guard,
      home:socket.position.clone(),bind:socket.quaternion.clone(),prior:vec(),priorAxis:vec()};
  });
  function restore(){
    fingers[0]=0;
    for(const s of states){
      s.socket.position.copy(s.home);s.socket.quaternion.copy(s.bind);
      s.original.visible=true;s.hand.visible=false;
    }
  }
  function reachGrip(s,scale,weight){
    const {arm}=s;
    if(weight<=0)return;
    if(weight<1){
      freeUpper.copy(arm.top.quaternion);freeLower.copy(arm.mid.quaternion);
    }
    solve(s.toGrip,grip,arm.pole,scale);
    if(weight<1){
      arm.top.quaternion.slerp(freeUpper,1-weight);
      arm.mid.quaternion.slerp(freeLower,1-weight);
    }
  }
  function fit(dt,blend,extend,flex){
    fingers[0]=blend*flex;
    // A scale change invalidates the skinned mesh's inverse bind matrix.
    // Refresh it even during simulation ticks that are not rendered.
    rig.model.updateMatrixWorld(true);
    const scale=rig.model.getWorldScale(pt).x;
    for(const s of states){
      const {arm,socket,original,hand,palm,seam,rest,wrist}=s;
      if(!socket.visible){
        s.prior.setScalar(0);
        // Follow the same elbow arc before the fingers close and as they
        // release. Switching the hand mesh must not move the elbow.
        if(arm.side>0&&spacing.z>0){
          rig.staffGrip.getWorldQuaternion(rotation);
          reach.set(0,spacing.x*scale,0).applyQuaternion(rotation);
          rig.staffGrip.getWorldPosition(grip).add(reach);
          reachGrip(s,scale,T.MathUtils.smoothstep(spacing.z,.25,.94));
        }
        continue;
      }
      original.visible=false;hand.visible=true;
      socket.getWorldPosition(grip);socket.getWorldQuaternion(rotation);
      axis.set(0,1,0).applyQuaternion(rotation);
      // On the release the authored point is the palm centre. Clamp it to
      // the extended chain instead of shortening the reach by a full wrist.
      if(arm.side<0&&extend>0){
        arm.top.getWorldPosition(pt);
        center.getWorldPosition(reach).sub(pt).clampLength(0,(arm.a+s.toGrip.b-.004)*scale);
        grip.lerp(reach.add(pt),extend);
      }
      // Do not twist the forearm mesh to drive the prop. Carry the rigid
      // socket in world space while moving the wrist towards the elbow.
      reachGrip(s,scale,blend);
      arm.end.quaternion.slerp(arm.sageRest,blend);
      arm.end.getWorldQuaternion(inverse).invert();
      socket.quaternion.copy(inverse).multiply(rotation);
      socket.position.copy(arm.end.worldToLocal(pt.copy(grip)));
      arm.end.updateWorldMatrix(true,true);
      hub.setScalar(0);
      for(const k of seam)hub.add(body.getVertexPosition(k,pt));
      body.localToWorld(hub.divideScalar(seam.length));
      arm.mid.getWorldPosition(elbow);
      line.subVectors(elbow,hub).normalize();
      hub.addScaledVector(line,.029*scale);
      x.subVectors(grip,hub);x.addScaledVector(axis,-axis.dot(x)).normalize();
      if(s.prior.lengthSq()){
        s.prior.applyQuaternion(inverse.setFromUnitVectors(s.priorAxis,axis));
        const angle=Math.atan2(z.crossVectors(s.prior,x).dot(axis),s.prior.dot(x));
        const limit=dt>0?dt*12:Math.PI;
        x.copy(s.prior).applyAxisAngle(axis,T.MathUtils.clamp(angle,-limit,limit));
      }
      s.prior.copy(x);s.priorAxis.copy(axis);
      // The sculpt's +Y runs from little finger to thumb. On the right
      // hand the thumb closes toward the upper end of the resting staff.
      // Reverse only the palm frame, keeping the prop and roll history intact.
      if(arm.side<0){
        x.applyAxisAngle(axis,-.16);
        axis.negate();
      }
      hand.quaternion.setFromRotationMatrix(basis.makeBasis(x,axis,z.crossVectors(x,axis)));
      hand.quaternion.premultiply(rotation.invert());
      palm.worldToLocal(hub);
      const guard=s.guard;
      if(arm.side<0)guard.position.set(-.055,.024,-.006);
      else guard.position.set(-.049,.011,-.004);
      line.subVectors(hub,guard.position);
      guard.scale.y=line.length();
      guard.quaternion.setFromUnitVectors(pt.set(0,1,0),line.normalize());
      const g=palm.geometry,v=g.attributes.position;
      // Fade from the untouched knuckles to a circular seam inside the
      // sleeve. No separate capped tubes, and no deformed fingertips.
      for(const [k,w,a] of wrist){
        pt.fromBufferAttribute(rest,k);
        if(w===1){
          pt.set(hub.x*.78-.011,hub.y*.78+.018*Math.cos(a),hub.z*.78+.018*Math.sin(a));
        }else{
          const dx=pt.x+.070;
          pt.x+=w*(hub.x*.42+.042);
          pt.y+=w*(hub.y*.42-.070+dx*.88);
          pt.z+=w*(hub.z*.42+.004);
        }
        v.setXYZ(k,pt.x,pt.y,pt.z);
      }
      v.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
    }
  }
  function reset(){restore();for(const s of states)s.prior.setScalar(0)}
  return {fit,restore,reset};
}
