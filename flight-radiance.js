import * as T from 'three';

const {smoothstep:ease}=T.MathUtils;

// Sample the scroll distance rather than the render frame. The tail turns
// with the rider's actual path, including when steering at the edges.
export function createComet({flightLight,depth}){
  const n=72,history=Array.from({length:n},()=>new T.Vector3());
  const geometry=new T.PlaneGeometry(2,1,1,n-1);
  const points=geometry.attributes.position;
  points.setUsage(T.DynamicDrawUsage);
  const phase={value:0},strength={value:0};
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    depthTest:false,uniforms:{opaqueDepth:{value:depth},phase,strength},transparent:true,blending:T.AdditiveBlending,
    depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 q;
      void main(){
        q=vec2(uv.x*2.-1.,1.-uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`uniform sampler2D opaqueDepth;
      varying vec2 q;
      uniform float phase,strength;
      void main(){
        if(gl_FragCoord.z>texelFetch(opaqueDepth,ivec2(gl_FragCoord.xy),0).r+.00001)discard;
        float u=q.y;
        float wave=sin(25.*u-9.*phase)+.43*sin(37.*u-17.*phase);
        float x=abs(q.x+.013*wave);
        float hot=exp(-x*x*72.);
        float plume=exp(-x*x*15.);
        float wisp=.5+.5*sin(61.*x+wave*1.3+phase*7.);
        vec3 color=vec3(2.7,2.3,1.45)*hot+vec3(1.,.42,.085)*plume;
        color+=vec3(.54,.135,.027)*exp(-4.8*x*x)*(.79+wisp*.21);
        float fade=(1.-smoothstep(.55,1.,u))*smoothstep(0.,.032,u);
        gl_FragColor=vec4(color,strength*fade*(1.-smoothstep(.7,1.,x)));
      }`
  }));
  mesh.name='筋斗云·金光尾迹';mesh.frustumCulled=false;mesh.material.forceSinglePass=true;
  mesh.visible=false;flightLight.add(mesh);
  const source=new T.Vector3(),p=new T.Vector3(),side=new T.Vector3(),dir=new T.Vector3(),ray=new T.Vector3();
  const previous=new T.Vector3();
  const spacing=.36;
  let last=-1;
  return (camera,hero,t,dist)=>{
    strength.value=ease(t,1.4,2.44)*(1-ease(dist,36,56));
    mesh.visible=strength.value>.002;
    if(!mesh.visible){last=-1;return}
    phase.value=t;
    source.copy(hero.position);source.y+=.63;source.z=.74-dist;
    if(last<0||dist<last){
      history.forEach((h,i)=>{h.copy(source);h.z+=spacing*i});
      previous.copy(source);last=dist;
    }
    // Interpolate at fixed travelled distances, even after a long frame.
    // Keep the takeoff bend from folding back across the follow camera.
    while(dist-last>=spacing){
      last+=spacing;
      const h=history.pop();
      const step=previous.z-source.z;
      h.lerpVectors(previous,source,step>0?1-(dist-last)/step:1);
      history.unshift(h);
    }
    previous.copy(source);
    const level=ease(t,2.7,3.9);
    for(let i=0;i<n;i++){
      const u=i/(n-1),width=.61+2.21*ease(u,0,.45);
      p.copy(i?history[i-1]:source);
      p.z+=dist;
      p.y=T.MathUtils.lerp(source.y,p.y,level)-.96*u;
      dir.subVectors(history[Math.min(n-1,i+1)],history[Math.max(0,i-2)]);
      dir.y=dir.y*level-.96*dir.z/((n-1)*spacing);
      ray.subVectors(camera.position,p);
      side.crossVectors(ray,dir).normalize().multiplyScalar(width);
      points.setXYZ(i*2,p.x-side.x,p.y-side.y,p.z-side.z);
      points.setXYZ(i*2+1,p.x+side.x,p.y+side.y,p.z+side.z);
    }
    points.needsUpdate=true;
  };
}

// A soft rim, engraved radial ticks and a transient inner wave. The score
// circle is at 2.5 units, independent of the glow outside it.
export function createSunGate({flightLight,depth}){
  const material=new T.ShaderMaterial({
    depthTest:false,uniforms:{opaqueDepth:{value:depth},visibility:{value:0},clock:{value:0},passage:{value:0}},
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`uniform sampler2D opaqueDepth;
      varying vec2 p;
      uniform float visibility,clock,passage;
      void main(){
        if(gl_FragCoord.z>texelFetch(opaqueDepth,ivec2(gl_FragCoord.xy),0).r+.00001)discard;
        float d=length(p)-2.53;
        float a=atan(p.y,p.x)+.24*clock;
        float tick=abs(fract(a*18.46197)-.5);
        float cut=smoothstep(.16,.32,abs(sin(5.*a)));
        float aa=max(fwidth(d),.004);
        float line=1.-smoothstep(.013,.026+aa,abs(d));
        float strokes=(1.-smoothstep(.23,.34+aa*4.,tick))*cut*(1.-smoothstep(.053,.082+aa,abs(d)));
        float haze=exp(-abs(d)*5.);
        float echo=exp(-abs(d+.12+.48*passage)*18.)*passage;
        vec3 gold=vec3(1.,.42,.105)*(.45*haze+.38*echo+.38*line);
        gold+=vec3(1.,.72,.37)*strokes*(1.25+.88*passage);
        gl_FragColor=vec4(gold,visibility);
      }`
  });
  material.forceSinglePass=true;
  const ring=new T.Mesh(new T.PlaneGeometry(7.8,7.8),material);
  ring.visible=false;
  flightLight.add(ring);
  return ring;
}
