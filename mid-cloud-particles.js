import * as T from 'three';

// The particles billow around fixed centers on the flight route. Small
// card clusters occupy several heights and never inherit camera translation.
export function makeMidCloudParticles(uniforms){
  const map=new T.TextureLoader().load('./assets/close-cloud-bank.webp');
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=2;
  const geometry=new T.PlaneGeometry();
  const capacity=128;
  const puffData=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4);
  puffData.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('puffData',puffData);
  const material=new T.ShaderMaterial({
    uniforms:{...uniforms,puffMap:{value:map}},
    depthTest:false,depthWrite:false,transparent:true,premultipliedAlpha:true,
    vertexShader:`
      attribute vec4 puffData;
      uniform float wind,travel;
      varying vec2 atlas;
      varying vec4 lightAndDepth;
      void main(){
        vec3 center=instanceMatrix[3].xyz;
        center.z+=travel;
        float age=wind*.13+puffData.x;
        center.x+=.56*sin(age*.7)+.25*sin(age);
        center.y+=.24*sin(age*.9);
        float arrival=smoothstep(51.,77.,travel);
        center.y-=arrival*mix(3.,11.,smoothstep(26.,42.,center.y));
        vec4 eye=viewMatrix*vec4(center,1.);
        eye.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz))*(1.+.038*sin(age));
        gl_Position=projectionMatrix*eye;
        atlas=vec2(puffData.x>3.0?1.-uv.x:uv.x,uv.y);
        float daylight=1.-smoothstep(34.,62.,travel);
        lightAndDepth=vec4(-eye.z,puffData.y*(1.-arrival*.43),puffData.z,daylight);
      }`,
    fragmentShader:`
      uniform sampler2D puffMap,depthMap;
      uniform vec2 nearFar,targetSize;
      varying vec2 atlas;
      varying vec4 lightAndDepth;
      float depthAt(vec2 uv){
        float d=texture2D(depthMap,uv).r;
        return nearFar.x*nearFar.y/(nearFar.y-d*(nearFar.y-nearFar.x));
      }
      void main(){
        vec4 texel=texture2D(puffMap,atlas);
        float distanceToSurface=depthAt(gl_FragCoord.xy/targetSize)-lightAndDepth.x;
        float contact=smoothstep(-lightAndDepth.z*.70,lightAndDepth.z,distanceToSurface);
        vec2 feather=smoothstep(vec2(0.),vec2(.14,.24),min(atlas,1.-atlas));
        float coverage=smoothstep(.07,.91,texel.a)*feather.x*feather.y;
        float alpha=1.-exp(-3.65*coverage*lightAndDepth.y*contact);
        if(alpha<.012)discard;
        vec3 color=texel.rgb*mix(vec3(.54,.68,.88),vec3(1.06,.97,.84),smoothstep(.17,.83,atlas.y));
        float skyFill=1.-smoothstep(.14,.55,dot(color,vec3(.2126,.7152,.0722)));
        color+=vec3(.028,.038,.055)*skyFill*lightAndDepth.w;
        gl_FragColor=vec4(color*alpha,alpha);
      }`
  });
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name='中景·云团实例';
  mesh.count=0;
  mesh.frustumCulled=false;
  const puffs=[];
  let seed=4381;
  const r=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(const side of [-1,1]){
    // Broad banks on both wings, accent clouds by the generals, and irregular
    // deeper banks concealing the feet of the Heavenly Kings.
    for(const center of [[32,1,-39],[56,6,-63],[58,15,-94],
      [78,21,-126],[78,32,-155],[119,43,-168]]){
      const [x,y,z]=center;
      for(let i=0;i<3;i++){
        const size=14+19*r();
        puffs.push({
          point:new T.Vector3(side*(x+(r()-.5)*36),y+(r()-.5)*8.5,z+(r()-.5)*24),
          size,height:size*(.25+r()*.14),phase:7*r(),alpha:.61+.27*r()
        });
      }
    }
  }
  const worldToClip=new T.Matrix4(),frustum=new T.Frustum(),bound=new T.Sphere();
  const eyePosition=new T.Vector3(),pose=new T.Object3D(),visible=[];
  function update(camera,distance,quality) {
    worldToClip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(worldToClip);
    eyePosition.setFromMatrixPosition(camera.matrixWorld);
    visible.length=0;
    for(const p of puffs){
      bound.center.copy(p.point);bound.center.z+=distance;
      bound.radius=p.size*.62+2;
      const d=bound.center.distanceTo(eyePosition);
      const lod=T.MathUtils.smoothstep(d,24,51)*(1-T.MathUtils.smoothstep(d,160,275));
      if(lod<.012||!frustum.intersectsSphere(bound))continue;
      visible.push({p,d,lod});
    }
    visible.sort((a,b)=>b.d-a.d);
    // Cull the farthest cards first at lower quality.
    const start=Math.max(0,visible.length-quality.particles);
    let count=0;
    for(let index=start;index<visible.length;index++){
      const {p,lod}=visible[index];
      pose.position.copy(p.point);
      pose.scale.set(p.size,p.height,1);
      pose.updateMatrix();
      puffData.setXYZW(count,p.phase,p.alpha*lod,Math.min(5,p.height*.51),0);
      mesh.setMatrixAt(count++,pose.matrix);
    }
    mesh.count=count;
    mesh.instanceMatrix.needsUpdate=true;
    puffData.needsUpdate=true;
  }
  return {mesh,update};
}
