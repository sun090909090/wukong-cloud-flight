import * as T from 'three';

// A horizontal wave with a curved leading edge. Render in the same
// depth-aware layer as the impact sparks so cloud wisps do not hide it.
export function createCrescent({scene,depth,occlusion}){
  const age={value:0};
  const mesh=new T.Mesh(new T.PlaneGeometry(5.6,3.6,48,6),new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{age,opaqueDepth:depth},
    vertexShader:`
      varying vec2 q;
      void main(){
        q=uv;
        vec3 p=position;
        p.y-=1.16*pow(abs(q.x*2.-1.),2.);
        p.z=.28*p.x+.14*sin(2.8*p.x)+.38*p.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`${occlusion}
      varying vec2 q;
      uniform float age;
      void main(){
        clipParticle();
        float x=2.*q.x-1.;
        float v=q.y-.74;
        float mask=(1.-smoothstep(.56,1.,abs(x)))*(1.-smoothstep(.78,1.,age));
        float line=exp(-abs(v)*84.);
        float wake=exp(-abs(v)*9.)*(1.-smoothstep(0.,.09,v));
        float ribs=pow(.5+.5*cos(102.*v+sin(18.*x+12.*age)+26.*age),6.);
        vec3 color=vec3(5.,3.7,1.3)*line+vec3(1.,.31,.026)*wake*(.72+1.9*ribs);
        gl_FragColor=vec4(color*mask,1.);
      }`
  }));
  mesh.name='横扫千军 · 金弧';mesh.visible=false;mesh.frustumCulled=false;
  scene.add(mesh);
  const dir=new T.Vector3(),start=new T.Vector3(),delta=new T.Vector3();
  return {
    reset(){mesh.visible=false},
    launch(origin,target){
      start.copy(origin);start.y+=1.05;
      dir.subVectors(target,origin).setY(0).normalize();
      mesh.rotation.set(-Math.PI/2,Math.atan2(-dir.x,-dir.z),0,'YXZ');
      age.value=0;mesh.visible=true;
    },
    step(dt,enemy,contact){
      if(!mesh.visible)return false;
      age.value=Math.min(1,age.value+dt/.61);
      const travel=1.5+10.8*age.value;
      mesh.position.copy(start).addScaledVector(dir,travel-.86);
      mesh.scale.x=.46+.7*T.MathUtils.smoothstep(age.value,0,.6);
      if(age.value===1)mesh.visible=false;
      delta.subVectors(enemy.anchor.position,start);
      const side=dir.x*delta.z-dir.z*delta.x;
      const offset=side/mesh.scale.x;
      if(!enemy.hp||!enemy.body.visible||Math.abs(offset)>2.08||enemy.liftHeight>1.27)return false;
      if(Math.abs(delta.dot(dir)-travel+.148*offset*offset)>.52)return false;
      contact.copy(enemy.anchor.position);contact.y+=1.05;
      mesh.visible=false;return true;
    }
  };
}
