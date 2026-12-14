import * as T from 'three';

// Thin strips turn in space, so their visible width changes as they twist.
// The shoulder stays pinned and the wind phase travels towards the loose tip.
export function createSashes(index,height,time){
  const root=new T.Group(),sign=index<2?-1:1;
  const colors=[0xd79b45,0xcb2137,0x418463,0x96548f];
  for(let strand=0;strand<2;strand++){
    const pos=[],uv=[],indices=[],n=52;
    for(let i=0;i<=n;i++){
      const t=i/n,phase=1.2*index+strand*1.8;
      const x=sign*(.108+(.70+.09*strand)*t);
      const y=.69+(.21+.11*strand)*t+.064*Math.sin(7.8*t+phase)*t+.08*Math.sin(2.4*t);
      const z=.065-.19*t+.085*Math.sin(8*t+phase)*t;
      const roll=11*t+phase+.6*Math.sin(5*t);
      const w=(.021+.017*Math.sin(Math.PI*t))*(1.-t*t);
      for(const side of [-1,1]){
        pos.push(height*x,height*(y+w*Math.cos(roll)*side),height*(z+w*Math.sin(roll)*side));
        uv.push(t,.5+.5*side);
      }
      if(i){let a=2*i;indices.push(a-2,a-1,a,a,a-1,a+1)}
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
    const m=new T.MeshStandardMaterial({color:colors[index],side:T.DoubleSide,metalness:.12,roughness:.54});
    m.onBeforeCompile=s=>{
      s.uniforms.silkTime=time;
      s.vertexShader='uniform float silkTime;varying vec2 silkUV;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        silkUV=uv;
        transformed.y+=uv.x*1.65*sin(1.5*silkTime-uv.x*8.+${phaseFor(index,strand)});
        transformed.z+=uv.x*1.2*sin(silkTime-uv.x*6.);
      `);
      s.fragmentShader='varying vec2 silkUV;\n'+s.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float seam=1.-smoothstep(.04,.095,min(silkUV.y,1.-silkUV.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.25,.065),.45*seam);
      `).replace('#include <opaque_fragment>',`
        // Cloud light reaches the silk on either side of the same fold.
        // Lift the shadow side without flattening the folds in direct light.
        vec3 cloudLight=normalize(mat3(viewMatrix)*vec3(.32,-.48,.81));
        float through=.48+.26*abs(dot(normal,cloudLight));
        float luma=dot(outgoingLight,vec3(.213,.715,.072));
        outgoingLight+=diffuseColor.rgb*through*(1.-smoothstep(.06,.58,luma));
        #include <opaque_fragment>
      `).replace('#include <fog_fragment>','vec3 silkLit=gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,silkLit,.72);');
    };
    m.customProgramCacheKey=()=>String(index*2+strand);
    root.add(new T.Mesh(g,m));
  }
  return root;
}
function phaseFor(i,s){return (i*.9+s*1.3).toFixed(2)}
