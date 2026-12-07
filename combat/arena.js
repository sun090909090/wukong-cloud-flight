import * as T from 'three';
const v=() => new T.Vector3();
function part(parent,geometry,material,x,y,z) {
  const obj=new T.Mesh(geometry,material);
  obj.position.set(x,y,z);parent.add(obj);return obj;
}
const mat=(color,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:.72});
export function buildArena(scene) {
  const sky=new T.TextureLoader().load('./assets/cloud-panorama.webp');sky.colorSpace=T.SRGBColorSpace;sky.mapping=T.EquirectangularReflectionMapping;
  scene.background=sky;scene.backgroundIntensity=.65;
  scene.fog=new T.FogExp2(0x93aaa8,.048);
  scene.add(new T.HemisphereLight(0xfff1d8,0xabb9c0,1.65));
  const key=new T.DirectionalLight(0xffdfa6,2.5);key.position.set(-3,7,4);scene.add(key);
  const rim=new T.DirectionalLight(0xaacddd,1.75);rim.position.set(4,3,-4);scene.add(rim);
  const stage=new T.Group();scene.add(stage);
  const stone=mat(0x465855),slate=mat(0x263735),brass=mat(0xb99a5d,.50),ink=mat(0x293c39);
  const base=(radius,height,y,material)=>part(stage,new T.CylinderGeometry(radius,radius*.98,height,96),material,0,y,0);
  base(6.6,.38,-.22,slate);base(6.5,.06,-.037,brass);base(6.48,.052,-.026,stone);
  function ring(radius,width,m,y=.002){
    const r=part(stage,new T.RingGeometry(radius-width,radius,128),m,0,y,0);r.rotation.x=-Math.PI/2;
  }
  for(const r of [1.65,3.2,4.85,6.15,6.32])ring(r,r>6?.025:.009,brass);
  for(let i=0;i<48;i++){
    const a=i*Math.PI/24;
    const tick=part(stage,new T.BoxGeometry(i%4?.018:.045,.002,i%4?.09:.19),brass,6.04*Math.sin(a),.002,6.04*Math.cos(a));tick.rotation.y=a;
  }
  // Thin inlaid seams break up the stone and make movement readable.
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const tile=part(stage,new T.BoxGeometry(.009,.001,4.44),ink,3.88*Math.sin(a),.001,3.88*Math.cos(a));tile.rotation.y=a;
  }
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4,x=Math.sin(a)*6.45,z=Math.cos(a)*6.45;
    const post=new T.Group();post.position.set(x,0,z);stage.add(post);
    part(post,new T.CylinderGeometry(.13,.19,.24,8),slate,0,.12,0);
    part(post,new T.CylinderGeometry(.078,.095,.56,8),stone,0,.51,0);
    part(post,new T.CylinderGeometry(.108,.10,.045,8),brass,0,.79,0);
    part(post,new T.OctahedronGeometry(.117),brass,0,.90,0);
  }
  const shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d'),gradient=ctx.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,'#ffffff');gradient.addColorStop(.48,'#ffffffbb');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  const shadowMat = new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),color:0x17251e,transparent:true,opacity:.38,depthWrite:false});
  function shadow(radius) {
    const obj=part(scene,new T.CircleGeometry(radius,48),shadowMat.clone(),0,.006,0);obj.rotation.x=-Math.PI/2;return obj;
  }
  const heroShadow=shadow(.49),dummyShadow=shadow(.45);
  const enemy=new T.Group(),body=new T.Group();
  enemy.position.set(.02,0,1.22);scene.add(enemy);enemy.add(body);
  dummyShadow.position.z=enemy.position.z;dummyShadow.position.x=enemy.position.x;
  const wood=mat(0xaf7951),dark=mat(0x563629),wrap=mat(0xbbae86),red=mat(0x943e31);
  const grain=document.createElement('canvas');grain.width=128;grain.height=256;
  const brush=grain.getContext('2d');brush.fillStyle='#f3ddbe';brush.fillRect(0,0,128,256);
  for(let i=0;i<93;i++){
    const x=i*47%128;brush.strokeStyle=i%3?'#704e2e44':'#593e2960';brush.lineWidth=i%3?.7:1.4;
    brush.beginPath();brush.moveTo(x,0);brush.bezierCurveTo(x-5,83,x+6,172,x,256);brush.stroke();
  }
  wood.map=new T.CanvasTexture(grain);wood.map.colorSpace=T.SRGBColorSpace;
  part(body,new T.CylinderGeometry(.068,.083,.20,16),dark,0,1.285,0);
  part(body,new T.CylinderGeometry(.25,.31,.14,12),dark,0,.074,0);
  part(body,new T.CylinderGeometry(.085,.14,.80,16),wood,0,.48,0);
  part(body,new T.CylinderGeometry(.18,.135,.65,24),wood,0,.96,0);
  for(let i=0;i<9;i++){
    const coil=part(body,new T.TorusGeometry(.169+i*.001,.015,6,32),wrap,0,.91+i*.026,0);
    coil.rotation.x=Math.PI/2+.022;
  }
  part(body,new T.CylinderGeometry(.186,.18,.09,24),red,0,1.22,0);
  part(body,new T.CylinderGeometry(.135,.115,.225,16),wood,0,1.42,0);
  part(body,new T.CylinderGeometry(.139,.136,.036,16),red,0,1.48,0);
  for(const sign of [-1,1]){
    const arm=part(body,new T.CylinderGeometry(.043,.054,.36,12),wood,sign*.25,1.11,-.035);
    arm.rotation.z=-sign*1.28;arm.rotation.x=-.35;
  }
  const tx=new T.TextureLoader().load('./assets/cloud.webp');tx.colorSpace=T.SRGBColorSpace;
  const cloudMat=new T.SpriteMaterial({map:tx,transparent:true,opacity:.48,depthWrite:false});
  for(let i=0;i<12;i++){
    const a=i*.5236, c=new T.Sprite(cloudMat);c.position.set(10*Math.sin(a),-1.6-i%3*.4,10*Math.cos(a));c.scale.set(8,2.6,1);stage.add(c);
  }
  return {enemy,body,heroShadow,dummyShadow,wood};
}

