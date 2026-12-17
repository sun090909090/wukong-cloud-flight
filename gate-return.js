import * as T from 'three';
import {capsuleContact} from './combat/contact.js';

const vec=()=>new T.Vector3(), up=new T.Vector3(0,1,0);
const ease=T.MathUtils.smoothstep;
export const flyingStaff={cost:35,cooldown:18,range:10,release:.224,catch:1.38};

// The catch is the timing anchor. The follow-up starts before the prop
// reaches the hands. Skip only the recovery tails, never a hit window.
const chaseAt=.32,returnSpan=.41,catchLead=.125,sweepAfter=.26,leapAfter=1.46;
// The two tapering ribbons follow opposite ends of the SAME rotating shaft.
// Sample on the combat clock, independent of render frame rate.
function clip(mat,layer){
  mat.onBeforeCompile=shader=>{
    shader.uniforms.opaqueDepth=layer.depth;
    shader.fragmentShader=layer.occlusion+shader.fragmentShader.replace('void main() {','void main() { clipParticle();');
  };
}
function ribbon(root,layer){
  const count=14,points=Array.from({length:count},vec),widths=Array.from({length:count},vec);
  const geo=new T.BufferGeometry(),indices=[];
  const positions=new T.BufferAttribute(new Float32Array(count*9),3);
  const colors=new T.BufferAttribute(new Float32Array(count*12),4);
  for(let i=0;i<count;i++){
    const j=i*3,a=(1-i/count)**1.4;
    colors.setXYZW(j,1,.035,.002,0);
    colors.setXYZW(j+1,1,.14+.77*a,.015+.41*a,Math.min(1,1.85*a));
    colors.setXYZW(j+2,1,.043,.002,.65*a);
    if(i)indices.push(j-3,j-2,j,j,j-2,j+1,j-2,j-1,j+1,j+1,j-1,j+2);
  }
  geo.setAttribute('position',positions);geo.setAttribute('color',colors);geo.setIndex(indices);
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  clip(mat,layer);const mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;mesh.renderOrder=18;root.add(mesh);
  let n=0;
  return (end,centre,strength)=>{
    if(!strength){n=0;mesh.visible=false;return}
    mesh.visible=true;mat.opacity=strength;
    points.unshift(points.pop().copy(end));widths.unshift(widths.pop().subVectors(centre,end));
    n=Math.min(n+1,count);
    for(let i=0;i<n;i++){
      const p=points[i],w=widths[i],f=1-i/count;
      for(let j=0;j<3;j++){
        const k=[.56,.094,-.04][j]*f;
        positions.setXYZ(i*3+j,p.x+k*w.x,p.y+k*w.y,p.z+k*w.z);
      }
    }
    positions.needsUpdate=true;geo.setDrawRange(0,(n-1)*12);
  };
}

// Propagate the landing through the cloud bank. Each plume peaks after
// the preceding one. The wave's damage front uses the same velocity.
const waveSpeed=19, waveLength=8;
function makeWake(root,layer){
  const n=364,geo=new T.SphereGeometry(1,7,7);
  const uv=geo.attributes.uv,colors=new T.BufferAttribute(new Float32Array(uv.count*4),4);
  for(let j=0;j<uv.count;j++){
    const y=uv.getY(j);
    const a=Math.sin(y*Math.PI);
    colors.setXYZW(j,1,.44+.56*a,.05+.82*a,a**2.7);
  }
  geo.setAttribute('color',colors);
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  clip(mat,layer);const mesh=new T.InstancedMesh(geo,mat,n);
  mesh.frustumCulled=false;mesh.renderOrder=17;mesh.visible=false;root.add(mesh);
  const o=new T.Object3D(),color=new T.Color();
  const noise=i=>Math.abs(Math.sin(i*139.31)*793.73)%1;
  return (t,origin,dir)=>{
    mesh.visible=t>=0&&t<1.11;
    if(!mesh.visible)return;
    let count=0;
    for(let j=0;j<n;j++){
      const x=waveLength*j/n,a=t-x/waveSpeed;
      if(a<0||a>.67)continue;
      const u=noise(j+7),q=noise(j+14)-.5,ember=j%4!==0;
      const side=q*(.35+a*5),speed=3+u*8;
      const y=ember?a*(speed-14*a):.34+u*.24+a*.81;
      if(y<-.08)continue;
      o.position.copy(origin).addScaledVector(dir,x);
      o.position.x+=side*dir.z;o.position.z-=side*dir.x;o.position.y+=y;
      const fade=1-ease(a,0,ember?.6:.42);
      const size=(ember?.033:.128)*(.48+u)*fade;
      o.scale.set(size,ember?size*(2+u*5):size*(2.8+5.6*noise(j+41)),size);
      o.rotation.set(q*.81,0,(noise(j+69)-.5)*.79);o.updateMatrix();
      mesh.setMatrixAt(count,o.matrix);
      mesh.setColorAt(count++,color.setRGB(1,.16+.52*fade,.013+.29*fade));
    }
    mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    if(count)mesh.instanceColor.needsUpdate=true;
  };
}

