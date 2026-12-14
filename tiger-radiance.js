import * as T from 'three';

// Sample by triangle area so the denser topology at the muzzle doesn't
// concentrate all the light there. Each halo inherits its vertex's skinning.
function surfaceSamples(source){
  const {position,normal,skinIndex,skinWeight}=source.attributes;
  const index=source.index;
  const area=new Float32Array(index.count/3);
  const tri=new T.Triangle();
  let total=0;
  for(let i=0;i<index.count;i+=3){
    tri.a.fromBufferAttribute(position,index.getX(i));
    tri.b.fromBufferAttribute(position,index.getX(i+1));
    tri.c.fromBufferAttribute(position,index.getX(i+2));
    area[i/3]=total+=tri.getArea();
  }
  const count=1440,geo=new T.InstancedBufferGeometry();
  geo.setIndex([0,1,2,0,2,3]);
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  const fields={origin:position,axis:normal,skinIndex,skinWeight};
  for(const [key,src] of Object.entries(fields)){
    geo.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(count*src.itemSize),src.itemSize));
  }
  for(let i=0,j=0;i<count;i++){
    while(j<area.length-1&&area[j]<(i+.5)*total/count)j++;
    const v=index.getX(3*j+i%3);
    for(const key in fields)geo.attributes[key].copyAt(i,fields[key],v);
  }
  geo.instanceCount=count;
  return geo;
}

export function gildTiger(body){
  const time={value:0},heat={value:1};
  const fur=body.material;
  fur.color.setHex(0xffe3bc);
  fur.metalness=0;
  fur.roughness=1;
  // Keep the original normal map and the black stripes. Let a wave of
  // white-hot light travel from the shoulders to the paws as they extend.
  fur.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{tigerTime:time,tigerHeat:heat});
    shader.vertexShader='varying vec3 rest;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nrest=position;');
    shader.fragmentShader='varying vec3 rest; uniform float tigerTime,tigerHeat;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`
      float rim=1.-abs(dot(normalize(vViewPosition),normal));
      float edge=pow(max(0.,rim),2.4);
      float coat=smoothstep(.08,.62,diffuseColor.r);
      float face=smoothstep(.52,.70,rest.z)*smoothstep(.59,.70,rest.y);
      float iris=face*smoothstep(.025,.10,diffuseColor.b-diffuseColor.r);
      float flow=.5+.5*sin(11.*rest.z+4.*rest.y-10.*tigerTime);
      float paw=1.-smoothstep(.06,.21,rest.y);
      vec3 amber=vec3(1.,.29,.026);
      vec3 fire=vec3(1.,.71,.27);
      totalEmissiveRadiance=tigerHeat*(
        amber*(.014+coat*(.51+.24*flow))*(1.-.46*face)+
        vec3(2.,1.42,.53)*iris+
        fire*(.64*coat*paw+edge*(1.3+.85*flow)*(1.-.43*face))+
        vec3(1.,.86,.50)*pow(edge,3.)*2.);
      `);
  };
  const aura=new T.SkinnedMesh(surfaceSamples(body.geometry),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time,heat},
    vertexShader:`
      #include <skinning_pars_vertex>
      attribute vec3 origin,axis;
      uniform float time,heat;
      varying vec2 p;
      varying float power,spark;
      void main(){
        #include <skinbase_vertex>
        vec3 transformed=origin;
        #include <skinning_vertex>
        vec3 objectNormal=axis;
        #include <skinnormal_vertex>
        float seed=float(gl_InstanceID);
        float rnd=fract(seed*.618034);
        float life=fract(time*(1.4+rnd)+seed*.3727);
        spark=step(.87,rnd);
        transformed+=normalize(objectNormal)*(.008+spark*life*.16);
        transformed+=spark*vec3(.035*sin(seed+time*8.),.26,-.59)*life;
        vec4 mv=modelViewMatrix*vec4(transformed,1.);
        float radius=mix(.15,.014,spark)*length(modelMatrix[0].xyz);
        float edge=1.-abs(dot(normalize(normalMatrix*objectNormal),normalize(mv.xyz)));
        // Bias the soft layer behind the fur so it blooms outside the silhouette.
        mv.z-=radius*.50*(1.-spark);
        power=heat*mix(.021+.064*edge,2.4*sin(life*3.14159),spark);
        mv.xy+=position.xy*radius;
        p=position.xy;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying float power,spark;
      void main(){
        float r=dot(p,p);
        float light=exp(-5.*r)+1.4*exp(-26.*r);
        gl_FragColor=vec4(mix(vec3(1.,.26,.023),vec3(1.,.57,.13),spark)*light*power,1.);
      }`
  }));
  aura.name='白虎法相·金焰';
  aura.frustumCulled=false;
  aura.boundingSphere=new T.Sphere(new T.Vector3(0,.5,0),1.6);
  aura.bind(body.skeleton,body.bindMatrix);
  body.add(aura);
  return (t,appear,air)=>{
    time.value=t;
    heat.value=.84+.33*air+3.2*(1-appear)**2;
  };
}
