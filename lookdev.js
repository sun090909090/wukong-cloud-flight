import * as T from 'three';

// A tall, narrow sunlit opening reflected in metal, with cool sky fill.
export function makeReflectionMap(renderer) {
  const width=256,height=128,data=new Float32Array(width*height*4);
  for(let y=0;y<height;y++){
    const elevation=(y/height-.5)*Math.PI;
    for(let x=0;x<width;x++){
      const azimuth=(x/width-.5)*Math.PI*2;
      const strip=Math.exp(-Math.pow((azimuth+1.02)/.18,4)-Math.pow((elevation-.24)/.88,4));
      const skylight=.15+.48*Math.max(0,Math.sin(elevation));
      const i=(y*width+x)*4;
      data.set([skylight+strip*11,skylight*1.09+strip*9,skylight*1.24+strip*6.8,1],i);
    }
  }
  const map=new T.DataTexture(data,width,height,T.RGBAFormat,T.FloatType);
  map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true;
  const filter=new T.PMREMGenerator(renderer);
  const reflection=filter.fromEquirectangular(map).texture;
  filter.dispose();map.dispose();
  return reflection;
}

export function finishCostume(mesh,wind,reflection){
  const material=mesh.material;
  material.envMap=reflection;
  material.envMapIntensity=1.16;
  material.normalScale.multiplyScalar(1.14);
  material.onBeforeCompile=shader=>{
    shader.uniforms.plumeTime=wind;
    shader.vertexShader='varying float gildedPlume;uniform float plumeTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      // In this mesh the arches rise above the crown, then descend outside the shoulders.
      float span=abs(position.x);
      float feather=smoothstep(1.14,1.16,position.y)*max(smoothstep(1.43,1.49,position.y),smoothstep(.34,.39,span));
      gildedPlume=feather;
      float bend=smoothstep(.032,.49,span)*feather;
      float phase=plumeTime*1.5-bend*2.35+sign(position.x)*.47;
      float gust=.66+.34*sin(plumeTime*.79);
      transformed.z+=bend*(.024+.061*gust*sin(phase));
      transformed.x+=bend*(.018*sin(phase*.72)+.008*sin(plumeTime*2.7-bend*3.));
      transformed.y+=bend*.024*cos(phase);
    `);
    shader.fragmentShader='varying float gildedPlume;\n'+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.85,.95,.31),gildedPlume);
      vec3 pigment=diffuseColor.rgb;
      float gilded=smoothstep(1.04,1.48,pigment.r/max(.006,pigment.b))*smoothstep(.12,.65,metalnessFactor);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.48,1.17,.85),gilded);
      float cloth=smoothstep(2.7,4.8,pigment.r/max(.004,pigment.g))*smoothstep(.018,.065,pigment.r);
      float relief=smoothstep(.20,.70,metalnessFactor)*(1.-cloth);
      metalnessFactor=mix(mix(metalnessFactor,.90,relief),.008,cloth);
      roughnessFactor=mix(mix(roughnessFactor,clamp(roughnessFactor*.81,.24,.51),relief),.94,cloth);
      vec2 thread=vMapUv*1450.;
      vec2 resolved=1.-smoothstep(vec2(.16),vec2(.52),fwidth(thread));
      float weave=dot(cos(thread*6.283185)*resolved,vec2(.55,.45));
      diffuseColor.rgb*=1.+cloth*(-.075+.075*weave);
    `);
  };
}


// OBJ polygons have separate corners for UVs. Share normals across matching
// positions so a curved metal reflection crosses the UV seams continuously.
export function smoothStaffNormals(geometry){
  const position=geometry.attributes.position, normal=geometry.attributes.normal;
  const sums=new Map(), keys=[];
  const sample=new T.Vector3();
  for(let i=0;i<position.count;i++){
    const key=[position.getX(i),position.getY(i),position.getZ(i)].join(',');
    keys.push(key);
    if(!sums.has(key))sums.set(key,new T.Vector3());
    sums.get(key).add(sample.fromBufferAttribute(normal,i));
  }
  for(const sum of sums.values())sum.normalize();
  keys.forEach((key,i)=>{const n=sums.get(key);normal.setXYZ(i,n.x,n.y,n.z)});
  normal.needsUpdate=true;
}
