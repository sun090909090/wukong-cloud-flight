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

// Evaluate fine detail in bind space. Fade each frequency before it aliases
// on the distant fighter, independently of the camera or the current pose.
const surfaceDetail=`
  varying vec3 costumePoint;
  float fibreWave(float cycles){
    float visible=1.-smoothstep(.18,.49,fwidth(cycles));
    return visible*sin(6.2831853*cycles);
  }
  float strands(float across,float along){
    float bend=sin(65.*along+32.*across)*.0014;
    return .62*fibreWave(212.*(across+bend))+.38*fibreWave(391.*(across-bend));
  }
  float brushedMetal(vec2 uv){
    return fibreWave(963.*uv.y+4.*sin(28.*uv.x))*.038
          +fibreWave(317.*uv.y+51.*uv.x)*.018;
  }
`;
function bindSurface(shader){
  shader.vertexShader='varying vec3 costumePoint;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\n costumePoint=position;');
  shader.fragmentShader=surfaceDetail+shader.fragmentShader;
}

export function finishYangjian(material){
  filterCostumeMaps(material);
  material.envMapIntensity=.92;
  material.customProgramCacheKey=()=>'yangjian-silk-and-mail';
  material.onBeforeCompile=shader=>{
    bindSurface(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      vec3 baseTint=diffuseColor.rgb;
      float plate=smoothstep(.15,.62,metalnessFactor);
      float gilt=smoothstep(.06,.27,baseTint.r-baseTint.b)*plate;
      float hairZone=max(smoothstep(1.40,1.48,costumePoint.y),
        smoothstep(.10,.16,-costumePoint.z)*smoothstep(.88,1.12,costumePoint.y));
      float locks=hairZone*(1.-smoothstep(.034,.105,baseTint.r))*(1.-plate);
      float silk=smoothstep(.28,.65,baseTint.b)*(1.-plate);
      float grain=strands(costumePoint.x+.28*costumePoint.z,costumePoint.y);
      float warp=fibreWave(862.*vMapUv.x)*fibreWave(648.*vMapUv.y);
      diffuseColor.rgb*=mix(vec3(.86,.84,.81),vec3(.58,.71,.89),plate);
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.58,1.02,.61),gilt);
      diffuseColor.rgb*=1.+.32*grain*locks+.095*warp*silk;
      roughnessFactor=mix(roughnessFactor,.63+.055*warp,silk);
      roughnessFactor=mix(roughnessFactor,.49+.07*grain,locks);
      roughnessFactor=mix(roughnessFactor,clamp(roughnessFactor+brushedMetal(vMapUv),.25,.48),plate);
      metalnessFactor=mix(metalnessFactor,.87,plate);
    `).replace('#include <opaque_fragment>',`
      vec3 eye=normalize(vViewPosition);
      float edge=1.-abs(dot(normal,eye));
      float sky=smoothstep(-.3,.82,dot(normal,normalize(mat3(viewMatrix)*vec3(.53,.62,-.74))));
      outgoingLight*=1.-.22*silk-.26*locks;
      outgoingLight+=edge*edge*sky*(vec3(.15,.18,.23)*silk+
        vec3(.25,.21,.16)*locks*(1.+grain*.65));
      outgoingLight/=1.+.18*outgoingLight;
      #include <opaque_fragment>
    `);
  };
}

export function finishCostume(mesh,wind,reflection,plumeLag={value:0}){
  const material=mesh.material;
  filterCostumeMaps(material);
  material.envMap=reflection;
  material.envMapIntensity=1.16;
  material.normalScale.multiplyScalar(1.14);
  material.customProgramCacheKey=()=>'gilded-fur-v3';
  material.onBeforeCompile=shader=>{
    bindSurface(shader);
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
      diffuseColor.rgb*=mix(vec3(1.),vec3(1.30,.95,.59),gilded);
      float cloth=smoothstep(2.7,4.8,pigment.r/max(.004,pigment.g))*smoothstep(.018,.065,pigment.r);
      float relief=smoothstep(.20,.70,metalnessFactor)*(1.-cloth);
      metalnessFactor=mix(mix(metalnessFactor,.90,relief),.008,cloth);
      roughnessFactor=mix(mix(roughnessFactor,clamp(roughnessFactor*.78+brushedMetal(vMapUv),.26,.49),relief),.94,cloth);
      // Follow the sweep from the cheeks up to the crown, leaving the muzzle bare.
      float cheek=abs(costumePoint.x);
      float head=smoothstep(1.225,1.26,costumePoint.y)*(1.-smoothstep(.095,.125,cheek));
      float muzzle=smoothstep(.062,.104,costumePoint.z)*(1.-smoothstep(.033,.070,cheek))
        *(1.-smoothstep(1.31,1.35,costumePoint.y));
      float fur=head*(1.-muzzle)*(1.-relief)*(1.-cloth)*(1.-plumeMask);
      float flow=mix(costumePoint.y-1.32+.30*cheek,cheek+.34*costumePoint.z-.065,
        smoothstep(1.30,1.38,costumePoint.y));
      float fibre=strands(flow+.002*sin(145.*flow+31.*cheek),costumePoint.z);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.69,.54,.42)*(1.+.20*fibre),fur);
      roughnessFactor=mix(roughnessFactor,.74+.08*fibre,fur);
      metalnessFactor*=1.-fur;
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
      outgoingLight*=1.-.20*head*(1.-fur)-.18*cloth;
      outgoingLight+=vec3(.53,.26,.085)*fur*(1.+.60*fibre)*grazing*grazing*(.25+reflectedSky);
      outgoingLight/=1.+.22*outgoingLight;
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