// Linger on the previous path rather than rotating the sparks with the prop.
function makeSparks(root,layer){
  const count=104,mat=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  clip(mat,layer);
  const mesh=new T.InstancedMesh(new T.OctahedronGeometry(1),mat,count);
  mesh.frustumCulled=false;mesh.renderOrder=19;root.add(mesh);
  const samples=Array.from({length:count},(_,i)=>({
    p:vec(),t:-10,velocity:vec(Math.sin(i*11),Math.sin(i*17),Math.cos(i*13)).multiplyScalar(1.9),
    life:.21+.14*Math.cos(i*7)
  }));
  const o=new T.Object3D(),c=new T.Color();
  let next=0;
  return (now,a,b)=>{
    if(now<0){mesh.visible=false;for(const s of samples)s.t=-10;return}
    if(a)for(let i=0;i<4;i++){
      const s=samples[next++%count];
      s.t=now;s.p.copy(i%2?a:b).lerp(i%2?b:a,.06*(1+Math.sin(next*9)));
    }
    let n=0;
    for(const s of samples){
      const t=now-s.t;
      if(t>=s.life)continue;
      const f=1-t/s.life;
      o.position.copy(s.p).addScaledVector(s.velocity,t);o.position.y-=4.9*t*t;
      o.scale.set(.012*f,.049*f,.012*f);o.rotation.z=s.velocity.x;o.updateMatrix();
      mesh.setMatrixAt(n,o.matrix);mesh.setColorAt(n++,c.setRGB(1.6,.25+.75*f,.26*f));
    }
    mesh.count=n;mesh.visible=n>0;mesh.instanceMatrix.needsUpdate=true;
    if(n)mesh.instanceColor.needsUpdate=true;
  };
}

// The two gauntlets share one static grasp sculpt. Curl its inner finger
// pads into the palm, leaving the knuckles and the bracer seam in place.
// Swap only the palm geometry while empty-handed, never the weapon socket.
function makeRunnerFists(rig){
  const cache=new Map(),palms=[];
  for(const {socket} of rig.arms){
    socket.children[0].traverse(part=>{
      if(!part.isMesh)return;
      const rest=part.geometry;
      if(rest.attributes.position.count<1000)return;
      if(!cache.has(rest)){
        const closed=rest.clone(),v=closed.attributes.position;
        for(let i=0;i<v.count;i++){
          const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
          const r=Math.hypot(x,z);
          const curl=(1-ease(y,.054,.086))*(1-ease(r,.034,.067));
          const k=1-curl*.985;
          v.setXYZ(i,x*k,y,z*k);
        }
        closed.computeVertexNormals();
        cache.set(rest,closed);
      }
      palms.push({part,rest,closed:cache.get(rest)});
    });
  }
  return closed=>{
    for(const p of palms)p.part.geometry=closed?p.closed:p.rest;
  };
}

