import * as T from 'three';

// A distant storm front. The branching discharge stays behind both
// characters. The slash is a separate foreground pass across the near mist.
export function sageSky(root){
  const clock={value:0},aspect={value:1},edge={value:new T.Vector2()};
  const noise=new T.DataTexture(new Uint8Array(256*256),256,256,T.RedFormat);
  let seed=32719;
  for(let i=0;i<65536;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;noise.image.data[i]=seed>>>24}
  noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.minFilter=noise.magFilter=T.LinearFilter;noise.needsUpdate=true;
  function layer(name,fragment,overlay){
    const mat=new T.ShaderMaterial({uniforms:{clock,aspect,edge,noiseTex:{value:noise}},depthWrite:!overlay,
      transparent:overlay,depthTest:!overlay,blending:overlay?T.AdditiveBlending:T.NormalBlending,
      vertexShader:`varying vec2 uv0;void main(){uv0=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
      varying vec2 uv0;
      uniform float clock,aspect;
      uniform vec2 edge;
      uniform sampler2D noiseTex;
      float n(vec2 a){return texture2D(noiseTex,a/256.).r;}
      float fb(vec2 a){
        return .51*n(a)+.25*n(a*2.07)+.13*n(a*4.23)+.07*n(a*8.4)+.04*n(a*17.9);
      }
      void main(){
        float t=clock;vec2 p=uv0*vec2(aspect,1.);
        ${fragment}
        #include <colorspace_fragment>
      }`});
    const m=new T.Mesh(new T.PlaneGeometry(1,1),mat);m.name=name;m.renderOrder=overlay?55:0;root.add(m);return m;
  }
  const sky=layer('蓝灰积云',`
    float height=clamp(p.y+.5,0.,1.);
    float distanceHaze=pow(1.-height,2.35);
    vec3 sky=mix(vec3(.024,.062,.102),vec3(.255,.420,.655),distanceHaze);

    // Thin distant layers become smaller and lighter near the horizon.
    vec2 farUV=p*vec2(5.4,13.6)+vec2(41.-.033*t,18.2);
    float veil=smoothstep(.39,.72,fb(farUV));
    vec3 farCloud=mix(vec3(.084,.117,.151),vec3(.33,.415,.56),distanceHaze);
    sky=mix(sky,farCloud,veil*.76);

    // Break up the outline of the broad upper cloud bank. The light facing
    // its lower lip comes from the open sky near the horizon.
    vec2 billowUV=p*vec2(4.25,5.6)+vec2(11.5+.040*t,31.7);
    vec2 curl=vec2(fb(billowUV*.73+vec2(5.,0.)),fb(billowUV*.73+vec2(0.,12.)));
    billowUV+=(curl-.5)*1.48;
    float bank=smoothstep(.27,.88,height+.34*p.x);
    float density=fb(billowUV)+.32*bank-.13;
    float cloud=smoothstep(.34,.66,density);
    float lowerDensity=fb(billowUV-vec2(.01,.52))+.32*bank-.13;
    float rim=smoothstep(.01,.25,density-lowerDensity);
    vec3 cloudShade=mix(vec3(.017,.026,.037),vec3(.128,.180,.252),distanceHaze);
    vec3 cloudLight=mix(vec3(.26,.303,.357),vec3(.40,.478,.602),distanceHaze);
    float openLight=1.-smoothstep(-.5,.6,p.x);
    vec3 storm=mix(cloudShade,cloudLight,(.075+(.61+.32*openLight)*rim)*(1.-.72*cloud));
    sky=mix(sky,storm,cloud);

    // Keep the timed spell light distinct from the base sky.
    vec2 d=p-vec2(0.,-.12);
    float beam=fb(vec2(atan(d.y,d.x)*18.,t*.14));
    float spread=exp(-pow(abs(t-2.04)*1.55,2.))+exp(-pow(abs(t-13.83)*3.,2.));
    sky+=vec3(1.,.56,.16)*spread*(.2+beam*beam*2.)*exp(-length(d)*1.9);
    float dist=abs(length(d)-.08-.64*max(0.,t-1.64));
    sky+=vec3(.92,.47,.13)*exp(-dist*27.)*spread*step(1.64,t);
    float hills=-.265+.13*(fb(vec2(p.x*9.,3.8))-.6);
    sky=mix(sky,vec3(.049,.075,.103),smoothstep(hills-.025,hills+.006,-.54-p.y));
    if(t>3.12&&t<5.44){
      float flash=0.;
      for(int i=0;i<6;i++){
        float f=float(i);
        float age=t-3.19-f*.216;
        float life=smoothstep(0.,.044,age)*(1.-smoothstep(.23,1.07,age))*(.56+.44*exp(-abs(age-.084)*11.)+.36*exp(-abs(age-.34)*38.));
        vec2 q=p*vec2(mod(f,2.)<1.?1.:-1.,1.);
        float u=.5-q.y;
        float id=f*17.83;
        float path=-.58+.23*f+.55*u+.69*(fb(vec2(id,3.1*u))-.50);
        float gap=abs(q.x-path);
        float branch=abs(q.x-path+.86*(u-.33)+.12*(fb(vec2(id,9.*u))-fb(vec2(id,2.97))));
        float branch2=abs(q.x-path-1.13*(u-.19)+.071*(fb(vec2(id,13.*u))-fb(vec2(id,2.47))));
        float arc=min(gap,min(branch+.001+max(.33-u,0.),branch2+.001+max(.19-u,0.)));
        flash+=life*(.08+exp(-arc*55.)*.51+exp(-arc*580.)*7.);
      }
      sky+=vec3(1.,.89,.84)*flash;
    }
    gl_FragColor=vec4(sky,1.);`,false);
  // Start the streak on the projected shaft. It may drift into the mist
  // only after the hand has passed the chest.
  const a=new T.Vector3(),b=new T.Vector3();
  const inverse=new T.Quaternion();
  const slash=layer('照天·斜掠',`
    float u=clamp((t-13.40)/.23,0.,1.);
    float tail=1.-smoothstep(13.65,14.49,t);
    float drift=smoothstep(13.46,13.57,t);
    float line=p.y-mix(edge.x*p.x+edge.y,.32*p.x-.085,drift);
    float cut=smoothstep(-.42,.45,p.x+u*2.8-1.24)*tail;
    float wake=exp(-abs(line)*14.)*.58+exp(-abs(line)*74.)+exp(-abs(line)*305.)*2.8;
    float thread=exp(-abs(line+.047+.017*p.x)*390.)*.58;
    vec3 light=vec3(1.,.52,.13)*(wake+thread)+vec3(.79,.71,.52)*exp(-abs(line)*156.);
    gl_FragColor=vec4(light*cut,1.);`,true);
  return (cam,t,fov,ratio,staff)=>{
    clock.value=t;aspect.value=ratio;
    sky.visible=t>=0&&t<16.06;
    slash.visible=t>=13.40&&t<14.66;
    if(slash.visible&&t<13.57){
      inverse.copy(cam.quaternion).invert();
      const span=2*Math.tan(fov*Math.PI/360);
      for(const point of [a,b]){
        point.set(0,point===a?-.5:.5,0).multiply(staff.scale).applyQuaternion(staff.quaternion)
          .add(staff.position).sub(cam.position).applyQuaternion(inverse);
        point.multiplyScalar(-1/(point.z*span));
      }
      const slope=Math.abs(b.x-a.x)>.04?(b.y-a.y)/(b.x-a.x):.32;
      edge.value.set(slope,a.y-slope*a.x);
    }
    for(const m of [sky,slash]){
      if(!m.visible)continue;
      const z=m===sky?12+49*T.MathUtils.smoothstep(t,3.28,8.8):2;
      m.position.set(0,0,-z).applyQuaternion(cam.quaternion).add(cam.position);
      m.quaternion.copy(cam.quaternion);
      const span=2*z*Math.tan(fov*Math.PI/360);
      m.scale.set(ratio*span,span,1);
    }
  };
}
