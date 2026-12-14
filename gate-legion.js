import * as T from 'three';
import {GLTFLoader} from './vendor/addons/loaders/GLTFLoader.js';
import {encounterDistance} from './heaven-gate.js';
import {duelArena} from './gate-arena.js';

// A single instanced mesh for both the tapered gilt standard and the silk.
// The fly is cut into three separate tails; only cloth vertices have u>=0.
function standard(){
  const positions=[],uv=[],index=[];
  function vertex(x,y,z,u,v){
    positions.push(x,y,z);uv.push(u,v);
  }
  const mast=[[0,.006],[.84,.006],[.85,.015],[.865,.008],[.89,.021],[.91,.006],[.935,.015],[1,.001]];
  for(let j=0;j<mast.length;j++){
    const [y,r]=mast[j];
    for(let i=0;i<7;i++){
      const a=2*Math.PI*i/7;
      vertex(r*Math.cos(a),y,r*Math.sin(a),-1,y);
      if(j){
        const p=(j-1)*7+i,n=(j-1)*7+(i+1)%7;
        index.push(p,p+7,n,n,p+7,n+7);
      }
    }
  }
  for(let band=0;band<3;band++){
    for(let j=0;j<=3;j++)for(let i=0;i<=12;i++){
      const u=i/12,v=(band+j/3)/3;
      const tip=Math.max(0,u-.72);
      const tail=tip*(.27-.23*Math.sin(j*Math.PI/3));
      const p=positions.length/3;
      vertex(-.43*u+tail,.531+.312*v-.168*u-.031*tip*(j-1.5),0,u,v);
      if(i&&j)index.push(p-14,p-1,p,p-14,p,p-13);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);geometry.computeVertexNormals();
  return {geometry,material:new T.MeshStandardMaterial({side:T.DoubleSide,metalness:.48,roughness:.49})};
}

export function createLegion(scene,reflection,camera){
  const root=new T.Group(),vanguard=new T.Group();
  const clock={value:0},blast={value:new T.Vector4(0,0,0,1)},drop={value:1};
  root.name='云关 · 旗阵';vanguard.name='云关 · 前军';
  root.visible=vanguard.visible=false;root.add(vanguard);scene.add(root);
  const loader=new GLTFLoader(),dummy=new T.Object3D();
  const ranks=[],flags=[],guards=[],standards=[],dynamic=[];
  function noise(i){
    const v=Math.sin(i*891.97+14*Math.sin(i*27.2))*4147;
    return v-Math.floor(v);
  }
  function post(x,y,z,yaw,height,banner,near=false,offset=null){
    const list=near?guards:ranks;
    const seed=noise(list.length+4);
    list.push({x,y,z,yaw:yaw+.21*(seed-.5),h:height*(.96+.1*seed),seed,offset});
    if(banner){
      const side=Math.sign(x)||1;
      (near?standards:flags).push({x:x+.36*side,y,z,yaw:(side>0?Math.PI:0)+.54*(seed-.5)+.34*Math.sin(yaw),
        h:height*(1.90+.32*seed)*(near?1:.91),seed,offset});
    }
  }
  // Dense, staggered ranks outside the walkable rectangle. Keep the entrance
  // open for the chase camera. The temporary inner ranks close it on descent.
  for(let row=0;row<8;row++){
    const radius=17.2+row*1.09;
    for(let i=-60;i<=60;i++){
      const angle=(i+(row%2)*.5)*.043;
      const c=Math.cos(angle),s=Math.sin(angle);
      const r=radius+.23*noise(i+row*7);
      // Round out the corners of the duel ring without scaling the cast.
      // Reserve extra space behind the player for the follow camera.
      const round=(s**4+c**4)**(-.25);
      const width=duelArena.halfWidth+6,depth=c>0?5-duelArena.minZ:duelArena.maxZ+13;
      const offset=new T.Vector3(s*(round*width-17.2),0,-c*(round*depth-(c>0?22.2:17.2)));
      post(s*r,16.8+.22*row+.20*Math.sin(angle*5+row*.56),
        -c*r-5.0*Math.max(0,c),-angle,2.36,row===2&&i%4===0||row===6&&(i+60)%3===1,false,offset);
    }
  }
  for(const side of [-1,1])for(let row=0;row<4;row++)for(let i=0;i<23;i++){
    const d=24+i*1.54+.46*(row%2);
    const h=14.5*T.MathUtils.smoothstep(d,7,78);
    post(side*(16+row*1.8+.84*Math.sin(d*.21)),h+.3+row*.52,78-d,-side*1.32,2.46,row===2&&i%4===1);
  }
  for(let row=0;row<3;row++){
    const count=62+row*10;
    for(let i=0;i<count;i++){
      const a=(i+.5*(row%2))*Math.PI*2/count;
      const r=9.14+1.47*row+.18*noise(i+row*29);
      const x=Math.sin(a)*r,z=-Math.cos(a)*r;
      // Protect both the centre line and the oblique sightline on descent.
      if(Math.abs(x)<3.46||Math.abs(x+z*.19)<2.52)continue;
      post(x,16.78+.10*row,z,-a,2.34,(row===0&&i%4===1)||(row===2&&i%3===0),true);
    }
  }

  function light(material,flag){
    material.envMap=reflection;material.envMapIntensity=.36;
    material.fog=false; // The depth-marched cloud pass supplies the aerial veil.
    material.customProgramCacheKey=()=>flag?'legion-silk':'legion-armour';
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{rankTime:clock,rankBlast:blast,rankDrop:drop});
      const header='uniform float rankTime,rankDrop; uniform vec4 rankBlast; varying vec3 rankLight; varying vec2 rankUV;\n';
      shader.vertexShader='attribute float rankIndex;\n'+header+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 base=instanceMatrix[3].xyz;
        // The landing shelf sits well above the rising chase corridor.
        // Keep its two projecting banks buried until the camera climbs.
        if(base.y>15.&&rankDrop>0.){
          float depth=rankDrop*(4.15+.42*max(0.,base.z));
          vec3 xAxis=instanceMatrix[0].xyz,yAxis=instanceMatrix[1].xyz;
          transformed.xy-=depth*vec2(xAxis.y/dot(xAxis,xAxis),yAxis.y/dot(yAxis,yAxis));
        }
        float seed=fract(sin(1.+rankIndex*33.14)*6397.);
        float dist=length(base.xz-rankBlast.xz);
        float radius=15.-12.5*pow(max(0.,1.-rankBlast.w),2.2);
        float front=exp(-abs(dist-radius)*.63)*(1.-smoothstep(.58,1.,rankBlast.w));
        float h=max(0.,position.y);
        transformed.x+=h*h*(.011*sin(2.*rankTime+seed*18.)+.052*front);
        transformed.z-=h*(.23*front+.013*cos(1.6*rankTime+seed*23.));
        ${flag?`
        float freeEnd=max(0.,uv.x);
        float wave=freeEnd*8.3-rankTime*6.9+seed*5.+uv.y*.93;
        transformed.z+=freeEnd*(.046*sin(wave)+.018*cos(wave*1.48-2.*uv.y));
        transformed.y+=freeEnd*(.038*cos(wave*.63)+.017*sin(uv.y*12.+wave));
        `:''}
        rankLight=vec3(h,seed,front);rankUV=uv;
      `);
      if(flag)shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 crest=(rankUV-vec2(.43,.52))*vec2(1.35,1.);
        float r=length(crest),a=atan(crest.y,crest.x+.0001);
        float petals=.11+.049*cos(8.*a);
        float embroidery=min(min(abs(r-.203),abs(r-.068)),min(abs(r-petals),r-.019));
        float gilt=1.-smoothstep(.007,.007+clamp(fwidth(r),.005,.026),embroidery);
        float trim=min(min(rankUV.x,1.-rankUV.x),min(rankUV.y,1.-rankUV.y));
        vec3 silk=mix(vec3(.24,.009,.013),vec3(.008,.011,.019),smoothstep(.022,.045,trim));
        diffuseColor.rgb=rankUV.x<0.?vec3(.28,.135,.035):mix(silk,vec3(.73,.385,.089),gilt);
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 clothNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        if(rankUV.x>=0.)normal=normalize(mix(normal,clothNormal,.75));
      `);
      shader.fragmentShader=header+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float pulse=pow(.5+.5*sin(rankLight.y*171.+rankTime*2.6),16.);
        vec3 eye=normalize(vViewPosition);
        float edge=1.-clamp(abs(dot(normal,eye)),0.,1.);
        vec3 key=normalize(mat3(viewMatrix)*vec3(-.46,.70,-.54));
        float halfLight=max(0.,dot(normal,normalize(eye+key)));
        float sky=max(0.,dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)));
        float glint=pow(halfLight,58.)+.74*pow(edge,6.)*sky;
        float front=rankLight.z;
        ${flag?`
          if(rankUV.x<0.)outgoingLight+=vec3(1.,.58,.22)*glint*(1.+pulse*4.+front*4.);
          else outgoingLight*=.62+.32*sky;
        `:`
          float plate=smoothstep(.40,.69,rankLight.x);
          float bronze=smoothstep(.38,.76,rankLight.y);
          vec3 reflection=mix(vec3(.66,.85,1.),vec3(1.,.65,.28),bronze);
          vec3 patina=mix(vec3(.008,.016,.029),vec3(.042,.023,.009),bronze);
          outgoingLight=outgoingLight*.31+patina*(.25+.65*sky);
          outgoingLight+=reflection*plate*(glint*(1.33+pulse*8.)+.18*edge*edge*sky);
          outgoingLight+=vec3(1.,.53,.23)*front*(.008+.92*glint+.058*edge*edge);
        `}
        #include <opaque_fragment>
      `);
    };
  }

  // Compute the wave arrival by inverting the same radius curve as the cloud
  // displacement. Only the inner ranks are thrown into the air.
  const pivot=new T.Vector3();
  function pose(batch,list,flag,age){
    for(let i=0;i<list.length;i++){
      const {x,y,z,yaw,h,seed}=list[i];
      const tilt=flag?.075+.12*seed:0;
      dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,tilt,'YXZ');
      dummy.scale.set(h*(flag?1:.74),h,h*.79);
      if(age>=0){
        const dx=x-blast.value.x,dz=z-blast.value.z,r=Math.hypot(dx,dz);
        const hit=1-Math.pow(T.MathUtils.clamp((15-r)/12.5,.18,1),1/2.2)+.083*(seed-.5);
        if(age>hit){
          const t=(age-hit)/(.80-hit);
          const push=(4.4+seed*9)*t,drift=(noise(i+21)-.5)*7.4*t;
          const rise=(19+noise(i+6)*10)*t*(.33+.43*noise(i+31)-t);
          dummy.position.x+=(dx*push-dz*drift)/r;
          dummy.position.z+=(dz*push+dx*drift)/r;
          dummy.position.y+=rise;
          // Tumble around the torso, so feet and flags both leave the deck.
          pivot.set(0,h*.52,0).applyQuaternion(dummy.quaternion);
          dummy.position.add(pivot);
          dummy.rotation.set(-t*(3.6+seed*4.2),yaw+t*(seed-.5)*4,tilt+t*(seed-.5)*6,'YXZ');
          dummy.position.sub(pivot.set(0,h*.52,0).applyQuaternion(dummy.quaternion));
        }
      }
      dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
    }
    batch.instanceMatrix.needsUpdate=true;
  }
  // Compact the outer ranks against the camera in gate-local space. Keep
  // the original index for procedural movement so culling never changes
  // the wind phase or the specular glints of a neighbouring soldier.
  const outer=[],frustum=new T.Frustum(),clip=new T.Matrix4();
  const sphere=new T.Sphere(),matrix=new T.Matrix4();
  function cullRanks(duel){
    camera.updateMatrixWorld();
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip);
    for(const group of outer){
      const {batch,transforms,bounds,indices}=group;
      if(group.duel!==duel){
        indices.array.fill(-1);
        group.duel=duel;
      }
      let count=0,dirty=false;
      for(let i=0;i<bounds.length;i++){
        const {center,radius,lower,offset}=bounds[i];
        sphere.center.copy(center).add(root.position);
        if(duel&&offset)sphere.center.add(offset);
        sphere.center.y-=drop.value*lower;
        sphere.radius=radius;
        if(!frustum.intersectsSphere(sphere))continue;
        if(indices.array[count]!==i){
          indices.array[count]=i;
          matrix.fromArray(transforms,16*i);
          if(duel&&offset){
            matrix.elements[12]+=offset.x;
            matrix.elements[14]+=offset.z;
          }
          batch.setMatrixAt(count,matrix);
          dirty=true;
        }
        count++;
      }
      batch.count=count;
      if(dirty)indices.needsUpdate=batch.instanceMatrix.needsUpdate=true;
    }
  }
  function add({geometry,material},list,flag,near){
    // The two standard batches need independent per-instance attributes.
    if(near&&flag)geometry=geometry.clone();
    const indices=new T.InstancedBufferAttribute(Float32Array.from(list,(_,i)=>i),1);
    geometry.setAttribute('rankIndex',indices);
    const batch=new T.InstancedMesh(geometry,material,list.length);
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled=false;
    pose(batch,list,flag,-1);
    if(near)dynamic.push({batch,list,flag});
    else{
      indices.setUsage(T.DynamicDrawUsage);
      geometry.computeBoundingSphere();
      const bounds=list.map(({y,z,h,offset},i)=>{
        batch.getMatrixAt(i,matrix);
        const bound=geometry.boundingSphere.clone().applyMatrix4(matrix);
        // Include maximum lateral bend, shock lean and free flag flutter.
        bound.radius+=h*(flag?.45:.33);
        bound.lower=y>15?4.15+.42*Math.max(0,z):0;
        bound.offset=offset;
        return bound;
      });
      outer.push({batch,indices,bounds,transforms:batch.instanceMatrix.array.slice()});
    }
    (near?vanguard:root).add(batch);
  }
  async function loadRanks(near){
    const file=near?'heaven-soldier':'heaven-soldier-low';
    const {scene:model}=await loader.loadAsync('./assets/'+file+'.glb');
    const mesh=model.getObjectByProperty('isMesh',true),{geometry,material}=mesh;
    geometry.computeBoundingBox();
    const b=geometry.boundingBox,mid=b.getCenter(new T.Vector3()),unit=1/(b.max.y-b.min.y);
    geometry.translate(-mid.x,-b.min.y,-mid.z);geometry.scale(unit,unit,unit);
    material.color.setHex(near?0x766860:0x242e3c);
    material.metalness=.83;material.roughness=.31;
    light(material,false);add(mesh,near?guards:ranks,false,near);
  }
  let loading,struck=false,spent=false;
  return {
    load(){
      if(!loading){
        const flag=standard();light(flag.material,true);
        add(flag,flags,true,false);add(flag,standards,true,true);
        loading=Promise.all([loadRanks(false),loadRanks(true)]).catch(e=>console.warn('远阵加载失败',e));
      }
      return loading;
    },
    update(time,distance,wave,duel=false){
      clock.value=time;blast.value.copy(wave);
      drop.value=1-T.MathUtils.smoothstep(distance,48,71);
      if(distance<1&&struck){
        for(const {batch,list,flag} of dynamic)pose(batch,list,flag,-1);
        spent=struck=false;
      }
      root.visible=distance>36;
      if(!root.visible)return;
      const settle=1-T.MathUtils.smoothstep(distance,36,54);
      root.position.set(0,-12*settle,distance-encounterDistance);
      if(camera)cullRanks(duel);
      if(distance>=65&&wave.w<1)struck=true;
      if(struck&&wave.w>=.8)spent=true;
      vanguard.visible=distance>=65&&!spent&&!duel;
      if(!vanguard.visible)return;
      vanguard.position.y=-5*(1-T.MathUtils.smoothstep(distance,65,68.4));
      if(struck)for(const {batch,list,flag} of dynamic)pose(batch,list,flag,wave.w);
    }
  };
}