// Between release and catch the hand sockets have no contact constraints.
// Preserve the lengths and local bone axes of this rig. Drive the humerus
// from the opposite stride, the elbow from a delayed phase, and keep the
// fist in line with the sleeve instead of the hidden shaft.
function makePursuitArms(rig){
  const modelQ=new T.Quaternion(),parentQ=new T.Quaternion(),q=new T.Quaternion();
  const angles=new T.Euler();
  const fists=makeRunnerFists(rig);
  const sides=rig.arms.map(arm=>{
    const {top,mid,end,socket}=arm;
    const joints=[top,mid,end];
    const shoulder=mid.position.clone().normalize();
    const forearm=end.position.clone().normalize();
    const down=new T.Quaternion().setFromUnitVectors(shoulder,up);
    down.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI));
    const hinge=new T.Vector3(1,0,0).applyQuaternion(down.clone().invert());
    const wrist=new T.Quaternion().setFromUnitVectors(socket.position.clone().normalize(),forearm);
    return {arm,joints,shoulder,forearm,down,hinge,wrist,
      release:joints.map(()=>new T.Quaternion()),grip:joints.map(()=>new T.Quaternion())};
  });
  function pose(phase,t,beat,first){
    rig.model.getWorldQuaternion(modelQ);
    const free=ease(t,0,.164),ready=ease(beat,-.31,-.15);
    // The two passes use the same leading-hand pose. Anticipate the
    // catch with that pose, bypassing the behind-the-back carry keys.
    const anticipate=ease(beat,-.174,-.027),catchMix=ease(beat,-.038,0);
    const stride=phase*2*Math.PI-1.27;
    for(const {arm,joints,shoulder,forearm,down,hinge,wrist,release,grip} of sides){
      const {side,top,mid,end}=arm;
      for(let i=0;i<3;i++){
        grip[i].copy(joints[i].quaternion);
        if(first)release[i].copy(grip[i]);
      }
      const lead=-side*Math.cos(stride);
      const lag=-side*Math.cos(stride-.53);
      const pitch=T.MathUtils.lerp(-.55+.77*lead,side<0?-.38:-.60,ready);
      const bend=T.MathUtils.lerp(1.61+.31*lag,side<0?1.89:1.39,ready);
      const spread=side*(.28-.037*lead+.10*ready);
      // Both long bones point down local +Y. Rotate the entire flexion
      // plane with the upper arm. Only flexion is applied at the elbow.
      q.setFromEuler(angles.set(-pitch,-side*.24,spread,'YXZ'));

      top.parent.getWorldQuaternion(parentQ);
      top.quaternion.copy(parentQ.invert()).multiply(modelQ).multiply(q)
        .multiply(down);
      mid.quaternion.setFromUnitVectors(forearm,shoulder);
      mid.quaternion.premultiply(q.setFromAxisAngle(hinge,-bend));
      // Roll the forearm with the knuckles. Leave a small amount of
      // wrist follow-through at the reversal instead of a rigid hinge.
      mid.quaternion.multiply(q.setFromAxisAngle(forearm,side*(.89+.14*lag)));
      end.quaternion.copy(wrist).premultiply(q.setFromAxisAngle(hinge,-.065*lag));
      for(let i=0;i<3;i++){
        const bone=joints[i];
        if(free<1)bone.quaternion.slerp(release[i],1-free);
        if(anticipate)bone.quaternion.slerp(release[i],anticipate);
        if(catchMix)bone.quaternion.slerp(grip[i],catchMix);
      }
    }
    fists(t>.047&&beat<-.057);
    if(t>.025&&beat<-.035){
      rig.leftHand.visible=false;
      rig.arms[1].socket.visible=true;
    }
  }
  return {pose,reset:()=>fists(false)};
}

