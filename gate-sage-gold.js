// Share the exposure envelope across the skinned costume and the two
// independently drawn palms. Keep the caster's cloned materials unmodified.
export function gild(material,light,costume=false){
  const prior=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.sageLight=light;
    shader.fragmentShader='uniform vec3 sageLight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(sageLight.x>0.){
        float heat=sageLight.y, flare=sageLight.z;
        vec3 V=normalize(vViewPosition);
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
        float edge=1.-clamp(abs(dot(normal,V)),0.,1.);
        float yGold=dot(outgoingLight,vec3(.30,.59,.11));
        // Dark bronze in the recesses, a reflected horizon on curved
        // surfaces and a hotter second reflection from the clouds below.
        float horizon=1.-smoothstep(.025,.23,abs(R.y+.14));
        float floorLight=smoothstep(.06,.94,-N.y);
        float polish=${costume?'mix(.37,1.,relief)':'0.56'};
        float goldMask=${costume?'(1.-.94*cloth)*(1.-.87*plumeMask)':'1.'};
        float tone=yGold/(.57+yGold);
        vec3 metal=vec3(1.,.185,.009)*(.047+1.24*tone*tone+.13*heat);
        metal+=vec3(1.,.53,.085)*polish*(.17+tone)*(.11+1.10*horizon);
        metal+=vec3(1.,.80,.38)*smoothstep(.78,3.2,yGold)*2.1;
        metal+=vec3(1.,.32,.009)*(1.+1.65*heat)*edge*edge;
        metal+=vec3(1.,.91,.57)*(2.7+4.8*heat)*pow(edge,5.);
        metal+=vec3(1.,.29,.014)*floorLight*(.09+.31*heat+1.22*flare);
        metal+=vec3(1.,.80,.33)*smoothstep(.75,1.,-R.y)*(.15*heat+.78*flare);
        outgoingLight=mix(outgoingLight,metal,sageLight.x*goldMask);
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>key+'-sage-gold-'+costume;
  material.needsUpdate=true;
}
