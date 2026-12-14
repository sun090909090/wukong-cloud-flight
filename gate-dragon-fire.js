import * as T from 'three';
import {capsuleContact} from './combat/contact.js';

const reach=5.6;
const ease=T.MathUtils.smoothstep;

// March only inside a mouth-aligned box, after the cloud pass. Read the
// opaque depth so the flame can curl around a character without erasing it.
export function createDragonFire(layer,densityMap){
  const root=new T.Group(),tip=new T.Vector3();
  root.name='白龙吐焰';
  root.visible=false;
  layer.scene.add(root);
  const clock={value:0},span={value:0};
  const uniforms={clock,span,field:{value:densityMap},opaqueDepth:layer.depth};
  const volume=new T.Mesh(new T.BoxGeometry(3.6,3.6,reach).translate(0,0,-reach/2),
    new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,depthTest:false,
      vertexShader:`
        varying vec3 entry,ray;
        varying vec2 projection;
        void main(){
          entry=position;
          vec4 view=modelViewMatrix*vec4(position,1.);
          ray=view.xyz*mat3(modelViewMatrix);
          projection=vec2(projectionMatrix[2].z,projectionMatrix[3].z);
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:`
        precision highp sampler3D;
        uniform sampler3D field;
        uniform sampler2D opaqueDepth;
        uniform float clock,span;
        varying vec3 entry,ray;
        varying vec2 projection;
        void main(){
          vec3 dir=normalize(ray);
          vec3 farSide=mix(vec3(-1.8,-1.8,-span),vec3(1.8,1.8,0.),step(vec3(0.),dir));
          vec3 travel=(farSide-entry)/(dir+1.e-7);
          float end=min(min(travel.x,travel.y),travel.z);
          float start=dir.z>0.?max(0.,(-span-entry.z)/dir.z):0.;
          float z=texelFetch(opaqueDepth,ivec2(gl_FragCoord.xy),0).r;
          float surface=projection.y/(2.*z-1.+projection.x);
          end=min(end,(surface*gl_FragCoord.w-1.)*length(ray));
          if(end<=start)discard;
          float stride=(end-start)/22.;
          float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          vec3 p=entry+dir*(start+stride*jitter);
          float fuel=0.;
          for(int i=0;i<22;i++,p+=dir*stride){
            float s=-p.z;
            float u=s/span;
            float radius=.134+.216*s;
            vec2 offset=p.xy;
            offset.y-=.012*s*s;
            float r=length(offset)/radius;
            if(r>1.65)continue;
            // Two scales of advected noise break the outer jet into tongues.
            vec3 flow=vec3(offset*.32, .125*s-1.12*clock);
            vec2 roll=texture(field,flow).rg-.5;
            vec2 eddy=texture(field,flow*2.73+vec3(roll*.23,clock*.39)).rg-.5;
            float curl=2.24*roll.x+.95*roll.y+.84*eddy.x+.58*eddy.y;
            float shape=1.-r+curl*(.38+1.15*u)-smoothstep(.49,1.,u)*1.32;
            fuel+=smoothstep(.03,.9,shape)*stride/radius;
          }
          // Retain red-orange fringes even over sunlit mist.
          vec3 color=mix(vec3(.98,.019,.002),vec3(3.4,.33,.005),smoothstep(.05,.67,fuel));
          color=mix(color,vec3(5.8,2.35,.18),smoothstep(.68,1.42,fuel));
          color+=vec3(2.,2.,1.25)*smoothstep(1.22,1.88,fuel);
          gl_FragColor=vec4(color,(1.-exp(-7.*fuel))*smoothstep(.0,.52,span));
          #include <colorspace_fragment>
        }`
    }));
  root.add(volume);

  const quad=new T.InstancedBufferGeometry(),plane=new T.PlaneGeometry(2,2);
  quad.setIndex(plane.index);
  quad.setAttribute('position',plane.attributes.position);
  quad.instanceCount=140;
  const sparks=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float clock,span;
      varying vec2 q;
      varying float light;
      void main(){
        float i=float(gl_InstanceID);
        float seed=fract(i*.618034);
        float age=fract(i*.3571+clock*(1.5+seed));
        float a=6.283185*fract(i*.7347);
        float dist=age*span;
        vec3 p=vec3(vec2(cos(a),sin(a))*(.09+dist*(.12+.24*seed)),-dist);
        p.y+=age*age*.93;
        vec4 v=modelViewMatrix*vec4(p,1.);
        vec2 axis=normalize((mat3(modelViewMatrix)*vec3(p.x,p.y+age*age*.93,p.z)).xy+vec2(.0001));
        q=position.xy;
        v.xy+=axis*q.x*(.033+.12*seed)+vec2(-axis.y,axis.x)*q.y*.026;
        light=sin(3.14159*age)*smoothstep(.0,1.6,span);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`${layer.occlusion}
      varying vec2 q;
      varying float light;
      void main(){
        clipParticle();
        gl_FragColor=vec4(vec3(6.,1.65,.14)*light*exp(-dot(q,q)*5.),1.);
        #include <colorspace_fragment>
      }`
  }));
  sparks.frustumCulled=false;sparks.renderOrder=2;
  root.add(sparks);

  function pose(nose,yaw,time,pitch=-.19,breathe=true){
    clock.value=time;
    span.value=breathe?reach*ease(time,.46,.84)*(1-ease(time,2.34,2.81)):0;
    root.visible=span.value>.01;
    if(!root.visible)return;
    root.position.copy(nose);
    root.rotation.set(pitch+.034*Math.sin(time*7),yaw,0,'YXZ');
    // The rounded hit capsule ends inside the wispy, cooling tip.
    tip.set(0,0,-.82*span.value).applyQuaternion(root.quaternion).add(nose);
  }
  function touches(lower,upper,contact){
    if(!root.visible)return false;
    const d2=capsuleContact(root.position,tip,lower,upper,contact);
    const along=root.position.distanceTo(contact);
    // Upright target radius plus the widening hot portion of the flame.
    return d2<(.47+.14*along)**2;
  }
  return {root,pose,touches,get length(){return span.value}};
}
