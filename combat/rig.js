import {sweepingStrike as strike} from '../sweeping-strike.js';
import * as T from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { OBJLoader } from '../vendor/addons/loaders/OBJLoader.js';
import { finishCostume, makeReflectionMap, smoothStaffNormals } from '../lookdev.js?v=character-surfaces';
import { moves } from './moves.js';
import { addCapturedSweep } from './reference.js';
import {retargetLibraryCombo} from './quaternius-combo.js';
import {bendCape} from '../cape-bend.js?v=character-surfaces';
import {capeClearance} from './cape-clearance.js?v=continuous';
import {aim,chain,orient,solve} from './limb-ik.js';

const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const rad = T.MathUtils.degToRad;
const up = vec(0,1,0);
const parentRotation = new T.Quaternion();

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
  const plumeLag={value:0},charge={value:0};
  let plumeVelocity=0;
  finishCostume(mesh,wind,reflection,plumeLag);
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
  const previewHem={value:0},capeFold={value:new T.Vector2()};
  let hemDrift=0,hemRise=0;
  const relaxedCape=options.sweepReference||options.libraryCombo||options.staffStudy||options.daytimeCape;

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
  const halfGap=.115, front=1.38;
  // The landed rider uses a 2.21-unit shaft with a thinner cross section.
  const rear=options.rearCarry?.832:.50, length=front+rear;
  const staffBounds=new T.Box3().setFromObject(staff,true);
  const staffScale=length/(staffBounds.max.x-staffBounds.min.x);
  const staffWidth=options.rearCarry?staffScale*.60:staffScale;
  const shaftRadius=.01501*staffWidth; // measured on the central OBJ ring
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
    Object.assign(arm,{socket,poleCue,sageRest:bind.get(arm.end).clone(),invSocket:socket.quaternion.clone().invert(),wristQ:new T.Quaternion(),offset:vec(),shoulder:vec(),shaftY:vec(),pole:vec(),wrist:vec()});
  }

  texture.colorSpace=T.SRGBColorSpace;
  const metal=new T.MeshStandardMaterial({map:texture,metalness:.79,roughness:.36,envMap:reflection});
  metal.onBeforeCompile=shader=>{
    shader.uniforms.strikeCharge=charge;
    shader.vertexShader='varying float staffLength;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      staffLength=(position.x-(${staffBounds.min.x.toFixed(6)}))/${(staffBounds.max.x-staffBounds.min.x).toFixed(6)};`);
    shader.fragmentShader='varying float staffLength;uniform float strikeCharge;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(.39,.16,.025)*strikeCharge*exp(-9.*abs(staffLength-(.30+.70*strikeCharge)));`);
  };
  staff.traverse(o=>{if(o.isMesh){smoothStaffNormals(o.geometry);o.material=metal;}});
  // OBJ long axis is X. Right grip local +Y points to the short end of the rod.
  const weapon=new T.Group(),grip=new T.Object3D();
  grip.name='GripSpacing';grip.position.set(.23,0,1);model.add(grip);
  arms[0].socket.add(weapon);
  staff.rotation.z=-Math.PI/2;
  staff.scale.set(staffScale,staffWidth,staffWidth);
  staff.position.y=-((front-rear)/2-halfGap);
  weapon.add(staff);
  const tip=new T.Object3D(), heel=new T.Object3D();
  tip.position.y=-(front-halfGap);heel.position.y=rear+halfGap;
  weapon.add(tip,heel);
  const clearance=relaxedCape?capeClearance(cape,tip,heel):null;
  if(relaxedCape)bendCape(cape,{value:1},wind,previewHem,clearance,options.daytimeCape?capeLift:null,null,options.moves?.Roll?capeFold:null);

  const center=vec(),axis=vec(),forward=vec(),basisX=vec(),basisZ=vec(),delta=vec(),freeWrist=vec();
  const frame=new T.Matrix4(),modelQ=new T.Quaternion(),walkingWrist=vec();
  const swingCue=new T.Object3D();swingCue.name='FreeWristSwing';model.add(swingCue);
  const gripOrder=[arms[1],arms[0]];
  const keepWristRoll=options.moves?.Walk?.authored||options.rearCarry;
  const wristGuide=vec(),rollSide=vec();
  const line=vec(),bend=vec(),prior=vec(),turnAxis=vec();
  for(const arm of arms){
    arm.bend=vec();
    arm.lastHand=new T.Quaternion();
  }
  // Near the shoulder-wrist line the pole projection loses its sign. Carry
  // the previous elbow plane in model space and turn about the reach axis
  // so that the palm stays on its target throughout the correction.
  function stabilizePole(arm,dt){
    line.subVectors(arm.wrist,arm.shoulder).normalize();
    bend.copy(arm.pole).addScaledVector(line,-arm.pole.dot(line));
    prior.copy(arm.bend).applyQuaternion(modelQ);
    prior.addScaledVector(line,-prior.dot(line));
    if(dt>0&&prior.lengthSq()>.0001){
      prior.normalize();
      const angle=Math.atan2(turnAxis.crossVectors(prior,bend).dot(line),prior.dot(bend));
      const limit=dt*15*T.MathUtils.smoothstep(bend.length(),.015,.26);
      arm.pole.copy(prior).applyAxisAngle(line,T.MathUtils.clamp(angle,-limit,limit));
    }else if(bend.lengthSq()>.0001)arm.pole.copy(bend).normalize();
    arm.bend.copy(arm.pole).applyQuaternion(parentRotation.copy(modelQ).invert());
  }
  // Flatten the open hand from its original mesh orientation. Pin in
  // model space so the wrist stays put as the shoulders lift off the floor.
  const palmBind=mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(arms[1].end)];
  const palmDown=new T.Quaternion().setFromEuler(new T.Euler(1.42,-2.36,0,'YXZ'))
    .multiply(new T.Quaternion().setFromRotationMatrix(palmBind).invert());
  const bracePoint=vec(),braceRotation=new T.Quaternion();
  function lockGrips(freeArmMotion=0,dt=0,closedHand=false,relaxArm=0,rightRoll=0,brace=0) {
    if(freeArmMotion>0)arms[1].end.getWorldPosition(walkingWrist);
    // Negative spacing reverses the grip order, with the right palm at
    // the rear and the left palm toward the long end of the staff.
    const halfSpan=grip.position.x*.5;
    const scale=model.getWorldScale(delta).x;
    const closeAt=options.daytimeCape?.97:1;
    const leftWeight=T.MathUtils.clamp(grip.position.z/closeAt,0,1);
    // The free-hand mesh has no finger joints. Reuse the closed hand sculpt
    // for running and jumping, independently of its contact weight on the staff.
    leftHand.visible=grip.position.z<.97&&!closedHand;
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
      if(keepWristRoll){
        // The shaft frame stays defined even when the shoulder lies on the
        // shaft axis. Constrain roll in that frame to prevent a wrist flip.
        wristGuide.set(0,1,0).applyQuaternion(shaft.quaternion).applyQuaternion(modelQ);
        rollSide.crossVectors(arm.shaftY,wristGuide);
        const roll=T.MathUtils.clamp(basisX.dot(rollSide),-.26,.26);
        basisX.copy(wristGuide).multiplyScalar(.21).addScaledVector(rollSide,roll);
      }else if(basisX.lengthSq()<1e-7) basisX.copy(forward).cross(arm.shaftY);
      basisX.normalize();
      // Turn the leading palm partly underneath the rod and leave the rear
      // wrist in pronation. Keep the cuff attached as the forearm rotates.
      if(halfSpan<0 && arm.side>0)basisX.applyAxisAngle(arm.shaftY,.59);
      if(arm.side<0&&rightRoll)basisX.applyAxisAngle(arm.shaftY,rightRoll);
      basisZ.crossVectors(basisX,arm.shaftY);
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
        freeWrist.set(options.libraryCombo && !options.afternoonCombo ? .185 : .057,-(arm.a+arm.b-.028),.025).add(swingCue.position).multiplyScalar(scale).applyQuaternion(modelQ).add(arm.shoulder);
        if(freeArmMotion>0)freeWrist.lerp(walkingWrist,T.MathUtils.clamp(freeArmMotion,0,1));
        if(brace)freeWrist.lerp(model.localToWorld(bracePoint.set(.324,.082,.253)),brace);
        arm.wrist.lerp(freeWrist,1-weight);
      }
      if(options.daytimeCape)stabilizePole(arm,dt);
      solve(arm,arm.wrist,arm.pole,scale);
      // Turn the open palm toward the thigh around the forearm's long axis.
      if(arm.side>0&&relaxArm>0)arm.mid.rotateY(1.32*relaxArm*(1-weight));
      arm.end.quaternion.copy(bind.get(arm.end));
      if(weight) {
        arm.end.parent.getWorldQuaternion(parentRotation);
        parentRotation.invert().multiply(arm.wristQ);
        arm.end.quaternion.slerp(parentRotation,weight);
      }
      if(options.daytimeCape&&arm.side>0){
        // A changing target can cross 180° from bind in mid-blend. Advance
        // from the last local hand orientation to avoid changing arc halfway.
        if(dt>0&&weight>0&&weight<1){
          const closing=weight>=arm.lastWeight;
          const remaining=closing?1-arm.lastWeight:arm.lastWeight;
          const turn=Math.min(1,Math.abs(weight-arm.lastWeight)/Math.max(.001,remaining));
          arm.lastHand.slerp(closing?parentRotation:bind.get(arm.end),turn);
          arm.end.quaternion.copy(arm.lastHand);
        }else arm.lastHand.copy(arm.end.quaternion);
        arm.lastWeight=weight;
      }
      if(arm.side>0&&brace){
        arm.end.parent.getWorldQuaternion(braceRotation).invert().multiply(modelQ).multiply(palmDown);
        arm.end.quaternion.slerp(braceRotation,brace);
      }
    }
    // A sudden slide at the cloak collar changes both tip velocities and
    // makes the grip look loose. This sequence keeps the rod fixed to the hands.
    if(!keepWristRoll)clearance?.advanceRear(weapon);
  }

  const shaftEuler=new T.Euler(0,0,0,'YXZ');
  function pose(row,key,time) {
    const [heading,pitch,x,y,z,twist,drop,lean,neckTurn=0,stance,ground]=row;
    for(const [b,q] of bind)b.quaternion.copy(q);
    hips.position.copy(hipRest); hips.position.y-=drop;
    if(stance){hips.position.x+=stance[0];hips.position.z+=stance[1];}
    let hipTwist=twist,shoulderTwist=twist;
    const falling=(key==='StarFall'&&!ground)||key==='GreatSage';
    const moveEnd=falling?options.moves[key].duration:0;
    const weight=falling?T.MathUtils.smoothstep(time,0,.13)*(1-T.MathUtils.smoothstep(time,moveEnd-.31,moveEnd)):0;
    if(falling||key==='SweepingStrike'){
      // Bake the kinetic chain into quaternion tracks. The pelvis leads,
      // the shoulder girdle trails, and the gaze counters the windup.
      const keys=options.moves[key].keys;
      const sample=at=>{
        const i=keys.findIndex(([t])=>t>=at);
        if(i<0)return keys.at(-1)[1][5];
        if(i===0)return keys[0][1][5];
        const [a,p]=keys[i-1],[b,q]=keys[i];
        return T.MathUtils.lerp(p[5],q[5],(at-a)/(b-a));
      };
      hipTwist=sample(time+.028);shoulderTwist=sample(time-.037);
      for(const name of ['LeftShoulder','RightShoulder'])bones[name].rotateY(rad((shoulderTwist-twist)*.18));
      if(falling){
        bones.Neck.rotateX(rad(-lean*.49*weight));
        bones.Head.rotateX(rad(-lean*.23*weight));
        bones.Spine1.rotateZ(rad(-twist*.115*weight));
      }else bones.Head.rotateY(rad(-twist*.12));
    }
    hips.rotateY(rad(hipTwist*.32));
    bones.Spine.rotateY(rad(twist*.30));bones.Spine.rotateX(rad(lean*.5));
    bones.Spine1.rotateY(rad(twist*.25));bones.Spine2.rotateY(rad(shoulderTwist*.13));
    bones.Spine2.rotateX(rad(lean*.5));bones.Neck.rotateY(rad(-twist*.40+neckTurn));
    // Pitch the pelvis before leg IK. A prone body turns the knee plane
    // toward the floor and the feet roll independently over their toes.
    if(ground){
      hips.rotateX(rad(ground.pitch));
      bones.Neck.rotateX(rad(ground.gaze*.65));
      bones.Head.rotateX(rad(ground.gaze*.35));
    }
    options.moves?.[key]?.adjustPose?.(bones,time);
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
      const kneeOut=stance?.[8]??(.13+weight*(leg.side<0?.49:.21));
      const pole=vec(ground&&leg.side>0?ground.leftOut:kneeOut*leg.side,0,1);
      if(key==='StarFall'&&leg.side>0)pole.y=stance?.[10]??0;
      if(ground)pole.applyAxisAngle(vec(1),rad(leg.side<0?ground.pitch:ground.leftPitch));
      solve(leg,foot,pole);
      const toe=ground ? (leg.side<0?ground.right:ground.left) : stance?.[9];
      if(toe!==undefined){
        const sole=new T.Quaternion().setFromAxisAngle(vec(1),rad(toe));
        const roll=options.moves?.[key]?.footRoll?.(leg.side,time)??0;
        if(roll)sole.premultiply(new T.Quaternion().setFromAxisAngle(vec(0,0,1),roll));
        orient(leg.end,sole.multiply(leg.sole));
      }else if(falling&&time>=.16&&time<.63){
        const pitch=(leg.side<0?48:21)*T.MathUtils.smoothstep(foot.y-leg.ankle.y,0,.27);
        orient(leg.end,new T.Quaternion().setFromAxisAngle(vec(1),rad(pitch)).multiply(leg.sole));
      }else orient(leg.end,leg.sole);
    }
    if(key==='Idle'&&options.standingPose){
      for(const bone of bind.keys()){
        const rotation=options.standingPose.get(bone.name);
        if(rotation)bone.quaternion.copy(rotation);
      }
    }
    cue.position.set(x,y-drop*.3,z);
    shaft.quaternion.setFromEuler(shaftEuler.set(-rad(pitch),rad(heading),0));
  }
  const clips={},rootMotion={};
  for(const [name,move] of Object.entries(options.moves??moves)) {
    if(name==='StaffRush'&&options.staffRush)continue;
    const times=[],positions=[],cues=[],directions=[];
    const rotations=new Map([...bind.keys()].map(b=>[b,[]]));
    for(const [time,row] of move.keys) {
      pose(row,name,time);
      times.push(time);positions.push(...hips.position.toArray());cues.push(...cue.position.toArray());directions.push(...shaft.quaternion.toArray());
      for(const [b,values] of rotations) values.push(...b.quaternion.toArray());
    }
    let tracks=Array.from(rotations,([b,values])=>new T.QuaternionKeyframeTrack(b.name+'.quaternion',times,values));
    tracks.push(new T.VectorKeyframeTrack(hips.name+'.position',times,positions));
    const importedGait=options.locomotion?.[name];
    if((name==='Walk'&&!move.authored)||importedGait) {
      const walk=importedGait??asset.animations.find(c=>c.name==='Walking');
      tracks=walk.tracks.filter(t=>t.name.endsWith('.quaternion')||t.name===hips.name+'.position').map(t=>{
        const copy=t.clone();
        if(t.name===hips.name+'.position'){
          const firstX=copy.values[0],firstZ=copy.values[2];
          for(let i=0;i<copy.values.length;i+=3){
            copy.values[i]=importedGait?hipRest.x+copy.values[i]-firstX:hipRest.x;
            copy.values[i+2]=importedGait?hipRest.z+copy.values[i+2]-firstZ:hipRest.z;
          }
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
    if(options.moves?.Walk?.freeSwing||options.moves?.Guard?.freeSwing){
      const swing=move.freeSwing??[[0,0,0,0],[move.duration,0,0,0]];
      tracks.push(new T.VectorKeyframeTrack(swingCue.name+'.position',swing.map(row=>row[0]),swing.flatMap(row=>row.slice(1))));
    }
    for(const arm of arms){
      const path=arm.side<0?move.rightElbow:move.leftElbow;
      if(arm.side>0&&!path)continue;
      const pole=arm.poleCue,rest=pole.position.toArray();
      const keys=[[0,...rest],...(path??[]),[move.duration,...rest]];
      tracks.push(new T.VectorKeyframeTrack(pole.name+'.position',
        keys.map(([time])=>time),
        keys.flatMap(([,x,y,z])=>vec(x,y,z).normalize().toArray())));
    }
    const capeKeys=move.cape ?? [[0,0,0],[move.duration,0,0]];
    tracks.push(new T.VectorKeyframeTrack(cloth.name+'.position',
      capeKeys.map(([time])=>time),capeKeys.flatMap(([,swing,lift])=>[swing,lift,0])));
    clips[name]=new T.AnimationClip(name,move.duration,tracks);
  }
  if(options.sweepReference){
    const reference=await loader.loadAsync(options.sweepReference);
    addCapturedSweep(clips.Attack1,reference,bones);
  }
  for(const [b,q] of bind)b.quaternion.copy(q);
  hips.position.copy(hipRest);
  function placeLeg(leg,target,pole,sole){
    solve(leg,target,pole,model.scale.x);
    orient(leg.end,sole);
  }
  const floorTip=vec(),floorHeel=vec(),flatAxis=vec();
  const floorFront=vec(0,0,1);
  // Used at bake time with the model at its source scale, before attaching it to the scene.
  function fitStaffFloor(){
    const safeHeight=options.libraryCombo ? .105 : .065;
    for(let pass=0;pass<6;pass++){
      lockGrips();
      model.worldToLocal(tip.getWorldPosition(floorTip));
      model.worldToLocal(heel.getWorldPosition(floorHeel));
      const low=Math.min(floorTip.y,floorHeel.y);
      if(low>=safeHeight-.001)return;
      const shortEnd=floorHeel.y<floorTip.y;
      const pitchSign=shortEnd?-1:1;
      const reach=shortEnd?rear+grip.position.y:front-grip.position.y;
      flatAxis.copy(floorFront).applyQuaternion(shaft.quaternion);
      const pitch=T.MathUtils.clamp(flatAxis.y+pitchSign*(safeHeight-low)/reach,-.98,.98);
      if(pitch*flatAxis.y<0){
        cue.position.y+=safeHeight-low;
        continue;
      }
      flatAxis.y=0;
      if(flatAxis.lengthSq()<1e-6)flatAxis.copy(floorFront);
      flatAxis.normalize().multiplyScalar(Math.sqrt(1-pitch*pitch));
      flatAxis.y=pitch;
      shaft.quaternion.setFromUnitVectors(floorFront,flatAxis);
    }
  }
  if(options.libraryCombo){
    const donor=await loader.loadAsync(options.libraryCombo);
    const retarget=options.afternoonCombo??retargetLibraryCombo;
    clips.Attack1=retarget(donor,bones,{model,cue,shaft,grip,arms,legs,placeLeg,idle:clips.Idle,fitStaffFloor,readyTime:options.comboReadyTime,rearCarry:options.rearCarry});
  }
  if(options.staffMocap){
    const data=await fetch(options.staffMocap.url).then(response=>{
      if(!response.ok)throw new Error('棍术动作文件载入失败');
      return response.json();
    });
    clips.Attack1=options.staffMocap.bake(data,{bones,model,cue,shaft,grip,idle:clips.Idle});
  }
  if(options.importedHeavy){
    const result=await fetch(options.importedHeavy.url);
    if(!result.ok)throw new Error('重击动画载入失败');
    clips.HeavyAttack=options.importedHeavy.bake(await result.json(),bones,clips.HeavyAttack,clips.Idle);
    for(const [bone,rotation] of bind)bone.quaternion.copy(rotation);
    hips.position.copy(hipRest);
  }
  if(options.staffRush){
    const result=await fetch(options.staffRush.url);
    if(!result.ok)throw new Error('武打1动画载入失败');
    const {clip,travel}=options.staffRush.bake(await result.json(),{
      bones,model,arms,cue,shaft,grip,swingCue,idle:clips.Idle,fitStaffFloor
    });
    clips.StaffRush=clip;rootMotion.StaffRush=travel;
  }
  // Slide the lower end along its own axis, keeping the palm fixed to
  // the grip. lockGrips restores the authored offset before every solve.
  function plantHeel(lift,weight){
    const bottom=model.worldToLocal(heel.getWorldPosition(delta)).y;
    const vertical=model.worldToLocal(tip.getWorldPosition(delta)).y-bottom;
    if(vertical>.5)weapon.position.y+=weight*(bottom+lift/model.scale.x-.018)*length/vertical;
  }
  return {model,mixer,clips,rootMotion,tip,heel,plantHeel,staffGrip:arms[0].socket,leftHand,arms,legs,cape,placeLeg,shaftRadius,lockGrips,updateStrike(dt,t,energy=0){
    const drive=t<0?0:T.MathUtils.smoothstep(t,strike.windup,strike.drive)*(1-T.MathUtils.smoothstep(t,strike.release-.06,strike.release));
    const load=t<0?0:T.MathUtils.smoothstep(t,0,strike.windup);
    charge.value=load*(1-T.MathUtils.smoothstep(t,strike.release,strike.duration))*strike.strength+energy;
    const target=.24*load*(1-T.MathUtils.smoothstep(t,strike.windup,strike.drive))-drive+cloth.position.z;
    plumeVelocity+=((target-plumeLag.value)*165-plumeVelocity*11)*dt;
    plumeLag.value+=plumeVelocity*dt;
  },animateCloth(time,active,dt,fold=0,prone=0){
    capeFold.value.set(fold,prone);
    const strength=relaxedCape?.09:active?.85:.35;
    if(relaxedCape)previewHem.value=cloth.position.x*.085;
    capeSwing.value=cloth.position.x;
    capeLift.value=cloth.position.y;
    if(options.daytimeCape&&dt){
      if(time<=dt){hemDrift=0;hemRise=0}
      hemDrift=T.MathUtils.damp(hemDrift,cloth.position.x*.26,9,dt);
      hemRise=T.MathUtils.damp(hemRise,cloth.position.y*.62,8,dt);
      previewHem.value=hemDrift;
      capeLift.value=hemRise;
    }
    wind.value=time;
    clearance?.update(time,previewHem.value,options.daytimeCape?capeLift.value:0,fold,prone);
    cape.morphTargetInfluences[0]=strength*Math.sin(time*3.5);
    cape.morphTargetInfluences[1]=strength*Math.cos(time*3.5);
  }};
}
