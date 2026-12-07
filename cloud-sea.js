import * as T from 'three';

function cloudNoise(){
  const size = 128;
  const data = new Uint8Array(size * size);
  let seed = 92;
  for (let i=0; i<data.length; i++) {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const noise = new T.DataTexture(data,size,size,T.RedFormat);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.minFilter = noise.magFilter = T.LinearFilter;
  noise.needsUpdate = true;
  return noise;
}

export function makeCloudSea(scene) {
  const noise=cloudNoise();
  const material = new T.ShaderMaterial({
    uniforms:{noiseMap:{value:noise},time:{value:0}},
    side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec3 world;
    void main(){vec4 wp=modelMatrix*vec4(position,1.);world=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader:`uniform sampler2D noiseMap; uniform float time; varying vec3 world;
    float noise3(vec3 p){
      vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy+.5;
      return mix(texture2D(noiseMap,uv/128.).r,texture2D(noiseMap,(uv+vec2(37.,17.))/128.).r,f.z);
    }
    float field(vec3 p){
      return .55*noise3(p)+.28*noise3(p*2.03)+.12*noise3(p*4.11)+.05*noise3(8.2*p);
    }
    void main(){
      vec3 dir=normalize(world-cameraPosition);
      if(dir.y>-.015) discard;
      float stepLen=min(1.05,7./(-dir.y*22.));
      vec3 pos=world;
      float trans=1.;vec3 lit=vec3(0.);
      for(int i=0;i<22;i++){
        vec3 samplePos=pos*.31+vec3(time*.047,0.,time*.013);
        float n=field(samplePos);
        float depth=-3.7-pos.y;
        float rho=smoothstep(.40,.73,n+.048*depth)*smoothstep(-.1,1.1,depth);
        float a=1.-exp(-rho*stepLen*.34);
        float light=clamp(.83+.34*(n-.5)-.063*depth,0.,1.);
        vec3 tint=mix(vec3(.09,.14,.23),vec3(.68,.63,.59),light);
        lit+=trans*a*tint;trans*=1.-a;
        pos+=dir*stepLen;
      }
      float alpha=1.-trans;
      gl_FragColor=vec4(lit/max(alpha,.001),alpha*.21*(1.-smoothstep(15.,80.,length(world.xz))));
      #include <colorspace_fragment>
    }`.replace('smoothstep(80.,15.,length(world.xz))','(1.-smoothstep(15.,80.,length(world.xz)))')
  });
  const surface=new T.Mesh(new T.PlaneGeometry(180,180),material);
  surface.rotation.x=-Math.PI/2;surface.position.y=-3.7;surface.renderOrder=2;
  scene.add(surface);
  return material.uniforms.time;
}

// Each instanced ellipsoid bounds a small ray-marched cloud. Rays are clipped
// analytically in local coordinates, including when the camera is inside one.
export function createCloudBanks(parent,arrivalDistance,arrivalHeight){
  const clock={value:0};
  const material=new T.ShaderMaterial({
    uniforms:{noiseMap:{value:cloudNoise()},clock},
    vertexShader:`attribute float cloudWeight;
      varying vec3 world,origin,radii;varying float cloudSeed,foreground;
      void main(){
        vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
        world=p.xyz;
        origin=(modelMatrix*instanceMatrix[3]).xyz;
        radii=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        cloudSeed=instanceMatrix[3].x*.03+instanceMatrix[3].z*.051;
        foreground=cloudWeight;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D noiseMap;uniform float clock;
      varying vec3 world,origin,radii;varying float cloudSeed,foreground;
      float noise3(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy+.5;
        return mix(texture2D(noiseMap,uv/128.).r,texture2D(noiseMap,(uv+vec2(37.,17.))/128.).r,f.z);
      }
      vec3 noisePosition(vec3 p){
        return p*vec3(4.6,3.7,4.6)+vec3(cloudSeed-clock*.033,cloudSeed*.56,cloudSeed*.8+clock*.012);
      }
      float density(vec3 p){
        vec3 q=noisePosition(p);
        float large=noise3(q);
        float billow=.60*large+.26*noise3(q*2.13)+.14*noise3(q*4.24);
        float envelope=1.-length(p*vec3(.98,1.07,.98));
        return smoothstep(.37,.69,billow+.34*envelope)*smoothstep(.015,.43,envelope+(large-.5)*.30);
      }
      float shadowDensity(vec3 p){
        vec3 q=noisePosition(p);
        float envelope=1.-length(p*vec3(.98,1.07,.98));
        return smoothstep(.38,.73,.73*noise3(q)+.27*noise3(q*2.13)+.31*envelope)*smoothstep(.01,.42,envelope);
      }
      void main(){
        vec3 start=(cameraPosition-origin)/radii;
        vec3 ray=normalize(world-cameraPosition)/radii;
        float a=dot(ray,ray),b=dot(start,ray),c=dot(start,start)-1.;
        float h=b*b-a*c;if(h<=0.)discard;
        float entry=max(0.,(-b-sqrt(h))/a), end=(-b+sqrt(h))/a;
        if(end<=entry)discard;
        int samples=foreground>.5?19:12;
        float stepSize=(end-entry)/float(samples);
        vec3 p=start+ray*(entry+.46*stepSize),delta=ray*stepSize;
        vec3 sum=vec3(0.);
        float remain=1.;
        vec3 towardSun=normalize(vec3(.27,.63,-.73)/radii);
        for(int i=0;i<19;i++){
          if(i>=samples)break;
          float d=density(p);
          if(d>.012){
            float opticalDepth=1.9*shadowDensity(p+towardSun*.18)+2.1*shadowDensity(p+towardSun*.40);
            float light=exp(-opticalDepth);
            vec3 air=mix(vec3(.035,.062,.108),vec3(.074,.125,.20),clamp(.50+.75*p.y,0.,1.));
            vec3 color=air+vec3(.60,.51,.39)*light;
            float alpha=1.-exp(-d*stepSize*mix(.21,.58,foreground));
            sum+=remain*alpha*color;
            remain*=1.-alpha;
          }
          if(remain<.025)break;
          p+=delta;
        }
        float alpha=(1.-remain);
        if(alpha<.015)discard;
        gl_FragColor=vec4(sum/max(alpha,.001),alpha*mix(.35,.18,foreground));
        #include <colorspace_fragment>
      }`,side:T.BackSide,transparent:true,depthWrite:false,forceSinglePass:true
  });
  const geometry=new T.SphereGeometry(1,18,11);
  const weights=new T.InstancedBufferAttribute(new Float32Array(30),1);
  geometry.setAttribute('cloudWeight',weights);
  const banks=new T.InstancedMesh(geometry,material,weights.count);
  banks.name='Volumetric Cloud Banks';
  banks.renderOrder=2.72;
  parent.add(banks);
  const pose=new T.Object3D();
  const clouds=[];
  for(const side of [-1,1]){
    clouds.push([side*10,-7.2,-2,12,6.2,13],[side*19,-3.3,-17,16,5.8,13],
      [side*34,3,-36,21,5.3,15],[side*47,6,-61,26,6.1,17],
      [side*58,12,-89,28,7.7,20],[side*64,22,-117,31,10.7,23],
      [side*41,23,-138,27,10.5,20], [side*16,5,-86,15,6.7,13],
      [side*19,7,-120,17,8.2,16], [side*22,13,-161,19,9.1,18],
      [side*24,12,-199,20,10,17]);
  }
  clouds.push([2,1,-33,12,4.5,12],[-3,9,-106,12,5.7,12],[6,13,-176,13,5,11]);
  const bankZ=-arrivalDistance;
  // Layer the arena floor behind the hero and soft foreground banks before the feet.
  clouds.push([0,arrivalHeight-3.7,bankZ-11,23,4.4,10,.87],
    [-1,arrivalHeight-3.0,bankZ+6.7,14,3.4,5.5,1],
    [-15,arrivalHeight-3.1,bankZ+8.8,13,4.8,6.7,1],
    [16,arrivalHeight-3.4,bankZ+9.7,15,5.0,7,1],
    [3,arrivalHeight-5.3,bankZ+13.6,18,3.7,5.5,.93]);
  let active=-1;
  function update(distance,time){
    clock.value=time;
    let mask=0;
    for(const [index,[,,z,,,d]] of clouds.entries()){
      if(z+distance-d<=19 && z+distance+d>=-200)mask|=1<<index;
    }
    if(active===mask)return;
    active=mask;
    let count=0;
    for(const [index,[x,y,z,w,h,d,weight=0]] of clouds.entries()){
      if(!(mask&(1<<index)))continue;
      pose.position.set(x,y,z);
      pose.scale.set(w,h,d);
      pose.updateMatrix();
      weights.setX(count,weight);
      banks.setMatrixAt(count++,pose.matrix);
    }
    banks.count=count;
    banks.instanceMatrix.needsUpdate=true;
    weights.needsUpdate=true;
    banks.computeBoundingSphere();
  }
  update(0,0);
  return {update};
}

// Fine billows occupy several curved surfaces at fixed world depths. The
// ray-marched banks around them supply the translucent volume between layers.
export function createCloudDetails(parent,arrivalDistance,arrivalHeight){
  const group=new T.Group();
  group.name='Near Cloud Billows';
  group.visible=false;
  parent.add(group);
  const geometry=new T.PlaneGeometry(1,1,16,4);
  const positions=geometry.attributes.position;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i), y=positions.getY(i);
    positions.setZ(i,-.88*x*x+.12*x*y);
  }
  geometry.computeBoundingSphere();
  let loaded=false;
  const texture=new T.TextureLoader().load('./assets/close-cloud-bank.webp',()=>{loaded=true;},undefined,
    error=>console.warn('近景云纹理载入失败',error));
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const banks=[
    {x:-8,y:-1.8,z:4.5,w:22,h:7.2,yaw:.15,roll:-.12,opacity:.85},
    {x:10,y:-2.0,z:6.3,w:23,h:7.7,yaw:-.23,roll:.10,opacity:.94},
    {x:-10.7,y:-2.7,z:10.1,w:21,h:7.1,yaw:.18,roll:.07,opacity:.91},
    {x:6.2,y:-3.35,z:11.8,w:28,h:7.2,yaw:-.08,roll:-.08,opacity:.95},
    {x:-1,y:-4.65,z:15.5,w:20,h:6.0,yaw:.07,roll:.12,opacity:.96}
  ];
  const layers=banks.map(({x,y,z,w,h,yaw,roll,opacity},index)=>{
    const material=new T.MeshBasicMaterial({map:texture,color:index%2?0xe7e8ed:0xe7efff,side:T.DoubleSide,
      transparent:true,depthWrite:false,forceSinglePass:true,opacity:0,fog:false});
    const layer=new T.Mesh(geometry,material);
    layer.position.set(x,arrivalHeight+y,z-arrivalDistance);
    layer.rotation.set(-.05,yaw,roll);
    layer.scale.set(index%2?-w:w,h,5.4);
    layer.renderOrder=2.68+index*.004;
    group.add(layer);
    return {material,opacity};
  });
  function update(distance){
    const weight=T.MathUtils.smoothstep(distance,arrivalDistance-32,arrivalDistance-24)*(1-T.MathUtils.smoothstep(distance,arrivalDistance-23,arrivalDistance-9));
    group.visible=loaded&&weight>.005;
    for(const {material,opacity} of layers)material.opacity=weight*opacity;
  }
  return {update};
}
