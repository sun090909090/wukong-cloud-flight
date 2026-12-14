import * as T from 'three';

// A tall, narrow sunlit opening reflected in metal, with cool sky fill.
export function makeReflectionMap(renderer,storm=false) {
  const width=256,height=128,data=new Float32Array(width*height*4);
  for(let y=0;y<height;y++){
    const elevation=(y/height-.5)*Math.PI;
    for(let x=0;x<width;x++){
      const azimuth=(x/width-.5)*Math.PI*2;
      const strip=Math.exp(-Math.pow((azimuth+1.02)/.18,4)-Math.pow((elevation-.24)/.88,4));
      const skylight=.15+.48*Math.max(0,Math.sin(elevation));
      const i=(y*width+x)*4;
      if(storm){
        // Occluded storm sky with two opposing gaps in the bank. The long
        // bright reflections move across curved armour as the fighter turns.
        const warm=strip*1.3;
        const cool=Math.exp(-(((azimuth-1.84)/.23)**4)-((elevation-.23)/.51)**2);
        const high=Math.exp(-(((elevation-.98)/.095)**2))*(.45+.39*Math.cos(azimuth*4));
        const horizon=Math.exp(-(((elevation+.22)/.15)**2))*(.6+.39*Math.sin(azimuth*3));
        const floor=.058+.17*Math.max(0,Math.sin(elevation))+.39*horizon;
        data.set([floor+warm*13+cool*5+high*2.8,floor*1.3+warm*11+cool*7+high*3.7,
          floor*1.83+warm*7+cool*11+high*5,1],i);
        continue;
      }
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

export function filterCostumeMaps(material){
  // Keep engraved detail at glancing angles. Roughness and metalness may
  // share a texture, also shared between the flight and combat rigs.
  for(const map of [material.map,material.normalMap,material.roughnessMap,material.metalnessMap]){
    if(map && map.anisotropy<8){
      map.anisotropy=8;
      map.needsUpdate=true;
    }
  }
}

export function finishCostume(mesh,wind,reflection,plumeLag={value:0}){
  const material=mesh.material;
  filterCostumeMaps(material);
  material.envMap=reflection;
  material.envMapIntensity=1.16;
  material.normalScale.multiplyScalar(1.14);
  material.customProgramCacheKey=()=>'silver-plumes-v2';
  material.onBeforeCompile=shader=>{
    shader.uniforms.plumeTime=wind;shader.uniforms.plumeLag=plumeLag;
    shader.vertexShader='varying float plumeMask;uniform float plumeTime,plumeLag;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      // In this mesh the arches rise above the crown, then descend outside the shoulders.
      float span=abs(position.x);
      float feather=smoothstep(1.14,1.16,position.y)*max(smoothstep(1.43,1.49,position.y),smoothstep(.34,.39,span));
      plumeMask=feather;
      float bend=smoothstep(.032,.49,span)*feather;
      float phase=plumeTime*1.5-bend*2.35+sign(position.x)*.47;
      float gust=.66+.34*sin(plumeTime*.79);
      transformed.z+=bend*(.024+.061*gust*sin(phase));
      transformed.x+=bend*(.018*sin(phase*.72)+.008*sin(plumeTime*2.7-bend*3.));
      transformed.x+=bend*bend*.11*plumeLag;
      transformed.z+=bend*bend*.065*sign(position.x)*plumeLag;
      transformed.y+=bend*.024*cos(phase);
    `);
    shader.fragmentShader='varying float plumeMask;\n'+shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      vec3 pigment=diffuseColor.rgb;
      float gilded=smoothstep(1.04,1.48,pigment.r/max(.006,pigment.b))*smoothstep(.12,.65,metalnessFactor);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.48,1.17,.85),gilded);
      float cloth=smoothstep(2.7,4.8,pigment.r/max(.004,pigment.g))*smoothstep(.018,.065,pigment.r);
      float relief=smoothstep(.20,.70,metalnessFactor)*(1.-cloth);
      metalnessFactor=mix(mix(metalnessFactor,.90,relief),.008,cloth);
      roughnessFactor=mix(mix(roughnessFactor,clamp(roughnessFactor*.72,.21,.45),relief),.94,cloth);
      vec2 thread=vMapUv*1450.;
      vec2 resolved=1.-smoothstep(vec2(.16),vec2(.52),fwidth(thread));
      float weave=dot(cos(thread*6.283185)*resolved,vec2(.55,.45));
      diffuseColor.rgb*=1.+cloth*(-.075+.075*weave);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      // Fine silver edge on the plumes and cool edge light on the pauldrons.
      vec3 viewDir=normalize(vViewPosition);
      vec3 skyDir=normalize(mat3(viewMatrix)*vec3(.53,.62,-.74));
      float grazing=1.-clamp(dot(normal,viewDir),0.,1.);
      float backlight=smoothstep(-.14,.70,dot(-viewDir,skyDir));
      float reflectedSky=smoothstep(-.22,.74,dot(normal,skyDir));
      float catchLight=reflectedSky*grazing*grazing;
      // Let the tinted metal carry small, bright reflections in the relief.
      // Broad ambient reflections stay below these specular peaks.
      vec3 broadLight=reflectedLight.indirectSpecular+.43*reflectedLight.indirectDiffuse;
      outgoingLight=max(vec3(0.),outgoingLight-broadLight*(.14+.47*relief));
      outgoingLight+=mix(vec3(.62,.41,.21),vec3(1.08,1.14,1.30),backlight)*catchLight*relief;
      // Roll off broad reflections before bloom. Only the fine rim should
      // approach white, even when looking straight toward the bright sky.
      float plumeLight=dot(outgoingLight,vec3(.213,.715,.072));
      float silver=.24+.82*plumeLight/(plumeLight+.72)+.23*reflectedSky+.24*backlight;
      silver+=.52*backlight*grazing*grazing+.85*catchLight;
      vec3 pearl=mix(vec3(.73,.84,1.),vec3(.98,.99,1.04),smoothstep(.34,1.24,silver));
      outgoingLight=mix(outgoingLight,pearl*silver,plumeMask);
      #include <opaque_fragment>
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