// Fixed-capacity world-space ribbon and impact particles, drawn only when live.
export function createEffects(scene) {
  const count=52,positions=new Float32Array(count*6),births=new Float32Array(count*2),indices=[],uv=[];
  for(let i=0;i<count;i++){
    uv.push(0,i/(count-1),1,i/(count-1));
    if(i<count-1)indices.push(i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2);
  }
  const geometry=new T.BufferGeometry(),attr=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  const born=new T.BufferAttribute(births,1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',attr);geometry.setAttribute('born',born);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.setDrawRange(0,0);
  const clock={value:0};
  const ribbon=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{clock,trailLife:{value:.31}},side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`attribute float born; uniform float clock; varying float age; varying vec2 tex;
      void main(){tex=uv;age=clock-born;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float trailLife; varying float age; varying vec2 tex;
      void main(){
        float edge=sin(3.14159265*tex.x);
        float threads=.5+.5*cos(49.*tex.x+.7*sin(tex.y*13.));
        float life=1.-smoothstep(trailLife*.47,trailLife,age);
        float glow=pow(max(0.,edge),.7)*(.65+.35*threads);
        vec3 c=mix(vec3(.95,.24,.035),vec3(1.,.92,.40),glow);
        gl_FragColor=vec4(c,smoothstep(0.,.16,edge)*life*(.47+.48*glow));
        #include <colorspace_fragment>
      }`
  }));
  ribbon.frustumCulled=false;scene.add(ribbon);
  const inner=v(), sparkCount=20, sparkPos=new Float32Array(sparkCount*3),vel=new Float32Array(sparkCount*3);
  const sg=new T.BufferGeometry(),sa=new T.BufferAttribute(sparkPos,3).setUsage(T.DynamicDrawUsage);
  sg.setAttribute('position',sa);
  const sparks=new T.Points(sg,new T.PointsMaterial({color:0xffcd70,size:.039,transparent:true,depthWrite:false}));
  sparks.frustumCulled=false;sparks.visible=false;scene.add(sparks);
  let used=0,life=0;
  return {
    step(dt,active,tip,heel,lifeSeconds=.31) {
      if(active)ribbon.material.uniforms.trailLife.value=lifeSeconds;
      clock.value+=dt;
      if(active){
        positions.copyWithin(6,0,(count-1)*6);
        births.copyWithin(2,0,(count-1)*2);
        births[0]=births[1]=clock.value;
        tip.toArray(positions,0);inner.lerpVectors(tip,heel,.19).toArray(positions,3);
        positions[1]+=.029;positions[4]-=.04;
        used=Math.min(count,used+1);attr.needsUpdate=born.needsUpdate=true;
      }
      while(used&&clock.value-births[(used-1)*2]>ribbon.material.uniforms.trailLife.value)used--;
      geometry.setDrawRange(0,Math.max(0,used-1)*6);
      if(life>0){
        life-=dt;sparks.visible=life>0;sparks.material.opacity=Math.min(1,life*5);
        for(let i=0;i<sparkCount;i++){const j=i*3;vel[j+1]-=6*dt;for(let k=0;k<3;k++)sparkPos[j+k]+=vel[j+k]*dt;}
        sa.needsUpdate=true;
      }
    },
    impact(point) {
      life=.28;sparks.visible=true;
      for(let i=0;i<sparkCount;i++){const j=i*3;point.toArray(sparkPos,j);vel[j]=Math.sin(i*2.4)*(1+i%4*.4);vel[j+1]=.5+i%5*.48;vel[j+2]=Math.cos(i*2.4)*(1+i%3*.6);}
      sa.needsUpdate=true;
    },
    cut(){used=0;geometry.setDrawRange(0,0);},
    reset(){used=life=0;geometry.setDrawRange(0,0);sparks.visible=false;}
  };
}
