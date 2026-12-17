// A shallow, camera-facing volume. Each slice samples the same advected field
// so the lit rim, shadowed core and wisps move together.
import * as T from 'three';

const plane=new T.PlaneGeometry(2,2);
export function mistLobe(map,seed,layer){
  const uniforms={field:{value:map},seed:{value:seed},clock:{value:0},opacity:{value:1},heat:{value:0}};
  if(layer)uniforms.opaqueDepth=layer.depth;
  const mesh=new T.Mesh(plane,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`varying vec2 q;
      void main(){
        q=position.xy;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        center.xy+=q*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`precision highp sampler3D;
      ${layer?.occlusion??''}
      uniform sampler3D field;uniform float seed,clock,opacity,heat;
      varying vec2 q;
      void main(){
        ${layer?'clipParticle();':''}
        float radial=dot(q,q);
        if(radial>=1.)discard;
        vec3 base=vec3(seed+q.x*.28,q.y*.30+seed*.37,seed*.86)-clock*vec3(.031,.042,.014);
        float span=sqrt(1.-radial),alpha=0.;
        vec3 rgb=vec3(0.);
        for(int i=0;i<6;i++){
          float z=(.84-float(i)/3.)*span;
          vec3 uv=base+vec3(0.,0.,z*.23);
          vec2 n=texture(field,uv).rg;
          float detail=texture(field,uv*2.8).g;
          float shape=1.-radial-z*z+(n.x-.55)*1.15+(n.y-.53)*.83+(detail-.52)*.31;
          float d=smoothstep(.1,.82,shape)*span*.57;
          float sun=clamp(.47+.42*q.y+.40*z+.20*q.x+(n.y-.52)*1.2,0.,1.);
          vec3 c=mix(vec3(.038,.052,.081),vec3(.55,.61,.71),sun*sun);
          c+=(heat<0.?vec3(.36,.68,1.):vec3(1.,.34,.055))*abs(heat)*(.22+.78*sun);
          rgb+=(1.-alpha)*d*c;alpha+=(1.-alpha)*d;
        }
        gl_FragColor=vec4(rgb/max(.001,alpha),opacity*alpha);
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled=false;
  return mesh;
}

export function createImpactMist(layer,map){
  const puffs=Array.from({length:32},(_,i)=>{
    const mesh=mistLobe(map,i*.373,layer);mesh.visible=false;layer.scene.add(mesh);
    return {mesh,start:new T.Vector3(),velocity:new T.Vector3(),age:2,life:1,size:1,jet:false};
  });
  let cursor=0;
  return {
    ground(tip,yaw,floor){
      const x=-Math.sin(yaw),z=-Math.cos(yaw);
      for(let i=0;i<12;i++){
        const puff=puffs[cursor++%puffs.length],side=i%2?1:-1,along=Math.floor(i/2)*.70;
        puff.start.set(tip.x+x*along,floor+.14,tip.z+z*along);
        puff.velocity.set(side*z*1.46+x*.39,.36+.17*(i%3),-side*x*1.46+z*.39);
        puff.age=-along*.052;puff.life=.86+.05*(i%4);puff.size=.94;puff.jet=false;puff.cold=puff.radial=false;
        puff.mesh.position.copy(puff.start);
        puff.mesh.visible=true;puff.mesh.material.uniforms.opacity.value=0;
      }
    },
    burst(origin,dx,dz,power,cold=false,radial=false){
      const angle=Math.atan2(dz,dx);
      for(let i=0;i<5;i++){
        const puff=puffs[cursor++%puffs.length];
        // Fine spray peels off the fast-moving centre of the burst. The
        // wider, slower lobes settle into the cloud bank after it passes.
        const side=angle+(i-2)*(radial?1.257:.64);
        puff.jet=i%2===1;puff.cold=cold;puff.radial=radial;
        puff.age=0;puff.life=puff.jet?.41+.03*i:.58+i*.08;
        puff.size=(puff.jet?.32:.49+.061*i)*power;
        puff.start.copy(origin);puff.start.y-=.16;
        if(radial)puff.size*=puff.jet?1.8:1.5;
        const speed=power*(puff.jet?2.36:1.52)*(radial?.73:1);
        puff.velocity.set(Math.cos(side)*speed,puff.jet?.79+.26*i:.09+.09*(i%3),Math.sin(side)*speed);
        puff.mesh.position.copy(origin);puff.mesh.visible=true;
        puff.mesh.scale.setScalar(.14);puff.mesh.material.uniforms.opacity.value=0;
      }
    },
    step(dt){
      for(const p of puffs){
        if(!p.mesh.visible)continue;
        p.age+=dt;if(p.age<0)continue;
        const t=Math.min(1,p.age/p.life), drift=1-Math.exp((p.jet?-4.6:-3.)*t);
        p.mesh.position.copy(p.start).addScaledVector(p.velocity,drift);
        p.mesh.position.y+=t*t*(p.jet?-.92:.28);
        const size=p.size*(.24+drift);
        p.mesh.scale.set(size*(p.jet?.72:1.26),size*(p.jet?1.26:.64),1);
        const u=p.mesh.material.uniforms;
        u.clock.value=p.age*(p.jet?3.6:1.65);
        u.heat.value=(p.cold?-1:1)*(p.jet?2.42:1.38)*(1-T.MathUtils.smoothstep(t,.035,.49));
        u.opacity.value=(p.radial?.21:p.jet?.36:.32)*T.MathUtils.smoothstep(t,0,.05)*(1-T.MathUtils.smoothstep(t,.21,1));
        p.mesh.visible=t<1;
      }
    },
    reset(){for(const p of puffs)p.mesh.visible=false}
  };
}
