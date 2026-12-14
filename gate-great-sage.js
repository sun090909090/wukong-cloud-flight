import {sageSky} from './gate-sage-sky.js';
import {createCloudBreak} from './gate-sage-clouds.js?v=volume-pass';
import * as T from 'three';
import {greatSage as skill} from './gate-starfall.js?v=skill-links';
const {smoothstep:ease,lerp}=T.MathUtils;
const v=()=>new T.Vector3();

// A brief exposure of the moving gold ferrule. Use its world positions
// so the trail foreshortens with the rod and disappears behind the actor.
function makeSweepTrace(root){
  const samples=Array.from({length:14},()=>({t:0,outer:v(),inner:v()}));
  const geo=new T.PlaneGeometry(1,1,1,samples.length-1);
  const {position,uv}=geo.attributes;
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 trail;
      void main(){trail=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 trail;
      void main(){
        float w=smoothstep(0.,.8,trail.x)*(1.-smoothstep(.93,1.,trail.x));
        float rim=exp(-abs(trail.x-.91)*66.);
        gl_FragColor=vec4(vec3(1.,.52,.1),(.27*w+.61*rim)*trail.y*trail.y);
      }`
  });
  mat.forceSinglePass=true;
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;mesh.visible=false;root.add(mesh);
  let n=0;
  return (t,tip,heel)=>{
    if(t<13.61||t>14.31){mesh.visible=false;n=0;return}
    if(n&&t<samples[0].t)n=0;
    if(!n||t>samples[0].t){
      samples.unshift(samples.pop());
      n=Math.min(n+1,samples.length);
    }
    samples[0].t=t;
    samples[0].outer.copy(tip);
    samples[0].inner.lerpVectors(tip,heel,.24);
    while(n>1&&t-samples[n-1].t>.085)n--;
    mesh.visible=n>1;
    for(let i=0;i<n;i++){
      const {outer,inner,t:time}=samples[i];
      const alpha=1-(t-time)/.085;
      position.setXYZ(i*2,inner.x,inner.y,inner.z);
      position.setXYZ(i*2+1,outer.x,outer.y,outer.z);
      uv.setY(i*2,alpha);uv.setY(i*2+1,alpha);
    }
    geo.setDrawRange(0,6*(n-1));
    position.needsUpdate=uv.needsUpdate=true;
  };
}

// Submit each mist ring as a batch of camera-facing quads.
function mistRing(root,map,capacity,order,additive){
  const plane=new T.PlaneGeometry(1,1),geometry=new T.InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position',plane.attributes.position);
  geometry.setAttribute('uv',plane.attributes.uv);
  const centers=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const shapes=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  const tints=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('center',centers);
  geometry.setAttribute('shape',shapes);
  geometry.setAttribute('tint',tints);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    blending:additive?T.AdditiveBlending:T.NormalBlending,
    uniforms:{mistMap:{value:map}},
    vertexShader:`
      attribute vec3 center,shape;
      attribute vec4 tint;
      varying vec2 coords;
      varying vec4 color;
      void main(){
        vec2 p=position.xy*shape.xy;
        float c=cos(shape.z),s=sin(shape.z);
        vec4 view=modelViewMatrix*vec4(center,1.);
        view.xy+=mat2(c,s,-s,c)*p;
        gl_Position=projectionMatrix*view;
        coords=uv;color=tint;
      }`,
    fragmentShader:`
      varying vec2 coords;
      varying vec4 color;
      uniform sampler2D mistMap;
      void main(){
        gl_FragColor=texture2D(mistMap,coords)*color;
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=order;root.add(mesh);
  let count=0;
  return {
    start(){count=0},
    push(x,y,z,width,height,angle,r,g,b,alpha){
      centers.setXYZ(count,x,y,z);
      shapes.setXYZ(count,width,height,angle);
      tints.setXYZW(count++,r,g,b,alpha);
    },
    finish(){
      mesh.visible=count>0;geometry.instanceCount=count;
      if(count)centers.needsUpdate=shapes.needsUpdate=tints.needsUpdate=true;
    }
  };
}

export function createGreatSage(scene,slash,renderer){
  const root=new T.Group(),mark=v(),head=v(),aim=v(),pos=v(),temp=v(),front=v(),side=v();
  root.name='法天象地·金身';root.visible=false;scene.add(root);
  const sweepTrace=makeSweepTrace(root);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [t,a] of [[0,1],[.09,.96],[.21,.46],[.48,.14],[1,0]])gradient.addColorStop(t,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const map=new T.CanvasTexture(canvas);
  function glow(color){
    const sprite=new T.Sprite(new T.SpriteMaterial({map,color,depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
    root.add(sprite);return sprite;
  }
  const eyes=[-1,1].map(sign=>({sign,halo:glow(0xff4302),core:glow(0xffdf61),ray:glow(0xff6a07)}));
  const sun=glow(0xff810d),impact=glow(0xff900a),updraft=glow(0xff920f);
  const light=new T.PointLight(0xff9e33,0,48);scene.add(light);
  const fire=new T.Mesh(new T.CylinderGeometry(1,1,1,24),new T.MeshBasicMaterial({
    color:0xff9608,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  root.add(fire);
  const sparks=new T.BufferGeometry(),buf=new T.BufferAttribute(new Float32Array(240*3),3);
  sparks.setAttribute('position',buf);
  const spray=new T.Points(sparks,new T.PointsMaterial({map,color:0xffb137,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  spray.frustumCulled=false;root.add(spray);
  const axis=new T.Vector3(0,1,0),rot=new T.Quaternion(),cam=new T.PerspectiveCamera();
  const deckWave=new T.Vector4(0,0,0,1);
  const ageUniform={value:0};
  const wave=slash.accent('大圣·裂云',new T.PlaneGeometry(2,2),{age:ageUniform},`
    varying vec2 p;varying float eyeDepth;
    void main(){
      p=position.xy;
      vec4 v=modelViewMatrix*vec4(position,1.);
      eyeDepth=-v.z;gl_Position=projectionMatrix*v;
    }`,`
    uniform float age;
    void main(){
      float a=atan(p.y,p.x),r=length(p);
      float t=clamp(age/.69,0.,1.);
      float front=.02+.57*(1.-pow(1.-t,2.8));
      float grain=sin(19.*a+3.*sin(11.*a)+r*22.)*.009+.005*sin(73.*a+r*8.);
      float d=r-front+grain;
      float core=exp(-r*13.)*(1.-smoothstep(.05,.42,t));
      float rays=pow(.5+.5*sin(42.*a+sin(a*19.)*4.+r*6.),9.);
      float fault=exp(-abs(p.y+.002*sin(p.x*33.))*148.)*(1.-smoothstep(front,front+.18,r));
      vec3 crest=vec3(.70,.19,.015)*exp(-abs(d)*46.)*(.6+rays);
      emitGold((crest+vec3(7.,3.2,.55)*core+vec3(11.,4.7,.43)*fault)*(1.-t)*(1.-t));
    }`);
  wave.rotation.x=-Math.PI/2;wave.scale.setScalar(19);wave.visible=false;

  // Multi-scale density gives the opening in the mist a broken edge.
  const n=192,rgba=new Uint8Array(n*n*4);
  function lattice(i,j){
    const x=Math.sin(i*127.1+j*311.7)*43758.5453;
    return x-Math.floor(x);
  }
  function noise(x,y){
    const i=Math.floor(x),j=Math.floor(y),u=ease(x-i,0,1),w=ease(y-j,0,1);
    return lerp(lerp(lattice(i,j),lattice(i+1,j),u),lerp(lattice(i,j+1),lattice(i+1,j+1),u),w);
  }
  for(let i=0;i<n*n;i++){
    const x=i%n/n,y=Math.floor(i/n)/n;
    let density=0;
    for(let k=1;k<=32;k*=2)density+=noise(4*x*k,4*y*k)*.51/k;
    const a=ease(1-Math.hypot(x-.5,y-.5)*2+density*.74-.48,0,.48);
    rgba.fill(120+125*density,i*4,i*4+3);rgba[i*4+3]=a*255;
  }
  const cloudMap=new T.DataTexture(rgba,n,n);
  cloudMap.magFilter=cloudMap.minFilter=T.LinearFilter;cloudMap.needsUpdate=true;
  const cloudBreak=createCloudBreak(root,renderer);
  const dawn=glow(0xffa30b);
  const nimbus=glow(0xff9707);
  const shoulders=[glow(0xffb313),glow(0xffb313)];
  const rigScale=v(),carryPos=v(),carryScale=v(),carryRot=new T.Quaternion();
  let carry=false;
  let small,bone,focus;

  function makeWitness(model){
    // The foreground caster has an independent skeleton and stays human-sized.
    const copy=model.clone(true),nodes=new Map();
    function pair(a,b){nodes.set(a,b);a.children.forEach((o,i)=>pair(o,b.children[i]))}
    pair(model,copy);
    model.traverse(o=>{
      if(o.userData.animatedGrip){
        const hand=nodes.get(o);
        hand.geometry=o.geometry.clone();
        hand.traverse(m=>{if(m.isMesh)m.material=m.material.clone()});
      }
      if(!o.isSkinnedMesh)return;
      const m=nodes.get(o);
      m.skeleton=o.skeleton.clone();m.skeleton.bones=o.skeleton.bones.map(b=>nodes.get(b));
      m.bind(m.skeleton,o.bindMatrix);
      m.material=o.material.clone(); // Preserve the face and armour maps without the giant’s gold shader.
    });
    root.add(copy);return copy;
  }
  const sky=sageSky(root);
  const strikeCut=skill.land-.22,groundCut=skill.land+.16;
  const gripCenter=v();
  // Cubic interpolation keeps the camera moving across key poses.
  function curve(t,keys){
    let i=1;
    while(i<keys.length-1&&t>keys[i][0])i++;
    const a=keys[i-1],b=keys[i],p=keys[i-2]||a,q=keys[i+1]||b;
    const h=b[0]-a[0],u=T.MathUtils.clamp((t-a[0])/h,0,1);
    return a.slice(1).map((v,j)=>{
      const k=j+1;
      return lerp(v,b[k],u*u*(3-2*u))+h*u*(1-u)*((1-u)*(b[k]-p[k])/(b[0]-p[0])-u*(q[k]-v)/(q[0]-a[0]));
    });
  }
  // Height of the view at the eye plane, eye position, elevation below the face.
  const riseKeys=[[3.28,5.7,-1.63,.03],[3.88,4.72,-.86,.035],[4.62,4.53,-.555,.045],
    [5.78,4.65,-.127,.068],[6.53,5.45,.048,.10],[7.4,7.26,.163,.14],
    [8.65,10.9,.242,.18],[10.3,16.7,.284,.23],[11.87,23.5,.277,.278],
    [12.63,25.7,.278,.295],[13.32,25.55,.269,.284],[14.16,25.35,.266,.26],[15,24.5,.258,.254],[16.06,26,.28,.21]];
  const eyeKeys=[[0,.267,.173,.02],[.71,.262,.173,.02],[1.26,.272,.098,.02],
    [1.58,.325,.065,.025],[1.88,.64,.085,.04],[2.21,1.73,.096,.06],[2.58,3.33,.068,.08],
    [3.0,5.54,-.018,.10],[3.28,6.39,-.048,.12]];
  const shaft=Array.from({length:17},()=>glow(0xff941d));
  const shock=mistRing(root,map,84,101,true);
  const shockColor=new T.Color(0xff8e18);
  const dustGeometry=new T.BufferGeometry();
  const dustPos=new T.BufferAttribute(new Float32Array(450*3),3);
  dustGeometry.setAttribute('position',dustPos);
  const dust=new T.Points(dustGeometry,new T.PointsMaterial({
    size:.050,color:0x452412,transparent:true,depthWrite:false
  }));
  dust.frustumCulled=false;
  root.add(dust);
  const rolling=mistRing(root,cloudMap,52,100,false);
  function manifest(rig,t,size){
    // Freeze the last single-body pose in camera space before the giant rises.
    if(t<skill.manifest){
      rig.model.getWorldPosition(carryPos);rig.model.getWorldQuaternion(carryRot);
      carryScale.copy(rig.model.scale);
      if(!small&&t>=3.55)small=makeWitness(rig.model);
    }
    const active=t>=skill.manifest&&t<strikeCut;
    dawn.visible=active;
    if(!active){cloudBreak.hide();if(small)small.visible=false;return}
    const model=rig.model;
    small??=makeWitness(model);
    small.visible=true;
    dawn.material.opacity=.46+.42*(1-ease(t,4.7,6.9))+.72*skill.manifestGlow(t);
    rigScale.copy(model.scale).divideScalar(size);
    // Both figures face the target. The caster has the apparition at his back.
    model.getWorldQuaternion(small.quaternion);
  }
  function reset(){deckWave.w=1;wave.visible=false;root.visible=false;light.intensity=0;focus=null}
  function begin(target){carry=false;focus=target;mark.copy(target.anchor.position)}
  function track(t){
    if(t<2.3&&focus?.hp>0)mark.copy(focus.anchor.position);
    return mark;
  }
  function align(rig,t,tip,heel,floor){
    const w=ease(t,2.28,2.44)*(1-ease(t,2.79,3.35));
    // Start the descent before the camera cut. Waiting for horizontal
    // alignment would snap the tip back up partway through the drop.
    const vertical=ease(t,2.04,2.19)*(1-ease(t,2.78,2.96));
    if(!w&&!vertical)return;
    temp.subVectors(mark,tip);temp.x*=w;temp.z*=w;
    const fall=T.MathUtils.clamp((t-2.04)/.42,0,1);
    const clearance=8.9*(1-fall*fall);
    temp.y=(floor+.09+clearance-tip.y)*vertical;
    const local=rig.model.parent.getWorldQuaternion(rot).invert();
    rig.model.position.add(temp.applyQuaternion(local));
    rig.tip.getWorldPosition(tip);rig.heel.getWorldPosition(heel);
  }
  const formPower=t=>ease(t,15.32,16.18);
  const chargePulse=t=>ease(t,15.44,16.06)*(1-ease(t,16.16,16.52));
  function update(rig,t,tip,heel){
    if(t<0){if(root.visible)reset();return}
    root.visible=true;
    const elapsed=skill.story(t);t=skill.phase(elapsed);
    sweepTrace(elapsed,tip,heel);
    bone??=rig.model.getObjectByName('mixamorigHead');
    bone.getWorldPosition(head);bone.getWorldQuaternion(rot);
    const size=skill.size(t),age=elapsed-skill.land;
    deckWave.set(mark.x,mark.y,mark.z,age>=0?Math.min(1,age/1.17):1);
    wave.visible=age>=0&&age<.65;
    ageUniform.value=age;wave.position.copy(mark);wave.position.y+=.86;
    manifest(rig,elapsed,size);
    if(elapsed>=strikeCut&&elapsed<groundCut){
      rig.arms[0].socket.getWorldPosition(gripCenter);
      gripCenter.lerp(rig.arms[1].socket.getWorldPosition(temp),.5);
    }
    // Throw flecks off the lip and let them fall back under gravity.
    dust.visible=age>0&&age<1.02;
    if(dust.visible){
      dust.material.opacity=.86*ease(age,.03,.18)*(1-ease(age,.66,1.02));
      for(let i=0;i<dustPos.count;i++){
        const a=i*2.39996,delay=(i%31)*.011;
        const s=Math.max(0,age-delay);
        const r=.3+8.6*(1-(1-delay/1.17)**3.45)+s*(1.3+3.2*(i%21)/20);
        const y=s*(4+6*Math.sin(i*8.7)**2)-11*s*s;
        dustPos.setXYZ(i,r*Math.cos(a),s>0?y:-3,r*Math.sin(a));
      }
      dust.position.copy(mark);dustPos.needsUpdate=true;
    }
    // A turbulent ring rises from the moving edge of the impact.
    shock.start();
    const u=age/.68;
    if(u>=0&&u<1){
      const extent=1-(1-u)**2.6,opacity=.16*(1-u)**2;
      for(let i=0;i<84;i++){
        const a=i*2.4,r=1+extent*(15+Math.sin(i*8));
        shock.push(mark.x+r*Math.cos(a),mark.y+1.24+.74*Math.sin(i*3.3)*u,
          mark.z+r*Math.sin(a),6,3+5*Math.abs(Math.cos(i*11)),0,
          shockColor.r,shockColor.g,shockColor.b,opacity);
      }
    }
    shock.finish();
    rolling.start();
    if(age>0&&age<.9){
      for(let i=0;i<52;i++){
        const u=(age-.09*(i%5)/5)/.82;
        if(u<=0||u>=1)continue;
        const a=i*2.4,r=(1-(1-u)**3)*(13+2*Math.sin(i*8));
        const h=Math.sin(u*Math.PI)*(1.8+1.6*Math.sin(i*7));
        rolling.push(mark.x+r*Math.cos(a),mark.y+1.3+h,mark.z+r*Math.sin(a),
          3+u*7,2+h+u*4,a+u,1-.64*u,.37+.07*u,.075+.4*u,.29*(1-u*u));
      }
    }
    rolling.finish();
    const open=(elapsed<skill.manifest?ease(elapsed,1.04,1.22):ease(elapsed,5.36,5.95))*(1-ease(t,2.74,3.19));
    const power=ease(t,1.39,1.49)*(1-ease(t,2.79,3.32));
    const reveal=skill.manifestGlow(elapsed);
    const flash=ease(age,-.055,.006)*(1-ease(age,.03,.42));
    for(const {sign,core,halo,ray} of eyes){
      temp.set(sign*.037,.115,.115).multiplyScalar(size).applyQuaternion(rot).add(head);
      for(const s of [core,halo,ray]){s.position.copy(temp);s.visible=open>.001;s.material.opacity=open*(elapsed<skill.manifest?1.13:3.6)}
      core.scale.set(.069,.046,1).multiplyScalar(size);
      halo.scale.setScalar(.151*size);
      ray.scale.set(.34,.011,1).multiplyScalar(size);
    }
    const aura=(.28+.16*formPower(elapsed)+.31*flash)*power*(.76+.11*Math.sin(elapsed*13)+.13*flash)+.52*reveal;
    nimbus.position.copy(head).addScaledVector(front,-.27*size);
    nimbus.position.y+=.10*size;nimbus.scale.setScalar(1.32*size);nimbus.material.opacity=aura;
    shoulders.forEach((s,i)=>{
      s.position.copy(head).addScaledVector(side,(i?1:-1)*.46*size);
      s.position.y-=.21*size;s.scale.setScalar(size*1.04);s.material.opacity=.75*aura;
    });
    sun.position.copy(head);sun.position.y-=.46*size;
    sun.scale.setScalar(size*2.45);sun.material.opacity=.094*power+.24*reveal;
    light.position.copy(head).addScaledVector(front,.93*size);light.position.y-=.48*size;
    light.intensity=(.026*open+lerp(.27,3.9,formPower(elapsed))*power+1.7*reveal)*size*size;
    impact.position.copy(mark);impact.position.y+=.57;impact.scale.setScalar(10);
    impact.material.opacity=flash*2.1;impact.visible=flash>.001;
    // The flare rises along the shaft below the lower hand.
    updraft.visible=elapsed>=strikeCut&&elapsed<groundCut;
    if(updraft.visible){
      const rise=ease(age,-.16,.04);
      updraft.position.copy(gripCenter);
      updraft.position.y-=size*(.94-.29*rise);
      updraft.scale.set(3.40,1.52,1).multiplyScalar(size);
      updraft.material.opacity=.28+4.85*rise;
    }
    // Light travels from the joined hands down the staff.
    const form=ease(elapsed,skill.raise,skill.grip);
    shaft.forEach((s,i)=>{
      const q=i/16;
      const summon=1.74*ease(elapsed,11.78,12.76)*(1-.07*ease(elapsed,13.96,14.9))*ease(Math.abs(q-.5),.22,.42);
      const heat=ease(elapsed,15.42+q*.39,15.78+q*.39)*(1-ease(elapsed,16.61,16.95))+summon*(.32+1.15*Math.abs(q-.5));
      s.visible=heat>0;
      if(!s.visible)return;
      s.position.lerpVectors(heel,tip,q).addScaledVector(front,.05*size);
      s.material.opacity=heat*(.78+chargePulse(elapsed)*1.25);
      s.scale.setScalar(size*(.29+.42*chargePulse(elapsed)+.06*Math.sin(i+elapsed*19)));
    });

    fire.position.lerpVectors(tip,heel,.5);
    fire.quaternion.setFromUnitVectors(axis,temp.subVectors(tip,heel).normalize());
    fire.scale.set(.041*size,tip.distanceTo(heel),.041*size);const charge=ease(elapsed,15.32,16.18)*(1-ease(elapsed,16.59,17.05));
    fire.material.opacity=(.018+.48*form)*power+.17*charge;
    fire.visible=fire.material.opacity>.001;
    fire.material.color.setRGB(1,.53+.27*charge,.046+.19*charge);
    spray.visible=open>.001;
    if(spray.visible)for(let i=0;i<buf.count;i++){
      const u=(i*.61803399+t*.71)%1,phi=i*3.72+Math.sin(7.13*i)*3.4+t*1.8+u;
      const burst=i>79&&age>=0;
      const r=burst?(.5+age*13)*(.76+.28*Math.sin(i*51)):size*(.44+.65*(1-u));
      const center=burst?mark:head;
      const y=burst?.25+age*(2+11*(i%17)/17)-age*age*10:size*(u*2.5-1.89);
      buf.setXYZ(i,center.x+r*Math.sin(phi),center.y+y,center.z+r*Math.cos(phi));
    }
    if(spray.visible){
      buf.needsUpdate=true;spray.material.size=.065*size;spray.material.opacity=open;
    }
  }
  function direct(camera,hero,clock){
    const elapsed=skill.story(clock),t=skill.phase(elapsed);
    // Hold the battlefield in frame as the caster rises, then tilt up
    // from below him. Cut to his eyes only after he settles in the air.
    if(clock>=.14&&elapsed<skill.intro){
      const u=ease(clock,.19,1.49);
      const radius=7.25+1.85*u-2.35*ease(clock,1.14,1.72);
      const yaw=hero.rotation.y+.84+.87*ease(clock,.16,1.32);
      aim.copy(head);aim.y-=.72+1.56*Math.sin(Math.PI*u);
      pos.copy(hero.position);pos.x+=Math.sin(yaw)*radius;pos.z+=Math.cos(yaw)*radius;
      pos.y+=1.50+3.84*u;
      cam.position.copy(pos);cam.lookAt(aim);
      camera.position.copy(pos);camera.quaternion.copy(cam.quaternion);
      camera.fov=46+8*Math.sin(Math.PI*u)-9*ease(clock,1.13,1.7);
      camera.updateProjectionMatrix();sky(cam,-1,49,camera.aspect);
      return;
    }
    // Cut on lift-off. A linear blend from the chase camera intersects the caster.
    const w=t<skill.intro?0:1-ease(t,3.19,3.61);
    if(w<=0)sky(cam,-1,49,camera.aspect);
    if(w<=0)return;
    front.set(-Math.sin(hero.rotation.y),0,-Math.cos(hero.rotation.y));side.set(-front.z,0,front.x);
    const aspect=Math.min(1,camera.aspect/1.45);
    const sec=elapsed-skill.intro,giant=elapsed>=skill.manifest;
    const fov=elapsed<strikeCut?34+7*ease(sec,6.6,12):49;
    const settle=ease(sec,13.22,14.14)*(1-ease(sec,15,15.92));
    if(elapsed<strikeCut){
      const [height,level,tilt]=curve(sec,giant?riseKeys:eyeKeys);
      const radius=height/(2*aspect*Math.tan(fov*Math.PI/360));
      const orbit=.075*ease(sec,9,12.5)-.085*ease(sec,12.5,14.1)-.18*settle+.66*ease(sec,15,16);
      aim.copy(head);aim.y+=.113*(giant?10.4:1);
      pos.copy(aim).addScaledVector(front,radius*Math.cos(orbit)).addScaledVector(side,radius*Math.sin(orbit));
      pos.y-=radius*tilt;
      aim.y-=level*height*(1+tilt*tilt);
      // Leave room to the left for the outgoing end and keep the small
      // caster beneath the apparition after the follow-through.
      aim.addScaledVector(side,.174*settle*height*aspect);
    }else if(elapsed<groundCut){
      // Stay with the falling figure through contact, before cutting
      // out to the expanding ring. Frame the hands clear of the face.
      const age=elapsed-skill.land,fall=ease(age,-.22,.05);
      const angle=-.71-.12*fall;
      const distance=(16.6-.64*fall)/aspect;
      aim.lerpVectors(head,gripCenter,.47);
      aim.y-=.62+1.15*fall;
      pos.copy(aim).addScaledVector(front,distance*Math.cos(angle)).addScaledVector(side,distance*Math.sin(angle));
      pos.y+=.5+.18*Math.sin(Math.max(age,0)*91)*Math.exp(-10*Math.max(age,0));
    }else{
      // Follow the tip down to the battlefield. Keep the apparition above
      // the shot while it dissolves, then hand back to the chase camera.
      const age=elapsed-skill.land,shock=Math.max(0,age);
      const sweep=ease(age,-.22,.48),angle=.56+.27*sweep+1.95*ease(age,.66,1.06);
      const pull=ease(age,-.075,.24)*(1-ease(age,.49,.98));
      const distance=(5.1+1.65*sweep+5.3*pull)/aspect;
      // Keep the upper frame below the feet as the staff starts to recoil.
      const lowFrame=ease(age,.20,.39)*(1-ease(age,.51,.74));
      aim.copy(mark);aim.y+=1.47-.92*ease(age,-.22,.1)-1.6*pull-1.85*lowFrame;
      pos.copy(mark).addScaledVector(front,distance*Math.cos(angle)).addScaledVector(side,distance*Math.sin(angle));
      pos.y+=3.15+1.46*sweep+6.05*pull+.17*Math.sin(shock*91)*Math.exp(-10*shock);
    }
    cam.position.copy(pos);cam.lookAt(aim);
    sky(cam,sec,fov,camera.aspect,fire);
    if(!giant&&sec>2.75){
      const inv=rot.copy(cam.quaternion).invert();
      carryPos.sub(pos).applyQuaternion(inv);
      carryRot.premultiply(inv);
      carry=carryPos.z<0;
    }
    if(elapsed<strikeCut&&sec>1.97){
      const opening=ease(sec,1.97,3.28),lift=ease(sec,3.28,7.65);
      const depth=giant?3.75:pos.distanceTo(head)*.91;
      const span=2*depth*Math.tan(fov*Math.PI/360);
      cloudBreak.place(cam,1.44+1.62*lift,camera.aspect,depth,span,.48,0,opening,sec,skill.manifestGlow(elapsed));
      if(giant&&small?.visible){
        const h=.27-.107*ease(sec,3.28,5.86)-.068*ease(sec,5.86,9.14)+.022*ease(sec,12.15,14.4);
        small.position.set(.116*settle*aspect*span,-span*(.344+.099*lift),-depth);
        small.scale.copy(rigScale).multiplyScalar(span*h/1.86);
        if(carry&&sec<4.7){
          const w=1-ease(sec,3.28,4.7),k=depth/-carryPos.z;
          small.position.lerp(temp.copy(carryPos).multiplyScalar(k),w);
          small.scale.lerp(temp.copy(carryScale).multiplyScalar(k),w);
          small.quaternion.slerp(rot.copy(cam.quaternion).multiply(carryRot),w);
        }
        small.position.applyQuaternion(cam.quaternion).add(pos);
        dawn.position.set(0,span*(-.25-.15*lift),-depth*1.13).applyQuaternion(cam.quaternion).add(pos);
        dawn.scale.setScalar(span*(.35-.2*lift));
      }
    }
    camera.position.lerp(pos,w);camera.quaternion.slerp(cam.quaternion,w);
    camera.fov=lerp(camera.fov,fov,w);camera.updateProjectionMatrix();
  }
  return {deckWave,reset,begin,track,align,update,direct,mark,renderCloud:cloudBreak.render};
}