export function createReturn(scene,layer){
  const root=new T.Group();root.name='回天棍';layer.scene.add(root);root.visible=false;
  const trails=[ribbon(root,layer),ribbon(root,layer)],wake=makeWake(root,layer),sparks=makeSparks(root,layer);
  const origin=vec(),target=vec(),axis=vec(),forward=vec(),centre=vec(),mid=vec();
  const a=vec(),b=vec(),hand=vec(),low=vec(),high=vec(),pose=new T.Quaternion(),spin=new T.Quaternion();
  const mark=vec(),line=vec(),seen=new Map(),struck=new Set();
  let arms,source,prop,rig,elapsed=-1,age=-1,half=0,focus=null,stage=0;
  const motion=vec();
  let catchAt=flyingStaff.catch,side=0;
  function off(){
    if(prop?.visible){arms.reset();prop.visible=false}
    if(source)source.visible=true;
  }
  function reset(){
    off();root.visible=false;age=elapsed=-1;stage=0;focus=null;side=0;catchAt=flyingStaff.catch;
    seen.clear();struck.clear();trails.forEach(draw=>draw(null,null,0));wake(-1);sparks(-1);
  }
  function begin(fighter,enemy,hero){
    reset();rig=fighter.rig;focus=enemy;elapsed=0;root.visible=true;
    if(source!==rig.tip.parent){
      if(prop)scene.remove(prop);
      arms=makePursuitArms(rig);
      source=rig.tip.parent;prop=source.clone(true);scene.add(prop);
    }
    prop.visible=false;
    forward.subVectors(enemy.anchor.position,hero.position).setY(0).normalize();
    target.copy(enemy.anchor.position);
    if(enemy.boss)target.addScaledVector(forward,-Math.min(1.27,hero.position.distanceTo(target)*.3));
  }
  function pull(){
    // Advance the return only. Never skip over a sample of the outward flight.
    if(stage===0&&elapsed>=flyingStaff.release&&elapsed<catchAt-returnSpan){
      catchAt=Math.max(.63,elapsed)+returnSpan;
    }
  }
  function pursuit(hero,input,field){
    if(!focus?.hp||stage!==0||elapsed<chaseAt||elapsed>=catchAt-catchLead)return null;
    const p=hero.position,q=focus.anchor.position;
    const dist=Math.hypot(q.x-p.x,q.z-p.z);
    if(dist<.01)return null;
    const x=(q.x-p.x)/dist,z=(q.z-p.z)/dist;
    // The first stride clears the line of flight. Stick direction chooses
    // the flank, with a fallback toward open space against an arena wall.
    if(!side){
      const lateral=-z*input.right-x*input.forward;
      side=Math.abs(lateral)>.14?Math.sign(lateral):1;
      if(!field.contains(p.x-z*side*1.65,p.z+x*side*1.65))side=-side;
    }
    const u=(elapsed-chaseAt)/(catchAt-catchLead-chaseAt);
    const room=Math.max(0,dist-2.04);
    const drive=Math.min(1,room/Math.max(.38,4.8*(catchAt-catchLead-elapsed)));
    const arc=side*(1-.7*ease(u,.48,1))*(.72-.32*drive)*Math.min(1,dist/2.25);
    motion.set(x*drive-z*arc,0,z*drive+x*arc);
    return motion.clampLength(0,1);
  }
  function advance(dt,start){
    if(elapsed<0)return;
    elapsed+=dt;
    const beat=elapsed-catchAt;
    if(stage===0&&beat>=-catchLead){stage=1;start('Attack1')}
    if(stage===1&&beat>=sweepAfter){stage=2;start('SweepingStrike')}
    if(stage===2&&beat>=leapAfter){stage=3;start('StarFall')}
    if(age>=0){
      age+=dt;
      if(age>=1.11){reset();return}
      wake(age,mark,line);
    }
  }
  function follow(hero,tip,heel,phase){
    if(elapsed<0)return;
    const t=elapsed-flyingStaff.release;
    mid.lerpVectors(tip,heel,.5);
    if(t<0)return;
    // Let the palm rotate out of the carry pose before attaching the
    // prop. The first contact window of the follow-up starts later.
    const beat=elapsed-catchAt-.057;
    if(beat>=0){
      off();sparks(t);
      // Briefly continue the rotation in the hands, then trace the overhead arc.
      const leap=elapsed-catchAt-leapAfter;
      const fade=1-ease(beat,.04,.19)+ease(leap,.52,.72)*(1-ease(leap,1,1.11));
      trails[0](tip,mid,fade);trails[1](heel,mid,fade);return;
    }
    arms.pose(phase,t,beat,!prop.visible);
    if(!prop.visible){
      source.getWorldScale(prop.scale);prop.visible=true;source.visible=false;
      origin.copy(mid);axis.subVectors(tip,heel).normalize();half=tip.distanceTo(heel)*.5;
      forward.subVectors(target,hero.position).setY(0).normalize();
    }
    const send=ease(t,0,.40),recall=ease(beat,-returnSpan,0);
    centre.lerpVectors(origin,target,send);
    centre.y=T.MathUtils.lerp(origin.y,hero.position.y+half+.04,send)+.41*Math.sin(send*Math.PI);
    // Lift the return clear of the runner's head until the hand opens.
    centre.lerp(mid,recall);
    centre.y+=.55*Math.sin(Math.PI*recall);
    const hook=.84*side*Math.sin(Math.PI*recall);
    centre.x-=forward.z*hook;centre.z+=forward.x*hook;
    const angle=2*Math.PI*(2.74*t+.12*ease(t,0,.24));
    hand.copy(forward).multiplyScalar(Math.sin(angle)).addScaledVector(up,Math.cos(angle));
    pose.setFromUnitVectors(axis,hand);
    spin.identity().slerp(pose,ease(t,0,.18));
    hand.copy(axis).applyQuaternion(spin);
    low.subVectors(tip,heel).normalize();
    pose.setFromUnitVectors(hand,low);spin.identity().slerp(pose,ease(beat,-.16,0));
    hand.applyQuaternion(spin);
    a.copy(centre).addScaledVector(hand,half);b.copy(centre).addScaledVector(hand,-half);
    prop.quaternion.setFromUnitVectors(up,hand.negate());
    prop.position.copy(centre).addScaledVector(hand,-(rig.tip.position.y+rig.heel.position.y)*.5*prop.scale.y);
    sparks(t,a,b);trails[0](a,centre,1);trails[1](b,centre,1);
  }
  function touch(g,point){
    if(!prop?.visible||elapsed<.35||elapsed>catchAt-.23)return false;
    const rec=seen.get(g);
    if(rec&&(rec.n>=3||elapsed-rec.t<.27))return false;
    const p=g.anchor.position,y=g.boss?g.liftHeight:0;
    low.copy(p);low.y+=y+.39;high.copy(p);high.y+=y+1.84;
    if(g.boss&&g.strikingWith==='parry'&&g.lunge<1.84){
      g.weapon.getWorldPosition(low);g.tip.getWorldPosition(high);
      if(capsuleContact(a,b,low,high,point)>.34**2)return false;
    }else if(capsuleContact(a,b,low,high,point)>.49**2)return false;
    seen.set(g,{n:(rec?.n??0)+1,t:elapsed});return true;
  }
  function land(at,yaw){
    if(stage!==3||age>=0)return;
    mark.copy(at);line.set(-Math.sin(yaw),0,-Math.cos(yaw));age=0;
    wake(0,mark,line);
  }
  function waveHit(g,point){
    if(age<0||age>.51||struck.has(g)||g.liftHeight>.85)return false;
    low.subVectors(g.anchor.position,mark).setY(0);
    const x=low.dot(line);
    if(x<0||x>waveLength||x>age*waveSpeed+.35||x<age*waveSpeed-1||low.addScaledVector(line,-x).length()>1.22)return false;
    point.copy(g.anchor.position);point.y+=.71;struck.add(g);return true;
  }
  return {begin,advance,follow,touch,land,waveHit,reset,pull,pursuit,
    get active(){return elapsed>=0&&age<.4},
    get turnIn(){return stage===0?ease(elapsed-catchAt,-.34,-catchLead):0},
    get airborne(){return !!prop?.visible},
    get chasing(){return stage===0&&elapsed>=chaseAt},
    get label(){return this.chasing?'回天棍 · 追身':['回天棍 · 飞旋','回天棍 · 归手','回天棍 · 横扫','回天棍 · 破云'][stage]}
  };
}
